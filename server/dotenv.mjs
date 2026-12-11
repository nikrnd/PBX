import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Minimal, dependency-free .env reader for installations without Docker.
// Only Centralino variables are accepted and real environment variables always
// win, so Compose, systemd and shell overrides keep their meaning.
const ALLOWED = /^(?:CENTRALINO_[A-Z0-9_]+|BIND_ADDRESS|PORT)$/;

export function parseEnv(text) {
  const values = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, key] = match;
    let value = match[2].trim();
    if (/^(["']).*\1$/.test(value) && value.length >= 2) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    if (ALLOWED.test(key)) values[key] = value;
  }
  return values;
}

export function loadDotEnv(file, env = process.env) {
  let text;
  try {
    const stat = statSync(file);
    if (!stat.isFile()) return [];
    // A file writable by other users could silently change ports and trust settings.
    if (process.platform !== 'win32' && (stat.mode & 0o002)) throw new Error(`${file} è modificabile da qualsiasi utente: esegui chmod 600.`);
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return [];
    throw error;
  }
  const applied = [];
  for (const [key, value] of Object.entries(parseEnv(text))) {
    if (env[key] === undefined) { env[key] = value; applied.push(key); }
  }
  return applied;
}

export const projectEnvFile = () => process.env.CENTRALINO_ENV_FILE || resolve(fileURLToPath(new URL('..', import.meta.url)), '.env');
