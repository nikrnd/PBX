import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { initialState, upgradeState, validateExtension, validateSection } from '../server/model.mjs';
import { openStore } from '../server/store.mjs';
import { configFingerprint, renderConfig } from '../server/config.mjs';
import { newSession } from '../server/auth.mjs';
import { fixture } from './helpers.mjs';

function legacyState(applied = true) {
  const state = initialState();
  delete state.schemaVersion;
  delete state.settings.pbxHost;
  state.revision = 12; state.appliedRevision = applied ? 12 : 9;
  state.gateway = { model: 'MP-202', host: '192.168.1.172', pbxHost: 'sip.example.test' };
  state.extensions = state.extensions.map((e, i) => ({ ...e, kind: 'fxs', port: String(i + 1) }));
  state.contacts = [{ id: 'original-contact', name: 'Ufficio', phone: '0212345678', company: '', email: '' }];
  return state;
}

test('legacy extensions upgrade without changing the generated PBX configuration or credentials', () => {
  const original = legacyState(), before = structuredClone(original), result = upgradeState(original);
  assert.deepEqual(original, before, 'the upgrade must not mutate its input');
  assert.equal(result.schemaVersion, 2); assert.equal(result.revision, 13); assert.equal(result.appliedRevision, 13);
  assert.ok(!('gateway' in result)); assert.equal(result.settings.pbxHost, 'sip.example.test');
  for (const [index, extension] of result.extensions.entries()) {
    assert.ok(!('kind' in extension)); assert.ok(!('port' in extension));
    assert.equal(extension.id, original.extensions[index].id);
    assert.equal(extension.number, original.extensions[index].number);
    assert.equal(extension.secret, original.extensions[index].secret);
  }
  assert.deepEqual(renderConfig(result), renderConfig(original));
  assert.equal(configFingerprint(result), configFingerprint(original));
  assert.equal(upgradeState(result), result, 'upgrade is idempotent');
  assert.equal(upgradeState(legacyState(false)).appliedRevision, 9);
});

test('persisted upgrade runs once and preserves sessions, MFA, AMI, calls, contacts and stale-write protection', t => {
  mkdirSync('.test-data', { recursive: true }); const directory = mkdtempSync('.test-data/extension-upgrade-');
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  let store = openStore(directory); const old = legacyState();
  const mfa = { secret: 'test-mfa-secret', lastCounter: 123, recovery: ['test-recovery'] };
  const ami = { username: 'centralino', password: 'preserved-ami-secret', host: '127.0.0.1', port: 5038 };
  store.put('state', old); store.put('admin', { hash: 'preserved-admin-hash' }); store.put('mfa', mfa); store.put('ami', ami); store.put('appliedFingerprint', configFingerprint(old));
  store.users.insert({ id: 'u1', username: 'admin', displayName: 'A', role: 'admin', password: { hash: 'x' }, mfa: null, enabled: true, mustChange: false, created: new Date().toISOString() });
  const session = newSession(store, 'u1'), sessionBefore = store.db.prepare('SELECT * FROM sessions').get();
  const call = { id: 'existing-call', source: '201', destination: '202', started: new Date().toISOString(), duration: 12, disposition: 'ANSWERED', direction: 'internal' };
  store.addCall(call); store.db.close();
  store = openStore(directory);
  try {
    const upgraded = store.get('state');
    assert.equal(upgraded.schemaVersion, 2); assert.equal(upgraded.settings.pbxHost, old.gateway.pbxHost);
    assert.deepEqual(upgraded.contacts, old.contacts); assert.deepEqual(upgraded.routing, old.routing);
    assert.deepEqual(upgraded.extensions.map(e => e.secret), old.extensions.map(e => e.secret));
    assert.deepEqual(store.get('mfa'), mfa); assert.deepEqual(store.get('ami'), ami); assert.deepEqual(store.get('admin'), { hash: 'preserved-admin-hash' });
    assert.deepEqual({ ...store.db.prepare('SELECT * FROM sessions').get() }, { ...sessionBefore }); assert.ok(session.token);
    assert.deepEqual(store.calls().map(c => ({ ...c })), [call]); assert.equal(store.get('appliedFingerprint'), configFingerprint(upgraded));
    assert.throws(() => store.mutate(old.revision, () => {}, 'stale'), /cambiata/);
    assert.equal(store.audit().filter(a => a.action === 'Interni uniformati e impostazioni aggiornate').length, 1);
    const snapshot = structuredClone(upgraded); store.db.close(); store = openStore(directory);
    assert.deepEqual(store.get('state'), snapshot);
    assert.equal(store.audit().filter(a => a.action === 'Interni uniformati e impostazioni aggiornate').length, 1);
  } finally { store.db.close(); }
});

test('ordinary extensions require no device type and ignore obsolete port assignments', () => {
  const state = initialState();
  for (const number of ['203', '204', '205']) {
    const extension = validateExtension({ number, name: `Interno ${number}`, kind: 'fxs', port: '1' }, state);
    assert.deepEqual(Object.keys(extension).sort(), ['enabled', 'id', 'name', 'number', 'secret']);
    state.extensions.push(extension);
  }
  const previous = state.extensions[0];
  assert.equal(validateExtension({ ...previous, name: 'Nuovo nome' }, state, previous).secret, previous.secret);
  assert.throws(() => validateExtension({ number: '201', name: 'Duplicato' }, state), /esiste già/);
  assert.ok(!('gateway' in state));
});

test('central address is validated, preserved by older preference writes and excluded from PBX reloads', () => {
  const state = initialState(); state.settings.pbxHost = 'sip.example.test';
  assert.equal(validateSection('settings', { company: 'Ufficio', retentionDays: 30 }, state).pbxHost, 'sip.example.test');
  assert.equal(validateSection('settings', { ...state.settings, pbxHost: '' }, state).pbxHost, '');
  for (const pbxHost of ['https://sip.example.test', 'sip.example.test:5060', 'sip.example.test\nauth=none', '192.168.1.999']) {
    assert.throws(() => validateSection('settings', { ...state.settings, pbxHost }, state));
  }
});

test('API upgrades existing extensions and exposes device-independent provisioning with the same passwords', async t => {
  const f = await fixture(t), old = legacyState();
  f.app.store.put('state', old); f.app.store.put('appliedFingerprint', configFingerprint(old));
  await f.restart(); const headers = await f.login();
  let response = await f.request('state', { headers }); assert.equal(response.status, 200);
  let state = (await response.json()).state;
  assert.equal(state.schemaVersion, 2); assert.equal(state.appliedRevision, state.revision); assert.ok(!('gateway' in state));
  for (const extension of state.extensions) { assert.ok(!('kind' in extension)); assert.ok(!('port' in extension)); assert.ok(!('secret' in extension)); }
  response = await f.request('extensions', { method: 'POST', headers, value: { revision: state.revision, number: '203', name: 'Terzo interno', enabled: true } });
  assert.equal(response.status, 200); state = (await response.json()).state;
  response = await f.request('provision', { headers }); assert.equal(response.status, 200);
  const provision = await response.json(); assert.equal(provision.pbxHost, 'sip.example.test');
  for (const extension of old.extensions) {
    const credentials = provision.extensions.find(e => e.number === extension.number);
    assert.equal(credentials.password, extension.secret); assert.equal(credentials.username, extension.number);
    assert.ok(!('kind' in credentials)); assert.ok(!('port' in credentials));
  }
  assert.equal((await f.request('gateway', { method: 'PUT', headers, value: { ...old.gateway, revision: state.revision } })).status, 404);
  response = await f.request('settings', { method: 'PUT', headers, value: { ...state.settings, pbxHost: 'pbx.example.test', revision: state.revision } });
  assert.equal(response.status, 200); assert.equal((await (await f.request('provision', { headers })).json()).pbxHost, 'pbx.example.test');
});
