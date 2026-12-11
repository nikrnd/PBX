import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, renameSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isIP } from 'node:net';
import { fail } from './model.mjs';

// Automatic blocking of addresses that keep failing to authenticate (the SIP
// equivalent of fail2ban). Asterisk reports failures as AMI security events;
// bans are kept in SQLite and enforced by a global PJSIP ACL file that is
// reloaded without touching the versioned configuration.
export const PRIVATE_NETWORKS = Object.freeze(['127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16']);
export const DEFAULT_POLICY = Object.freeze({ enabled: true, maxFailures: 8, windowMinutes: 10, banMinutes: 1440, allow: PRIVATE_NETWORKS });
export const MAX_ACTIVE_BANS = 2000, FOREVER = '9999-12-31T00:00:00.000Z';
const FAILURES = new Set(['InvalidAccountID', 'InvalidPassword', 'ChallengeResponseFailed', 'AuthMethodNotAllowed', 'RequestBadFormat', 'InvalidTransport']);
const KIND = { InvalidAccountID: 'utente inesistente', InvalidPassword: 'password errata', ChallengeResponseFailed: 'password errata', AuthMethodNotAllowed: 'metodo non consentito', RequestBadFormat: 'richiesta malformata', InvalidTransport: 'trasporto non valido' };

const toInt = ip => ip.split('.').reduce((n, o) => n * 256 + Number(o), 0);
export const validIpv4 = text => typeof text === 'string' && isIP(text) === 4 && !/(^|\.)0\d/.test(text);
export function parseNetwork(text, minBits = 8) {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})(?:\/(\d{1,2}))?$/.exec(String(text ?? '').trim());
  if (!m || !validIpv4(m[1])) fail(`Indirizzo o rete non valida: ${String(text).slice(0, 40)}. Usa per esempio 203.0.113.5 oppure 203.0.113.0/24.`);
  const bits = m[2] === undefined ? 32 : Number(m[2]);
  if (bits > 32 || bits < minBits) fail(`Rete troppo ampia o non valida: ${m[0]} (prefisso da /${minBits} a /32).`);
  const base = Math.floor(toInt(m[1]) / 2 ** (32 - bits)) * 2 ** (32 - bits);
  const address = [24, 16, 8, 0].map(shift => Math.floor(base / 2 ** shift) % 256).join('.');
  return { base, bits, text: bits === 32 ? address : `${address}/${bits}` };
}
const contains = (net, ip) => Math.floor(ip / 2 ** (32 - net.bits)) === Math.floor(net.base / 2 ** (32 - net.bits));
export const isAllowed = (ip, allow) => { const n = toInt(ip); return allow.some(entry => contains(parseNetwork(entry), n)); };

export function validatePolicy(v) {
  const int = (value, min, max, label) => { const n = Number(value); if (!Number.isInteger(n) || n < min || n > max) fail(`${label}: valore da ${min} a ${max}.`); return n; };
  if (typeof v.enabled !== 'boolean') fail('Stato della protezione non valido.');
  const raw = Array.isArray(v.allow) ? v.allow : String(v.allow ?? '').split(/[\s,;]+/);
  const list = [...new Set(raw.map(x => String(x).trim()).filter(Boolean).map(x => parseNetwork(x).text))];
  if (list.length > 40) fail('Al massimo 40 indirizzi nell’elenco dei consentiti.');
  if (!list.includes('127.0.0.0/8')) list.unshift('127.0.0.0/8');
  return { enabled: v.enabled, maxFailures: int(v.maxFailures, 3, 100, 'Tentativi consentiti'), windowMinutes: int(v.windowMinutes, 1, 1440, 'Finestra di osservazione (minuti)'), banMinutes: int(v.banMinutes, 5, 43200, 'Durata del blocco (minuti)'), allow: list };
}

export const remoteIp = value => { const p = String(value || '').split('/'); return p[0] === 'IPV4' && validIpv4(p[2]) ? p[2] : null; };
export const renderBans = ips => `; Generato da Centralino: non modificare a mano.\n[centralino-bans]\ntype=acl\n${ips.map(ip => `deny=${ip}/255.255.255.255\n`).join('')}`;
export const bansFile = root => join(root, 'bans', 'pjsip_bans.conf');
export function writeBansFile(root, ips) {
  const file = bansFile(root), text = renderBans([...ips].sort());
  mkdirSync(join(root, 'bans'), { recursive: true, mode: 0o700 });
  let current = null; try { current = readFileSync(file, 'utf8'); } catch {}
  if (current === text) return false;
  const temp = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  writeFileSync(temp, text, { mode: 0o600 }); renameSync(temp, file); return true;
}
export const activeBanIps = (db, now = Date.now()) => db.prepare('SELECT DISTINCT ip FROM bans WHERE released IS NULL AND expires > ?').all(new Date(now).toISOString()).map(r => r.ip);

export function createGuard({ store, ami, now = Date.now, reload = null }) {
  const root = join(store.dir, 'asterisk'), db = store.db;
  const seen = new Map(), ring = [];
  let lastKey = null, reloadPending = false, reloading = false, timer = null;
  const policy = () => ({ ...DEFAULT_POLICY, ...(store.get('intrusion') || {}) });
  const iso = (t = now()) => new Date(t).toISOString();
  const row = r => r && ({ id: r.id, ip: r.ip, reason: r.reason, accounts: JSON.parse(r.accounts), hits: r.hits, created: r.created, expires: r.expires, permanent: r.expires === FOREVER, manual: !!r.manual, released: r.released, releasedBy: r.released_by });
  const active = () => db.prepare('SELECT * FROM bans WHERE released IS NULL AND expires > ? ORDER BY created DESC').all(iso()).map(row);

  async function doReload() {
    if (reloading) { reloadPending = true; return; }
    if (!ami.connected) { reloadPending = true; return; }
    reloading = true; reloadPending = false;
    try {
      const modules = ['res_pjsip.so', 'res_pjsip_acl.so'];
      const results = reload ? [await reload(ami)] : await Promise.allSettled(modules.map(Module => ami.action({ Action: 'Reload', Module })));
      if (!reload && results.every(r => r.status === 'rejected')) reloadPending = true;
    } catch { reloadPending = true; } finally { reloading = false; }
  }
  // Writes the ACL file when the set of blocked addresses changed, then reloads PJSIP.
  function sync(force = false) {
    const ips = activeBanIps(db, now()).sort(), key = ips.join(',');
    if (!force && key === lastKey) { if (reloadPending) doReload(); return false; }
    lastKey = key;
    try { writeBansFile(root, ips); } catch { reloadPending = true; return false; }
    doReload(); return true;
  }

  function ban(ip, { minutes, manual = false, actor = null, reason = 'tentativi di accesso falliti', accounts = [], hits = 1 } = {}) {
    if (!validIpv4(ip)) fail('Indirizzo IPv4 non valido.');
    if (isAllowed(ip, policy().allow)) fail('Questo indirizzo è nell’elenco dei consentiti: rimuovilo prima di bloccarlo.', 409);
    const current = active().find(b => b.ip === ip);
    if (current) return current;
    if (active().length >= MAX_ACTIVE_BANS) fail('Troppi indirizzi bloccati.', 409);
    const base = Number.isInteger(minutes) && minutes >= 0 ? minutes : policy().banMinutes;
    // Repeat offenders are blocked for longer: x2 for each ban in the last 30 days, up to x32.
    const strikes = manual ? 0 : db.prepare('SELECT count(*) n FROM bans WHERE ip=? AND created > ?').get(ip, iso(now() - 30 * 86400000)).n;
    const length = manual && base === 0 ? null : Math.min(base * Math.min(2 ** strikes, 32), 86400 * 60);
    const entry = { id: randomUUID(), ip, reason, accounts: JSON.stringify(accounts.slice(0, 10)), hits, created: iso(), expires: length === null ? FOREVER : iso(now() + length * 60000), manual: manual ? 1 : 0 };
    db.prepare('INSERT INTO bans(id,ip,reason,accounts,hits,created,expires,manual) VALUES(?,?,?,?,?,?,?,?)').run(entry.id, entry.ip, entry.reason, entry.accounts, entry.hits, entry.created, entry.expires, entry.manual);
    store.log(`IP bloccato: ${ip} (${reason})`, actor);
    seen.delete(ip); sync();
    return row(db.prepare('SELECT * FROM bans WHERE id=?').get(entry.id));
  }
  function unban(id, actor = null) {
    const found = db.prepare('SELECT * FROM bans WHERE id=? AND released IS NULL AND expires > ?').get(String(id), iso());
    if (!found) fail('Blocco non trovato o già scaduto.', 404);
    db.prepare('UPDATE bans SET released=?, released_by=? WHERE ip=? AND released IS NULL').run(iso(), actor, found.ip);
    seen.delete(found.ip); store.log(`IP sbloccato: ${found.ip}`, actor); sync();
  }

  function handle(frame) {
    const name = frame?.event;
    if (name === 'SuccessfulAuth') { const ip = remoteIp(frame.remoteaddress); if (ip) seen.delete(ip); return; }
    if (!FAILURES.has(name)) return;
    const ip = remoteIp(frame.remoteaddress), p = policy();
    if (!ip || !p.enabled || isAllowed(ip, p.allow)) return;
    const t = now(), account = String(frame.accountid || '').replace(/^["<]*(?:sip:)?|[">]*$/g, '').slice(0, 40);
    const entry = seen.get(ip) || { times: [], accounts: new Set(), kinds: new Set() };
    entry.times = entry.times.filter(x => x > t - p.windowMinutes * 60000); entry.times.push(t);
    if (account) entry.accounts.add(account); entry.kinds.add(KIND[name]);
    seen.set(ip, entry);
    if (seen.size > 5000) for (const [key, value] of seen) if (!value.times.some(x => x > t - p.windowMinutes * 60000)) seen.delete(key);
    ring.push({ time: iso(t), ip, account, kind: KIND[name] }); if (ring.length > 500) ring.splice(0, ring.length - 500);
    if (entry.times.length >= p.maxFailures) {
      const blocked = active().some(b => b.ip === ip);
      if (!blocked) { try { ban(ip, { reason: `${entry.times.length} tentativi in ${p.windowMinutes} min (${[...entry.kinds].join(', ')})`, accounts: [...entry.accounts], hits: entry.times.length, actor: 'protezione automatica' }); } catch {} }
    }
  }

  const counts = () => {
    const since = now() - 86400000, t = iso(since);
    return { active: db.prepare('SELECT count(DISTINCT ip) n FROM bans WHERE released IS NULL AND expires > ?').get(iso()).n,
      failures24h: ring.filter(r => r.time >= t).length, bans24h: db.prepare('SELECT count(*) n FROM bans WHERE created > ? AND manual=0').get(t).n };
  };
  const status = () => ({
    policy: policy(), counts: counts(), active: active(), connected: !!ami.connected,
    recent: ring.slice(-30).reverse(),
    history: db.prepare('SELECT * FROM bans WHERE NOT (released IS NULL AND expires > ?) ORDER BY created DESC LIMIT 20').all(iso()).map(row),
  });
  const savePolicy = (v, actor) => { const next = validatePolicy(v); store.put('intrusion', next); store.log(`Protezione accessi ${next.enabled ? 'attiva' : 'disattivata'} (${next.maxFailures} tentativi / ${next.windowMinutes} min)`, actor); return next; };

  const onConnected = () => { reloadPending = true; sync(true); };
  ami.on?.('event', handle); ami.on?.('connected', onConnected);
  sync(true);
  timer = setInterval(() => sync(), 30000); timer.unref?.();
  return { handle, ban, unban, status, counts, savePolicy, sync, policy, close() { clearInterval(timer); ami.off?.('event', handle); ami.off?.('connected', onConnected); } };
}
