import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { once, EventEmitter } from 'node:events';
import http from 'node:http';
import { openStore } from '../server/store.mjs';
import { passwordHash } from '../server/auth.mjs';
import { bootstrapAsterisk } from '../server/config.mjs';
import { createApplication } from '../server/server.mjs';
import { createUser } from '../server/users.mjs';

export class MockAmi extends EventEmitter {
  constructor() { super(); this.connected = false; this.actions = []; this.listCalls = []; }
  start() {} stop() {}
  async action(fields) { this.actions.push(fields); return { response: 'Success' }; }
  async list(action) { this.listCalls.push(action); if (action === 'PJSIPShowContacts') return [{ event: 'ContactList', endpoint: '201', status: 'Reachable' }]; return []; }
}
export function rawRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const request = http.request(url, { ...options, headers: { ...options.headers, ...(options.body ? { 'Content-Length': Buffer.byteLength(options.body) } : {}) } }, response => {
      const chunks = [];
      response.on('error', reject);
      response.on('data', c => chunks.push(c));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString();
        resolve({ ok: response.statusCode >= 200 && response.statusCode < 300, status: response.statusCode, headers: { get: key => Array.isArray(response.headers[key.toLowerCase()]) ? response.headers[key.toLowerCase()].join(',') : response.headers[key.toLowerCase()] }, text: async () => text, json: async () => JSON.parse(text) });
      });
    });
    request.on('error', reject); if (options.body) request.write(options.body); request.end();
  });
}
export async function fixture(t, options = {}) {
  mkdirSync('.test-data', { recursive: true }); const directory = mkdtempSync('.test-data/api-');
  const st = openStore(directory); st.put('admin', passwordHash('a-long-test-password'));
  if (options.mfa) st.put('mfa', options.mfa);
  bootstrapAsterisk(st); st.db.close();
  const origin = options.origin || 'http://127.0.0.1:8080';
  const ami = new MockAmi(); let app, base;
  async function start() {
    app = createApplication({ directory, origin, ami, ...options });
    app.server.listen(0, options.bind || '127.0.0.1'); await once(app.server, 'listening'); base = `http://127.0.0.1:${app.server.address().port}`;
  }
  await start(); t.after(async () => { await app.close(); rmSync(directory, { recursive: true, force: true }); });
  const request = (path, { method = 'GET', value, headers = {} } = {}) => rawRequest(base + '/api/' + path, { method, headers: { Host: new URL(origin).host, ...(method !== 'GET' ? { Origin: origin, 'Content-Type': 'application/json' } : {}), ...headers }, ...(value !== undefined ? { body: JSON.stringify(value) } : {}) });
  const login = async (extra = {}, requestHeaders = {}) => {
    const r = await request('login', { method: 'POST', value: { username: 'admin', password: 'a-long-test-password', ...extra }, headers: requestHeaders });
    assert.equal(r.status, 200, await r.text()); const cookie = r.headers.get('set-cookie').split(';')[0]; const { csrf } = await r.json(); return { Cookie: cookie, 'X-CSRF-Token': csrf };
  };
  return { get app() { return app; }, ami, request, login, get base() { return base; }, directory, async restart() { await app.close(); await start(); } };
}

export const MANAGER_PASSWORD = 'manager-long-password-1';
// Creates an extra account and returns the credentials to sign in with f.login(...).
export async function addUser(f, { username = 'mario', role = 'manager', password = MANAGER_PASSWORD, mustChange = false } = {}) {
  const { user } = await createUser(f.app.store, { username, displayName: username, role, password, actor: 'test', mustChange });
  return { user, credentials: { username, password } };
}
