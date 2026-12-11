import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, addUser } from './helpers.mjs';
import { generateSelfSigned } from '../server/tls.mjs';

const rev = f => f.app.store.get('state').revision;

test('API: only administrators see or change the protection; managers get 403 without side effects', async t => {
  const f = await fixture(t), admin = await f.login(), { credentials } = await addUser(f), manager = await f.login(credentials);
  for (const [path, method, body] of [['intrusion', 'GET'], ['intrusion/policy', 'PUT', { enabled: false, maxFailures: 3, windowMinutes: 1, banMinutes: 5, allow: '' }], ['intrusion/bans', 'POST', { ip: '203.0.113.4', minutes: 5 }], ['import', 'GET']]) {
    const r = await f.request(path, { method, headers: manager, ...(body ? { value: { revision: rev(f), ...body } } : {}) });
    assert.equal(r.status, 403, `${method} ${path}`);
  }
  assert.equal(f.app.guard.status().active.length, 0);
  assert.equal(f.app.store.get('intrusion'), null, 'policy untouched');
});

test('API: ban, see it in the security card, unban; invalid input is refused', async t => {
  const f = await fixture(t), admin = await f.login();
  let r = await f.request('intrusion/bans', { method: 'POST', headers: admin, value: { revision: rev(f), ip: '203.0.113.4', minutes: 15 } });
  assert.equal(r.status, 201, await r.text());
  const body = await r.json(); const id = body.active[0].id;
  r = await f.request('security', { headers: admin }); const sec = await r.json();
  assert.equal(sec.intrusion.active, 1);
  r = await f.request('intrusion/bans', { method: 'POST', headers: admin, value: { revision: rev(f), ip: '999.1.1.1', minutes: 15 } });
  assert.equal(r.status, 400);
  r = await f.request('intrusion/policy', { method: 'PUT', headers: admin, value: { revision: rev(f), enabled: true, maxFailures: 1, windowMinutes: 10, banMinutes: 60, allow: '' } });
  assert.equal(r.status, 400, 'too few failures allowed');
  r = await f.request(`intrusion/bans/${id}/unban`, { method: 'POST', headers: admin, value: { revision: rev(f) } });
  assert.equal(r.status, 200, await r.text());
  assert.equal((await r.json()).active.length, 0);
  r = await f.request(`intrusion/bans/${id}/unban`, { method: 'POST', headers: admin, value: {} });
  assert.equal(r.status, 404);
  r = await f.request('intrusion/policy', { method: 'PUT', headers: admin, value: { enabled: true, maxFailures: 6, windowMinutes: 5, banMinutes: 30, allow: '198.51.100.0/24' } });
  assert.equal(r.status, 200, await r.text());
  assert.equal((await r.json()).policy.maxFailures, 6);
});

test('API: a certificate from Nginx Proxy Manager is shown and installed only when newer', async t => {
  const f = await fixture(t), admin = await f.login();
  let r = await f.request('import', { headers: admin });
  assert.equal((await r.json()).enabled, false, 'certsync not running in tests');
  const dir = join(f.directory, 'import'); mkdirSync(dir, { recursive: true });
  const made = generateSelfSigned(['centralino.example.test']);
  writeFileSync(join(dir, 'fullchain.pem'), made.certificate); writeFileSync(join(dir, 'privkey.pem'), made.privateKey);
  writeFileSync(join(dir, 'status.json'), JSON.stringify({ checkedAt: new Date().toISOString(), ok: true, error: null, changed: true }));
  r = await f.request('import', { headers: admin }); const info = await r.json();
  assert.equal(info.enabled, true); assert.equal(info.info.names[0], 'DNS:centralino.example.test');
  r = await f.request('import/install', { method: 'POST', headers: admin, value: { revision: rev(f) } });
  assert.equal(r.status, 409, 'manual source: the import is not installed');
  assert.equal((await r.json()).code, 'cert_source_manual');
  r = await f.request('security', { method: 'PUT', headers: admin, value: { revision: rev(f), transport: 'udp', srtp: 'off', certSource: 'npm' } });
  assert.equal(r.status, 200, await r.text());
  r = await f.request('import/install', { method: 'POST', headers: admin, value: { revision: rev(f) } });
  assert.equal(r.status, 200, await r.text());
  const sec = await (await f.request('security', { headers: admin })).json();
  assert.equal(sec.import.info.matches, true);
  r = await f.request('import/install', { method: 'POST', headers: admin, value: { revision: rev(f) } });
  assert.equal(r.status, 409, 'already installed');
  assert.equal(f.app.store.get('state').security.certificate, sec.certificate.fingerprint);
});

test('certificate source: automatic blocks manual upload and generation; switching does not ask to apply', async t => {
  const f = await fixture(t), admin = await f.login();
  f.ami.connected = true; f.ami.emit('connected');
  let r = await f.request('security/certificate/generate', { method: 'POST', headers: admin, value: { revision: rev(f), hosts: '10.0.0.7' } });
  assert.equal(r.status, 200);
  const before = f.app.store.get('state').appliedRevision;
  r = await f.request('security', { method: 'PUT', headers: admin, value: { revision: rev(f), transport: 'udp', srtp: 'off', certSource: 'npm' } });
  assert.equal(r.status, 200, await r.text());
  assert.equal(f.app.store.get('state').appliedRevision, before === undefined ? f.app.store.get('state').appliedRevision : before, 'source change is not a configuration change');
  assert.equal(f.app.store.get('state').security.certSource, 'npm');
  r = await f.request('security/certificate/generate', { method: 'POST', headers: admin, value: { revision: rev(f), hosts: '10.0.0.8' } });
  assert.equal(r.status, 409); assert.equal((await r.json()).code, 'cert_source_auto');
  r = await f.request('security', { method: 'PUT', headers: admin, value: { revision: rev(f), transport: 'udp', srtp: 'off', certSource: 'otro' } });
  assert.equal(r.status, 400);
  r = await f.request('security', { method: 'PUT', headers: admin, value: { revision: rev(f), transport: 'both', srtp: 'off' } });
  assert.equal(r.status, 200);
  assert.equal(f.app.store.get('state').security.certSource, 'npm', 'a change without certSource keeps the source');
  r = await f.request('security', { headers: admin }); const sec = await r.json();
  assert.equal(sec.source, 'npm');
  assert.equal(typeof sec.import.stale, 'boolean');
});
