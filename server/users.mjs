import { randomInt, randomUUID } from 'node:crypto';
import { AppError, fail } from './model.mjs';
import { ROLES } from './permissions.mjs';
import { passwordHashAsync, checkPassword, revokeSessions } from './auth.mjs';

export const MIN_PASSWORD = 14, MAX_PASSWORD = 256, MAX_USERS = 50;

// ---------------------------------------------------------------- validation
export function normalizeUsername(value) {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(name)) fail('Nome utente: da 3 a 32 caratteri tra lettere minuscole, numeri, punto, trattino e underscore, iniziando con lettera o numero.');
  return name;
}
export function validateDisplayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 60 || /[\x00-\x1f\x7f<>]/.test(name)) fail('Nome visualizzato: da 1 a 60 caratteri, senza caratteri speciali di controllo.');
  return name;
}
export function validateRole(value) {
  if (!ROLES.includes(value)) fail('Ruolo non valido.');
  return value;
}
export function validatePassword(value, username = '') {
  if (typeof value !== 'string' || value.length < MIN_PASSWORD || value.length > MAX_PASSWORD) fail(`La password deve contenere da ${MIN_PASSWORD} a ${MAX_PASSWORD} caratteri.`);
  if (/[\x00-\x1f\x7f]/.test(value)) fail('La password contiene caratteri di controllo non consentiti.');
  if (new Set(value).size < 6) fail('La password è troppo ripetitiva: usa caratteri più vari.');
  const lower = value.toLowerCase();
  if (username.length >= 3 && lower.includes(username.toLowerCase())) fail('La password non deve contenere il nome utente.');
  return value;
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
// Four groups of five unambiguous characters: easy to read aloud, ~116 bits.
export function generatePassword() {
  return Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')).join('-');
}

// --------------------------------------------------------------------- store
const toUser = r => r && {
  id: r.id, username: r.username, displayName: r.display_name, role: r.role, enabled: !!r.enabled, mustChange: !!r.must_change,
  password: JSON.parse(r.password), mfa: r.mfa ? JSON.parse(r.mfa) : null,
  created: r.created, updated: r.updated, createdBy: r.created_by, lastLogin: r.last_login,
};
export const publicUser = u => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, enabled: u.enabled, mfa: !!u.mfa, mustChange: u.mustChange, created: u.created, lastLogin: u.lastLogin, createdBy: u.createdBy });
export const publicMe = u => ({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, mfa: !!u.mfa, mustChange: !!u.mustChange });

export function createUserStore(db) {
  const now = () => new Date().toISOString();
  // BEGIN IMMEDIATE unless the caller already holds a transaction.
  const tx = fn => {
    if (db.isTransaction) return fn();
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const one = (sql, ...args) => toUser(db.prepare(sql).get(...args));
  const api = {
    tx,
    all: () => db.prepare('SELECT * FROM users ORDER BY role, username').all().map(toUser),
    get: id => (typeof id === 'string' ? one('SELECT * FROM users WHERE id=?', id) : null),
    byUsername: name => (typeof name === 'string' ? one('SELECT * FROM users WHERE username=?', name.toLowerCase()) : null),
    count: () => db.prepare('SELECT count(*) n FROM users').get().n,
    enabledAdmins: () => db.prepare("SELECT count(*) n FROM users WHERE role='admin' AND enabled=1").get().n,
    hasAdmin() { return this.enabledAdmins() > 0; },
    adminHasMfa: () => db.prepare("SELECT count(*) n FROM users WHERE role='admin' AND enabled=1 AND mfa IS NOT NULL").get().n > 0,
    insert(u) {
      db.prepare('INSERT INTO users(id,username,display_name,role,password,mfa,enabled,must_change,created,updated,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
        .run(u.id, u.username, u.displayName, u.role, JSON.stringify(u.password), u.mfa ? JSON.stringify(u.mfa) : null, u.enabled ? 1 : 0, u.mustChange ? 1 : 0, u.created, u.created, u.createdBy ?? null);
    },
    setPassword(id, record, mustChange) {
      db.prepare('UPDATE users SET password=?, must_change=?, updated=? WHERE id=?').run(JSON.stringify(record), mustChange ? 1 : 0, now(), id);
    },
    // Rewrites the stored hash (legacy upgrade) without touching the force-change flag.
    setPasswordRecord(id, record) { db.prepare('UPDATE users SET password=?, updated=? WHERE id=?').run(JSON.stringify(record), now(), id); },
    setMfa(id, mfa) { db.prepare('UPDATE users SET mfa=?, updated=? WHERE id=?').run(mfa ? JSON.stringify(mfa) : null, now(), id); },
    patch(id, { displayName, role, enabled }) {
      db.prepare('UPDATE users SET display_name=COALESCE(?,display_name), role=COALESCE(?,role), enabled=COALESCE(?,enabled), updated=? WHERE id=?')
        .run(displayName ?? null, role ?? null, enabled === undefined ? null : enabled ? 1 : 0, now(), id);
    },
    touchLogin: id => db.prepare('UPDATE users SET last_login=? WHERE id=?').run(now(), id),
    remove: id => db.prepare('DELETE FROM users WHERE id=?').run(id),
  };
  return api;
}

// ------------------------------------------------------------ domain actions
// Shared by the HTTP API and the command-line tools so both enforce the same rules.
const notFound = () => fail('Utente non trovato.', 404);
const lastAdmin = () => fail('Deve restare almeno un amministratore attivo.', 409, 'last_admin');

export async function createUser(store, { username, displayName, role, password, actor = null, mustChange = true }) {
  const name = normalizeUsername(username), display = validateDisplayName(displayName), r = validateRole(role);
  const generated = password === undefined || password === null || password === '';
  const plain = generated ? generatePassword() : validatePassword(password, name);
  const record = await passwordHashAsync(plain); // memory-hard hashing stays outside the transaction
  const user = store.users.tx(() => {
    if (store.users.byUsername(name)) fail('Questo nome utente esiste già.', 409);
    if (store.users.count() >= MAX_USERS) fail(`Limite di ${MAX_USERS} utenti raggiunto.`, 409);
    const entry = { id: randomUUID(), username: name, displayName: display, role: r, password: record, mfa: null, enabled: true, mustChange, created: new Date().toISOString(), createdBy: actor };
    store.users.insert(entry);
    store.log(`Utente creato: ${name} (${r})`, actor);
    return store.users.get(entry.id);
  });
  return { user, password: generated ? plain : undefined };
}

export function updateUser(store, id, patch, actorUser = null) {
  return store.users.tx(() => {
    const target = store.users.get(id); if (!target) notFound();
    const next = {
      displayName: patch.displayName === undefined ? undefined : validateDisplayName(patch.displayName),
      role: patch.role === undefined ? undefined : validateRole(patch.role),
      enabled: patch.enabled === undefined ? undefined : (typeof patch.enabled === 'boolean' ? patch.enabled : fail('Stato non valido.')),
    };
    const roleChanged = next.role !== undefined && next.role !== target.role, enabledChanged = next.enabled !== undefined && next.enabled !== target.enabled;
    if (actorUser?.id === id && (roleChanged || (enabledChanged && !next.enabled))) fail('Non puoi cambiare il tuo ruolo né disattivare il tuo account: chiedi a un altro amministratore.', 409, 'self_change');
    const role = next.role ?? target.role, enabled = next.enabled ?? target.enabled;
    if (target.role === 'admin' && target.enabled && !(role === 'admin' && enabled) && store.users.enabledAdmins() <= 1) lastAdmin();
    store.users.patch(id, next);
    // Deactivation ends the user's sessions at once; a role change is read per request.
    if (enabledChanged && !enabled) revokeSessions(store, id);
    const changes = [roleChanged && `ruolo ${target.role}→${role}`, enabledChanged && (enabled ? 'riattivato' : 'disattivato'), next.displayName !== undefined && next.displayName !== target.displayName && 'nome'].filter(Boolean);
    if (changes.length) store.log(`Utente modificato: ${target.username} (${changes.join(', ')})`, actorUser?.username ?? null);
    return store.users.get(id);
  });
}

export async function resetPassword(store, id, { password, actorUser = null } = {}) {
  const target = store.users.get(id); if (!target) notFound();
  if (actorUser?.id === id) fail('Per cambiare la tua password usa la sezione Account.', 409, 'self_change');
  const generated = password === undefined || password === null || password === '';
  const plain = generated ? generatePassword() : validatePassword(password, target.username);
  const record = await passwordHashAsync(plain);
  store.users.tx(() => {
    if (!store.users.get(id)) notFound();
    store.users.setPassword(id, record, true);
    revokeSessions(store, id);
    store.log(`Password reimpostata: ${target.username}`, actorUser?.username ?? null);
  });
  return { password: generated ? plain : undefined };
}

export async function changeOwnPassword(store, user, { current, password, sessionId = null }) {
  const stored = store.users.get(user.id); if (!stored) notFound();
  if (!(await checkPassword(current, stored.password))) fail('La password attuale non è corretta.', 403, 'bad_password');
  validatePassword(password, stored.username);
  if (password === current) fail('La nuova password deve essere diversa da quella attuale.');
  const record = await passwordHashAsync(password);
  store.users.tx(() => {
    const fresh = store.users.get(user.id);
    if (!fresh || (fresh.password.version || fresh.password.hash) !== (stored.password.version || stored.password.hash)) fail('La password è cambiata durante l’operazione. Riprova.', 409);
    store.users.setPassword(user.id, record, false);
    revokeSessions(store, user.id, sessionId);
    store.log('Password cambiata', stored.username);
  });
}

export function removeUser(store, id, actorUser = null) {
  store.users.tx(() => {
    const target = store.users.get(id); if (!target) notFound();
    if (actorUser?.id === id) fail('Non puoi eliminare il tuo account.', 409, 'self_change');
    if (target.role === 'admin' && target.enabled && store.users.enabledAdmins() <= 1) lastAdmin();
    store.users.remove(id); // sessions are removed by ON DELETE CASCADE
    store.log(`Utente eliminato: ${target.username}`, actorUser?.username ?? null);
  });
}

// One-time migration of the 0.3.0 single-administrator storage.
export function migrateLegacyAdmin(store) {
  const legacy = store.get('admin');
  if (!legacy) return false;
  store.users.tx(() => {
    if (!store.users.byUsername('admin')) {
      const mfa = store.get('mfa');
      store.users.insert({ id: randomUUID(), username: 'admin', displayName: 'Amministratore', role: 'admin', password: legacy, mfa: mfa || null, enabled: true, mustChange: false, created: new Date().toISOString(), createdBy: null });
      store.log('Account amministratore migrato alla gestione utenti');
    }
    store.db.prepare("DELETE FROM kv WHERE key IN ('admin','mfa')").run();
  });
  return true;
}

export { AppError };
