import { readFileSync, writeFileSync, renameSync, mkdirSync, statSync, chownSync, existsSync } from 'node:fs';
import { join, resolve, isAbsolute } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { checkCertificatePair } from './tls.mjs';

// Certificates published by Nginx Proxy Manager (Let's Encrypt) reach Centralino in two steps:
// 1. "certsync" (root, read-only mount, no network) copies fullchain.pem and privkey.pem into
//    <data>/import, owned by the service user. Certbot keeps private keys readable by root only.
// 2. The web service validates the copy and installs it when it is a newer certificate.
export const importDir = store => join(store.dir, 'import');
const FILES = ['fullchain.pem', 'privkey.pem'];
const MAX = 64 * 1024;

export function liveDirectory(mount, live) {
  const sub = String(live || '').trim();
  if (!sub || isAbsolute(sub) || sub.split(/[\\/]/).includes('..') || !/^[A-Za-z0-9._\/-]+$/.test(sub)) throw new Error('CENTRALINO_CERT_LIVE deve essere un percorso relativo, per esempio live/npm-2.');
  return join(resolve(mount), sub);
}

function atomic(file, data, owner) {
  const temp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
  writeFileSync(temp, data, { mode: 0o600 });
  if (owner) { try { chownSync(temp, owner.uid, owner.gid); } catch {} }
  renameSync(temp, file);
}
// One synchronisation pass. Returns what happened; never throws on a missing or broken source.
export function copyCertificates(sourceDir, targetDir, { owner = null, now = () => new Date() } = {}) {
  const status = { checkedAt: now().toISOString(), ok: false, error: null, changed: false };
  try {
    mkdirSync(targetDir, { recursive: true, mode: 0o700 });
    // The directory must belong to the service user too: root-owned 0700 would hide the copy from the web service.
    if (owner) { try { chownSync(targetDir, owner.uid, owner.gid); } catch {} }
    const data = {};
    for (const name of FILES) {
      let text;
      try { text = readFileSync(join(sourceDir, name), 'utf8'); } catch (error) { throw new Error(error.code === 'ENOENT' ? `${name} non trovato in ${sourceDir}: controlla il percorso montato e CENTRALINO_CERT_LIVE.` : `${name} non leggibile (${error.code || 'errore'}).`); }
      if (!text.trim() || text.length > MAX) throw new Error(`${name} è vuoto o troppo grande.`);
      data[name] = text;
    }
    // Refuse a half-renewed or mismatched pair: the previous copy stays in place.
    checkCertificatePair(data['fullchain.pem'], data['privkey.pem']);
    for (const name of FILES) {
      let current = null; try { current = readFileSync(join(targetDir, name), 'utf8'); } catch {}
      if (current !== data[name]) { atomic(join(targetDir, name), data[name], owner); status.changed = true; }
    }
    status.ok = true;
  } catch (error) { status.error = error.code === 'EACCES' || error.code === 'EPERM' ? `Permessi insufficienti sulla cartella dati (${error.code}): controlla le capacità del servizio certsync.` : error.message; }
  // The status is best effort: a write failure must never stop the loop.
  try { atomic(join(targetDir, 'status.json'), JSON.stringify(status), owner); } catch (error) { status.error = status.error || `Stato non scrivibile: ${error.code || error.message}`; }
  return status;
}

// Reads what certsync delivered and checks it, without installing anything.
export function readImport(store) {
  const dir = importDir(store);
  let status = null, readError = null;
  try { status = JSON.parse(readFileSync(join(dir, 'status.json'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') readError = `Stato di certsync non leggibile (${error.code || error.message}): controlla i permessi della cartella import.`; }
  const out = { running: !!status, checkedAt: status?.checkedAt || null, error: status?.error || readError, info: null, pair: null };
  if (!FILES.every(name => existsSync(join(dir, name)))) return out;
  try {
    const pair = checkCertificatePair(readFileSync(join(dir, FILES[0]), 'utf8'), readFileSync(join(dir, FILES[1]), 'utf8'));
    out.pair = pair; out.info = pair.info;
  } catch (error) { out.error = error.message; }
  return out;
}
// A fingerprint change alone is not enough: a stale copy must never replace a newer certificate.
export const isNewer = (candidate, installed) => !installed || !!installed.error || installed.daysLeft < 0 || new Date(candidate.validFrom) >= new Date(installed.validFrom);

// ------------------------------------------------------------------ service loop
export async function run(env = process.env, { once = false } = {}) {
  const mount = env.CENTRALINO_CERT_MOUNT || '/certs-source', data = env.CENTRALINO_DATA_DIR || '/var/lib/centralino';
  const interval = Math.max(60, Number(env.CENTRALINO_CERT_INTERVAL) || 900) * 1000;
  let source; try { source = liveDirectory(mount, env.CENTRALINO_CERT_LIVE); } catch (error) { console.error(error.message); process.exitCode = 1; return; }
  const target = join(data, 'import');
  let owner = null; try { const st = statSync(data); owner = { uid: st.uid, gid: st.gid }; } catch (error) { console.error(`Cartella dati non accessibile: ${error.message}`); }
  for (;;) {
    let result;
    try { result = copyCertificates(source, target, { owner }); }
    catch (error) { result = { checkedAt: new Date().toISOString(), ok: false, error: error.message }; }
    console.log(`${result.checkedAt} ${result.ok ? (result.changed ? 'certificato copiato' : 'nessuna novità') : 'errore: ' + result.error}`);
    if (once) return;
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { process.umask(0o077); run(process.env, { once: process.argv[2] === 'once' }); }
