import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, addUser, MANAGER_PASSWORD } from './helpers.mjs';
import { base32, totp, totpCounter } from '../server/auth.mjs';
import { migrateLegacyAdmin } from '../server/users.mjs';
import { openStore } from '../server/store.mjs';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';

const tick = () => new Promise(resolve => setImmediate(resolve));
async function setup(t, options) {
  const f = await fixture(t, options), admin = await f.login();
  const { user, credentials } = await addUser(f);
  const manager = await f.login(credentials);
  const revision = () => f.app.store.get('state').revision;
  return { f, admin, manager, managerUser: user, credentials, revision };
}
const call = (f, path, headers, method = 'GET', value) => f.request(path, { method, headers, ...(value !== undefined ? { value } : {}) });

test('manager may create extensions, read statistics and credentials, and apply', async t => {
  const { f, manager, revision } = await setup(t);
  f.ami.connected = true; f.ami.emit('connected'); await tick();
  const state = await (await call(f, 'state', manager)).json();
  assert.equal(state.me.role, 'manager');
  let r = await call(f, 'extensions', manager, 'POST', { revision: revision(), number: '203', name: 'Nuovo', enabled: true });
  assert.equal(r.status, 200, await r.text());
  assert.ok(f.app.store.get('state').extensions.some(e => e.number === '203'));
  r = await call(f, 'provision', manager); assert.equal(r.status, 200);
  const provision = await r.json(); assert.ok(provision.extensions.some(e => e.number === '203' && e.password.length === 48));
  r = await call(f, 'apply', manager, 'POST', { revision: revision() }); assert.equal(r.status, 200, await r.text());
  assert.equal((await call(f, 'calls', manager)).status, 404);
  assert.equal(f.app.store.audit()[0].actor === 'mario' || f.app.store.audit().some(a => a.actor === 'mario'), true);
});

test('manager is refused everything else, with no side effects', async t => {
  const { f, manager, revision } = await setup(t);
  const ext = f.app.store.get('state').extensions[0], before = JSON.stringify(f.app.store.get('state'));
  const denied = [
    ['extensions/' + ext.id, 'PUT', { revision: revision(), number: '201', name: 'Hack', enabled: true }],
    ['extensions/' + ext.id, 'DELETE', { revision: revision() }],
    ['contacts', 'POST', { revision: revision(), name: 'X', phone: '201' }],
    ['routing', 'PUT', { revision: revision() }],
    ['trunk', 'PUT', { revision: revision(), enabled: false }],
    ['settings', 'PUT', { revision: revision(), company: 'X', retentionDays: 30 }],
    ['call', 'POST', { source: '201', target: '202' }],
    ['hangup', 'POST', { channel: 'PJSIP/x' }],
    ['users', 'POST', { username: 'evil', displayName: 'Evil', role: 'admin' }],
    ['users', 'GET'],
  ];
  for (const [path, method, value] of denied) assert.equal((await call(f, path, manager, method, value)).status, 403, `${method} ${path}`);
  assert.equal((await call(f, 'backup', manager)).status, 403);
  assert.equal(JSON.stringify(f.app.store.get('state')), before);
  assert.equal(f.app.store.users.count(), 2);
});

test('manager state hides contacts, provider line, routing, live channels and audit log', async t => {
  const { f, admin, manager } = await setup(t);
  await call(f, 'contacts', admin, 'POST', { revision: 1, name: 'Segreto', phone: '0212345678' });
  const s = f.app.store.get('state'); s.trunk = { enabled: true, host: 'sip.provider.test', username: 'provuser', password: 'provider-secret-1', number: '0299999999', international: false }; f.app.store.put('state', s);
  f.ami.emit('event', { event: 'Newchannel', channel: 'PJSIP/201-1', calleridnum: '201', exten: '202' });
  const text = await (await call(f, 'state', manager)).text();
  for (const secret of ['Segreto', 'sip.provider.test', 'provuser', 'provider-secret-1', '0299999999', 'PJSIP/201-1']) assert.ok(!text.includes(secret), secret);
  const parsed = JSON.parse(text); assert.deepEqual(parsed.audit, []); assert.deepEqual(parsed.state.contacts, []);
  for (const e of parsed.state.extensions) assert.equal(e.secret, undefined);
  assert.ok((await (await call(f, 'state', admin)).text()).includes('Segreto'));
});

test('administrator keeps full access, including user management and exports', async t => {
  const { f, admin } = await setup(t);
  for (const path of ['state', 'provision', 'backup', 'users']) assert.equal((await call(f, path, admin)).status, 200, path);
  const users = (await (await call(f, 'users', admin)).json()).users;
  assert.deepEqual(users.map(u => u.username).sort(), ['admin', 'mario']);
  assert.ok(users.every(u => !('password' in u) && !('mfa' in u && typeof u.mfa === 'object')));
});

test('user endpoints require authentication, CSRF and the exact origin', async t => {
  const { f, admin } = await setup(t);
  assert.equal((await f.request('users')).status, 401);
  assert.equal((await f.request('users', { method: 'POST', headers: { Cookie: admin.Cookie }, value: { username: 'zed', displayName: 'Z', role: 'manager' } })).status, 403);
  assert.equal((await f.request('users', { method: 'POST', headers: { ...admin, Origin: 'http://evil.test' }, value: { username: 'zed', displayName: 'Z', role: 'manager' } })).status, 403);
  assert.equal(f.app.store.users.count(), 2);
});

test('creating users validates input, rejects duplicates and returns a one-time password that works', async t => {
  const { f, admin } = await setup(t);
  const create = value => call(f, 'users', admin, 'POST', value);
  for (const bad of [{ username: 'ab' }, { username: 'Has Space' }, { username: '-lead' }, { username: 'x'.repeat(40) }, { username: '../etc' }]) assert.equal((await create({ displayName: 'N', role: 'manager', ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await create({ username: 'ok1', displayName: 'N', role: 'root' })).status, 400);
  assert.equal((await create({ username: 'ok1', displayName: '', role: 'manager' })).status, 400);
  assert.equal((await create({ username: 'ok1', displayName: 'N', role: 'manager', password: 'short' })).status, 400);
  assert.equal((await create({ username: 'ok1', displayName: 'N', role: 'manager', password: 'ok1ok1ok1-contains-name' })).status, 400);
  assert.equal((await create({ username: 'ok1', displayName: 'N', role: 'manager', password: 'aaaaaaaaaaaaaaaaaaaa' })).status, 400);
  const r = await create({ username: 'Luca', displayName: 'Luca <b>', role: 'manager' });
  assert.equal(r.status, 400, 'markup in names is refused');
  const ok = await create({ username: 'Luca', displayName: 'Luca Rossi', role: 'manager' }); assert.equal(ok.status, 201);
  const body = await ok.json(); assert.match(body.password, /^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){3}$/); assert.equal(body.user.username, 'luca'); assert.equal(body.user.mustChange, true);
  assert.equal((await create({ username: 'LUCA', displayName: 'Dup', role: 'manager' })).status, 409);
  assert.ok(!JSON.stringify(f.app.store.audit()).includes(body.password));
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'LUCA', password: body.password } })).status, 200);
});

test('an administrator-issued password must be changed before anything else is reachable', async t => {
  const { f, admin } = await setup(t);
  const body = await (await call(f, 'users', admin, 'POST', { username: 'nuovo', displayName: 'Nuovo', role: 'manager' })).json();
  const h = await f.login({ username: 'nuovo', password: body.password });
  let r = await call(f, 'state', h); assert.equal(r.status, 403); assert.equal((await r.json()).code, 'password_change_required');
  assert.equal((await call(f, 'provision', h)).status, 403);
  assert.equal((await call(f, 'session', h)).status, 200);
  assert.equal((await call(f, 'account/password', h, 'POST', { current: body.password, password: body.password })).status, 400, 'same password refused');
  assert.equal((await call(f, 'account/password', h, 'POST', { current: 'wrong-wrong-wrong-1', password: 'a-brand-new-password-9' })).status, 403);
  assert.equal((await call(f, 'account/password', h, 'POST', { current: body.password, password: 'a-brand-new-password-9' })).status, 200);
  assert.equal((await call(f, 'state', h)).status, 200);
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'nuovo', password: body.password } })).status, 401);
});

test('changing a password closes the other sessions but keeps the current one', async t => {
  const { f, credentials } = await setup(t);
  const a = await f.login(credentials), b = await f.login(credentials);
  assert.equal((await call(f, 'account/password', a, 'POST', { current: credentials.password, password: 'another-long-password-7' })).status, 200);
  assert.equal((await call(f, 'state', a)).status, 200); assert.equal((await call(f, 'state', b)).status, 401);
});

test('role changes and deactivation apply to sessions that are already open', async t => {
  const { f, admin, manager, managerUser } = await setup(t);
  const { user: second, credentials } = await addUser(f, { username: 'secondo', role: 'admin' });
  const secondHeaders = await f.login(credentials);
  assert.equal((await call(f, 'users', secondHeaders)).status, 200);
  assert.equal((await call(f, 'users/' + second.id, admin, 'PUT', { role: 'manager' })).status, 200);
  assert.equal((await call(f, 'users', secondHeaders)).status, 403, 'demotion is immediate');
  assert.equal((await call(f, 'users/' + managerUser.id, admin, 'PUT', { enabled: false })).status, 200);
  assert.equal((await call(f, 'state', manager)).status, 401, 'deactivation ends the session');
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'mario', password: MANAGER_PASSWORD } })).status, 401);
  await call(f, 'users/' + managerUser.id, admin, 'PUT', { enabled: true });
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'mario', password: MANAGER_PASSWORD } })).status, 200);
});

test('the last administrator and your own account cannot be removed, demoted or disabled', async t => {
  const { f, admin } = await setup(t);
  const me = f.app.store.users.byUsername('admin');
  for (const [method, value] of [['PUT', { role: 'manager' }], ['PUT', { enabled: false }], ['DELETE', {}]]) assert.equal((await call(f, 'users/' + me.id, admin, method, value)).status, 409, method);
  assert.equal((await call(f, `users/${me.id}/password`, admin, 'POST', {})).status, 409);
  assert.equal(f.app.store.users.enabledAdmins(), 1);
  // Even a second administrator cannot take the last enabled admin away.
  const { user: second, credentials } = await addUser(f, { username: 'secondo', role: 'admin' });
  const h2 = await f.login(credentials);
  assert.equal((await call(f, 'users/' + me.id, h2, 'PUT', { enabled: false })).status, 200, 'another admin remains');
  assert.equal(f.app.store.users.enabledAdmins(), 1);
  for (const [method, value] of [['PUT', { role: 'manager' }], ['PUT', { enabled: false }], ['DELETE', {}]]) assert.equal((await call(f, 'users/' + second.id, h2, method, value)).status, 409, 'self ' + method);
  assert.equal((await call(f, 'state', admin)).status, 401, 'the disabled administrator lost the session');
  assert.equal(f.app.store.users.enabledAdmins(), 1);
});

test('resetting a password issues a new one-time password and ends that user\'s sessions', async t => {
  const { f, admin, manager, managerUser } = await setup(t);
  const r = await call(f, `users/${managerUser.id}/password`, admin, 'POST', {}); assert.equal(r.status, 200);
  const { password } = await r.json(); assert.ok(password);
  assert.equal((await call(f, 'state', manager)).status, 401);
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'mario', password: MANAGER_PASSWORD } })).status, 401);
  const h = await f.login({ username: 'mario', password });
  assert.equal((await call(f, 'state', h)).status, 403);
});

test('deleting a user removes the account and its sessions but keeps the audit trail', async t => {
  const { f, admin, manager, managerUser } = await setup(t);
  assert.equal((await call(f, 'users/' + managerUser.id, admin, 'DELETE', {})).status, 200);
  assert.equal((await call(f, 'state', manager)).status, 401);
  assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM sessions WHERE user_id=?').get(managerUser.id).n, 0);
  assert.ok(f.app.store.audit().some(a => a.action.includes('Utente eliminato: mario') && a.actor === 'admin'));
  assert.equal((await call(f, 'users/00000000-0000-4000-8000-000000000000', admin, 'DELETE', {})).status, 404);
  assert.equal((await call(f, 'users/not-a-uuid', admin, 'DELETE', {})).status, 404);
});

test('login does not reveal whether an account exists and locks one account after repeated failures', async t => {
  const { f } = await setup(t);
  const unknown = await f.request('login', { method: 'POST', value: { username: 'nobody', password: 'whatever-long-password' } });
  const wrong = await f.request('login', { method: 'POST', value: { username: 'mario', password: 'whatever-long-password' } });
  assert.equal(unknown.status, 401); assert.equal(wrong.status, 401); assert.equal((await unknown.json()).error, (await wrong.json()).error);
  const mario = f.app.store.users.byUsername('mario');
  f.app.store.db.prepare('INSERT OR REPLACE INTO attempts VALUES(?,?,?)').run('failed-user:' + mario.id, 10, Date.now() + 60000);
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'mario', password: MANAGER_PASSWORD } })).status, 429);
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'admin', password: 'a-long-test-password' } })).status, 200, 'other accounts are unaffected');
});

test('self-service 2FA: enrol with password + code, require it at login, disable again', async t => {
  const { f, credentials } = await setup(t);
  const h = await f.login(credentials);
  assert.equal((await call(f, 'account/mfa/start', h, 'POST', { password: 'wrong-wrong-wrong-1' })).status, 403);
  const started = await (await call(f, 'account/mfa/start', h, 'POST', { password: credentials.password })).json();
  assert.match(started.uri, /^otpauth:\/\/totp\/Centralino:mario\?secret=[A-Z2-7]+&/);
  assert.equal((await call(f, 'account/mfa/confirm', h, 'POST', { otp: '000000' })).status, 400);
  const otp = totp(started.secret, Math.floor(Date.now() / 30000));
  const done = await (await call(f, 'account/mfa/confirm', h, 'POST', { otp })).json(); assert.equal(done.recovery.length, 8);
  assert.equal(f.app.store.users.byUsername('mario').mfa.secret, started.secret);
  assert.equal((await f.request('login', { method: 'POST', value: credentials })).status, 401, 'missing code');
  const next = totp(started.secret, Math.floor(Date.now() / 30000) + 1);
  const h2 = await f.login({ ...credentials, otp: done.recovery[0] });
  assert.equal((await f.request('login', { method: 'POST', value: { ...credentials, otp: done.recovery[0] } })).status, 401, 'recovery code is single use');
  assert.equal((await call(f, 'account/mfa/disable', h2, 'POST', { password: credentials.password, otp: '123456' })).status, 403);
  assert.equal((await call(f, 'account/mfa/disable', h2, 'POST', { password: credentials.password, otp: done.recovery[1] })).status, 200);
  assert.equal(f.app.store.users.byUsername('mario').mfa, null); void next;
});

test('Internet profile: new accounts are issued 2FA, accounts without it cannot sign in, and 2FA cannot be turned off', async t => {
  const secret = base32(Buffer.alloc(20, 9));
  const f = await fixture(t, { origin: 'https://pbx.example.test', internet: true, bind: '127.0.0.1', mfa: { secret, lastCounter: -1, recovery: [] } });
  const fwd = { 'X-Forwarded-For': '203.0.113.5' }, step = () => Math.floor(Date.now() / 30000);
  const admin = await f.login({ otp: totp(secret, step()) }, fwd);
  const created = await (await f.request('users', { method: 'POST', headers: { ...admin, ...fwd }, value: { username: 'mario', displayName: 'Mario', role: 'manager', password: MANAGER_PASSWORD } })).json();
  assert.ok(created.mfa.secret && created.mfa.recovery.length === 8 && created.mfa.uri.startsWith('otpauth://'));
  const login = otp => f.request('login', { method: 'POST', headers: fwd, value: { username: 'mario', password: MANAGER_PASSWORD, ...(otp ? { otp } : {}) } });
  assert.equal((await login()).status, 401);
  assert.equal((await login(totp(created.mfa.secret, step()))).status, 200);
  assert.equal((await f.request('account/mfa/disable', { method: 'POST', headers: { ...admin, ...fwd }, value: { password: 'a-long-test-password', otp: 'x' } })).status, 409);
  // An account without 2FA learns about it only after proving the password.
  f.app.store.users.setMfa(f.app.store.users.byUsername('mario').id, null);
  const guess = await f.request('login', { method: 'POST', headers: fwd, value: { username: 'mario', password: 'wrong-wrong-wrong-1' } });
  assert.equal(guess.status, 401);
  const blocked = await login(); assert.equal(blocked.status, 403); assert.equal((await blocked.json()).code, 'mfa_missing');
  // The administrator can issue a fresh 2FA secret.
  const mario = f.app.store.users.byUsername('mario');
  const reset = await (await f.request(`users/${mario.id}/mfa-reset`, { method: 'POST', headers: { ...admin, ...fwd }, value: {} })).json();
  assert.ok(reset.mfa.secret); assert.notEqual(reset.mfa.secret, created.mfa.secret);
});

test('2FA codes are single use per user and cannot be replayed across accounts', async t => {
  const { f, credentials } = await setup(t);
  const h = await f.login(credentials);
  const started = await (await call(f, 'account/mfa/start', h, 'POST', { password: credentials.password })).json();
  const counter = Math.floor(Date.now() / 30000), otp = totp(started.secret, counter);
  await call(f, 'account/mfa/confirm', h, 'POST', { otp });
  assert.equal((await f.request('login', { method: 'POST', value: { ...credentials, otp } })).status, 401, 'enrolment code cannot be reused');
  assert.equal(totpCounter(started.secret, otp, Date.now(), f.app.store.users.byUsername('mario').mfa.lastCounter), null);
});

test('0.3.0 single-administrator data migrates to a user account with password and 2FA intact', async t => {
  mkdirSync('.test-data', { recursive: true }); const dir = mkdtempSync('.test-data/migrate-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const store = openStore(dir), legacy = { salt: 'abc', hash: 'def', kdf: 'scrypt-32768-8-3', version: 'v1' }, mfa = { secret: 'S', lastCounter: 5, recovery: ['r'] };
  store.put('admin', legacy); store.put('mfa', mfa);
  assert.equal(migrateLegacyAdmin(store), true);
  const admin = store.users.byUsername('admin');
  assert.equal(admin.role, 'admin'); assert.deepEqual(admin.password, legacy); assert.deepEqual(admin.mfa, mfa); assert.equal(admin.mustChange, false);
  assert.equal(store.get('admin'), null); assert.equal(store.get('mfa'), null);
  assert.equal(migrateLegacyAdmin(store), false, 'idempotent');
  store.db.close();
});

test('audit entries record who acted', async t => {
  const { f, manager, admin, revision } = await setup(t);
  await call(f, 'extensions', manager, 'POST', { revision: revision(), number: '204', name: 'X', enabled: true });
  await call(f, 'settings', admin, 'PUT', { revision: revision(), company: 'Nuovo nome', retentionDays: 90 });
  const entries = f.app.store.audit();
  assert.ok(entries.some(a => a.action === 'Modifica interni' && a.actor === 'mario'));
  assert.ok(entries.some(a => a.action === 'Modifica settings' && a.actor === 'admin'));
  const shown = (await (await call(f, 'state', admin)).json()).audit; assert.ok(shown.every(a => 'actor' in a));
});
