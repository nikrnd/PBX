import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { initialState, upgradeState } from './model.mjs';
import { createUserStore } from './users.mjs';

export function openStore(directory) {
  const dir = resolve(directory);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const db = new DatabaseSync(join(dir, 'centralino.sqlite'));
  chmodSync(join(dir, 'centralino.sqlite'), 0o600);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','manager')),
      password TEXT NOT NULL,
      mfa TEXT,
      enabled INTEGER NOT NULL DEFAULT 1,
      must_change INTEGER NOT NULL DEFAULT 0,
      created TEXT NOT NULL, updated TEXT NOT NULL, created_by TEXT, last_login TEXT);
    CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, source TEXT NOT NULL, destination TEXT NOT NULL, started TEXT NOT NULL, duration INTEGER NOT NULL, disposition TEXT NOT NULL, direction TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, created TEXT NOT NULL, action TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS calls_started ON calls(started DESC);
    CREATE TABLE IF NOT EXISTS bans(id TEXT PRIMARY KEY, ip TEXT NOT NULL, reason TEXT NOT NULL, accounts TEXT NOT NULL DEFAULT '[]', hits INTEGER NOT NULL DEFAULT 1, created TEXT NOT NULL, expires TEXT NOT NULL, released TEXT, released_by TEXT, manual INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX IF NOT EXISTS bans_ip ON bans(ip, created DESC);
    CREATE TABLE IF NOT EXISTS attempts(key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset INTEGER NOT NULL);`);
  // Compiling SQL costs more than running it here: every fixed statement is prepared once and reused.
  const compile = db.prepare.bind(db), statements = new Map();
  db.prepare = text => {
    let statement = statements.get(text);
    if (!statement) { statement = compile(text); if (statements.size < 200) statements.set(text, statement); }
    return statement;
  };
  const get = k => { const r = db.prepare('SELECT value FROM kv WHERE key=?').get(k); return r ? JSON.parse(r.value) : null; };
  // Shared read-only copy: parsed again only when the stored text changed. Callers must never modify it; use get() for that.
  const parsed = new Map();
  const peek = k => {
    const text = db.prepare('SELECT value FROM kv WHERE key=?').get(k)?.value;
    if (text === undefined) return null;
    const known = parsed.get(k);
    if (known?.text === text) return known.value;
    const value = JSON.parse(text); parsed.set(k, { text, value, changes: (known?.changes ?? 0) + 1 }); return value;
  };
  // Sessions are short-lived: a pre-0.4 table (no owner) is simply recreated, which signs everyone out once.
  const sessionColumns = () => db.prepare('PRAGMA table_info(sessions)').all().map(x => x.name);
  if (!sessionColumns().includes('user_id')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Re-check under the write lock: another process may have migrated first.
      if (!sessionColumns().includes('user_id')) db.exec(`DROP TABLE IF EXISTS sessions;
        CREATE TABLE sessions(id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, csrf TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL, last_seen INTEGER NOT NULL);
        CREATE INDEX sessions_user ON sessions(user_id);`);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); db.close(); throw error; }
  }
  if (!db.prepare('PRAGMA table_info(audit)').all().some(x => x.name === 'actor')) { try { db.exec('ALTER TABLE audit ADD COLUMN actor TEXT'); } catch (error) { if (!/duplicate column/i.test(error.message)) throw error; } }
  db.exec('CREATE INDEX IF NOT EXISTS audit_created ON audit(created DESC)');
  const put = (k, v) => db.prepare('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v));
  if (!get('state')) put('state', initialState());
  const log = (action, actor = null) => db.prepare('INSERT INTO audit(id,created,action,actor) VALUES(?,?,?,?)').run(randomUUID(), new Date().toISOString(), action, actor);
  if ((get('state').schemaVersion || 1) < 2) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = get('state'), upgraded = upgradeState(current);
      if (upgraded !== current) { put('state', upgraded); log('Interni uniformati e impostazioni aggiornate'); }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); db.close(); throw error; }
  }
  // Identifies the content of the call register: changes made here are counted, changes made by
  // other processes move data_version. The random part makes it unique to this process.
  const boot = randomUUID().slice(0, 8);
  let callChanges = 0, register = null;
  const stateVersion = () => { peek('state'); return `${boot}-${parsed.get('state').changes}`; };
  const callsVersion = () => `${boot}-${db.prepare('PRAGMA data_version').get().data_version}-${callChanges}`;
  const prune = () => {
    const cutoff = new Date(Date.now() - peek('state').settings.retentionDays * 86400000).toISOString();
    if (db.prepare('DELETE FROM calls WHERE started < ?').run(cutoff).changes) callChanges++;
    db.prepare('DELETE FROM audit WHERE created < ?').run(cutoff);
    db.prepare('DELETE FROM sessions WHERE expires < ? OR last_seen < ?').run(Date.now(), Date.now() - 1800000);
    db.prepare('DELETE FROM attempts WHERE reset < ?').run(Date.now());
    db.prepare('DELETE FROM bans WHERE created < ? AND (released IS NOT NULL OR expires < ?)').run(new Date(Date.now() - 90 * 86400000).toISOString(), new Date().toISOString());
  };
  return { db, dir, get, peek, put, log, prune, users: createUserStore(db),
    mutate(expected, fn, action, configChanged = true, actor = null) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const state = get('state');
        if (expected !== state.revision) { const e = new Error('La configurazione è cambiata. Aggiorna la pagina e riprova.'); e.status = 409; throw e; }
        const result = fn(state);
        state.revision++;
        if (!configChanged && state.appliedRevision === state.revision - 1) state.appliedRevision = state.revision;
        put('state', state); log(action, actor); db.exec('COMMIT'); return { state, result };
      } catch(e) { db.exec('ROLLBACK'); throw e; }
    },
    calls() { return db.prepare('SELECT * FROM calls ORDER BY started DESC LIMIT 2000').all(); },
    callsVersion, stateVersion,
    // The register already serialized as JSON: rebuilt only after a change, not at every console refresh.
    callsJson() {
      const version = callsVersion();
      if (register?.version !== version) register = { version, json: JSON.stringify(this.calls()) };
      return register.json;
    },
    audit() { return db.prepare('SELECT created, action, actor FROM audit ORDER BY created DESC LIMIT 50').all(); },
    addCall(c) {
      const result = db.prepare('INSERT OR IGNORE INTO calls VALUES(?,?,?,?,?,?,?)').run(c.id, c.source, c.destination, c.started, c.duration, c.disposition, c.direction);
      if (result.changes) callChanges++;
      return result;
    },
  };
}
