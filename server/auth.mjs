import { randomBytes, scryptSync, scrypt, timingSafeEqual, createHash, createHmac } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const kdf = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const SESSION_IDLE_MS = 30 * 60000;
export const SESSION_MAX_MS = 8 * 3600000;
export const cookieName = secure => secure ? '__Host-centralino_session' : 'centralino_session';
export const sessionCookie = (token, secure, maxAge = SESSION_MAX_MS / 1000) => `${cookieName(secure)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

export const hashId = value => createHash('sha256').update(value).digest('hex');
export function passwordHash(value) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(value, salt, 64, kdf).toString('hex'), kdf: 'scrypt-32768-8-3', version: randomBytes(16).toString('hex') };
}
export async function passwordHashAsync(value) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: (await derive(value, salt, 64, kdf)).toString('hex'), kdf: 'scrypt-32768-8-3', version: randomBytes(16).toString('hex') };
}
export async function checkPassword(value, record) {
  if (typeof value !== 'string' || value.length > 256) return false;
  const salt = record?.salt || 'invalid-account';
  if (record?.kdf && record.kdf !== 'scrypt-32768-8-3') return false;
  const digest = await derive(value, salt, 64, record?.kdf ? kdf : undefined);
  const expected = Buffer.from(record?.hash || '', 'hex');
  return digest.length === expected.length && timingSafeEqual(digest, expected);
}
export function session(store, req, secure = false, now = Date.now(), touch = true) {
  const prefix = cookieName(secure) + '=';
  const cookies = req.headers.cookie?.split(';').map(x => x.trim()).filter(x => x.startsWith(prefix)) || [];
  if (cookies.length !== 1) return null;
  const cookie = cookies[0].slice(prefix.length);
  if (!cookie || !/^[a-f0-9]{64}$/.test(cookie)) return null;
  // Role and status come from the user row on every request: a demotion or a
  // deactivation takes effect immediately, never at the next login.
  const row = store.db.prepare(`SELECT s.id, s.csrf, s.expires, s.created, s.last_seen, u.id AS user_id, u.username, u.display_name, u.role, u.enabled, u.must_change, u.mfa IS NOT NULL AS has_mfa
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id=? AND s.expires>? AND s.last_seen>?`).get(hashId(cookie), now, now - SESSION_IDLE_MS);
  if (!row || !row.enabled) return null;
  if (touch && now - row.last_seen >= 60000) store.db.prepare('UPDATE sessions SET last_seen=? WHERE id=?').run(now, row.id);
  return { id: row.id, csrf: row.csrf, expires: row.expires, created: row.created, last_seen: row.last_seen,
    user: { id: row.user_id, username: row.username, displayName: row.display_name, role: row.role, mustChange: !!row.must_change, mfa: !!row.has_mfa } };
}
export const MAX_SESSIONS_PER_USER = 5, MAX_SESSIONS = 100;
export function newSession(store, userId, now = Date.now()) {
  const token = randomBytes(32).toString('hex'), csrf = randomBytes(24).toString('hex');
  store.db.prepare('DELETE FROM sessions WHERE expires<=? OR last_seen<=?').run(now, now - SESSION_IDLE_MS);
  store.db.prepare('INSERT INTO sessions(id,user_id,csrf,expires,created,last_seen) VALUES(?,?,?,?,?,?)').run(hashId(token), userId, csrf, now + SESSION_MAX_MS, now, now);
  store.db.prepare('DELETE FROM sessions WHERE user_id=? AND id NOT IN (SELECT id FROM sessions WHERE user_id=? ORDER BY created DESC, rowid DESC LIMIT ?)').run(userId, userId, MAX_SESSIONS_PER_USER);
  store.db.prepare('DELETE FROM sessions WHERE id NOT IN (SELECT id FROM sessions ORDER BY created DESC, rowid DESC LIMIT ?)').run(MAX_SESSIONS);
  return { token, csrf };
}
export const revokeSessions = (store, userId, exceptId = null) =>
  store.db.prepare('DELETE FROM sessions WHERE user_id=? AND id IS NOT ?').run(userId, exceptId);

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = 0, value = 0, out = '';
  for (const byte of bytes) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
function fromBase32(text) {
  if (!/^[A-Z2-7]{16,128}$/.test(text)) throw new Error('Segreto TOTP non valido.');
  let bits = 0, value = 0, out = [];
  for (const char of text) { value = (value << 5) | alphabet.indexOf(char); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export function totp(secret, counter, digits = 6) {
  const input = Buffer.alloc(8); input.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', fromBase32(secret)).update(input).digest(), offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}
export function totpCounter(secret, code, now = Date.now(), lastCounter = -1) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / 30000);
  for (const counter of [step, step - 1, step + 1]) {
    if (counter >= 0 && counter > lastCounter && timingSafeEqual(Buffer.from(code), Buffer.from(totp(secret, counter)))) return counter;
  }
  return null;
}
// Verifies a TOTP or a recovery code for one user and consumes it atomically
// with the caller's transaction. Users without 2FA always pass here: whether
// 2FA is mandatory is a deployment decision made by the caller.
export function secondFactor(store, user, code, now = Date.now()) {
  const mfa = user?.mfa;
  if (!mfa) return true;
  const counter = totpCounter(mfa.secret, code, now, mfa.lastCounter);
  if (counter !== null) { store.users.setMfa(user.id, { ...mfa, lastCounter: counter }); return true; }
  const normalized = typeof code === 'string' ? code.toUpperCase().replaceAll('-', '') : '';
  if (!/^[A-F0-9]{16}$/.test(normalized)) return false;
  const digest = hashId(normalized), index = mfa.recovery.indexOf(digest);
  if (index < 0) return false;
  const recovery = mfa.recovery.filter((_, i) => i !== index);
  store.users.setMfa(user.id, { ...mfa, recovery }); store.log('Accesso con codice di recupero 2FA', user.username); return true;
}
export const newMfaSecret = () => base32(randomBytes(20));
export const newRecoveryCodes = () => Array.from({ length: 8 }, () => randomBytes(8).toString('hex').toUpperCase());
export const formatRecovery = code => code.match(/.{4}/g).join('-');
export const mfaRecord = (secret, lastCounter, codes) => ({ secret, lastCounter, recovery: codes.map(hashId) });
export const otpauthUri = (username, secret) => `otpauth://totp/Centralino:${encodeURIComponent(username)}?secret=${secret}&issuer=Centralino&algorithm=SHA1&digits=6&period=30`;
