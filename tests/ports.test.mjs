import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, chmodSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { runtimeConfig, DEFAULTS } from '../server/runtime.mjs';
import { parseEnv, loadDotEnv } from '../server/dotenv.mjs';
import { renderConfig, bootstrapAsterisk, syncRuntime, configFingerprint } from '../server/config.mjs';
import { openStore } from '../server/store.mjs';
import { initialState } from '../server/model.mjs';
import { createApplication } from '../server/server.mjs';
import { fixture, rawRequest, MockAmi } from './helpers.mjs';

const run = (command, args, env = {}, input) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { env: { ...process.env, CENTRALINO_NO_DOTENV: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; child.stdout.on('data', c => output += c); child.stderr.on('data', c => output += c);
  child.on('error', reject); child.on('exit', code => resolve({ code, output }));
});
const scratch = (t, name) => { mkdirSync('.test-data', { recursive: true }); const dir = mkdtempSync(`.test-data/${name}-`); t.after(() => rmSync(dir, { recursive: true, force: true })); return dir; };

test('defaults keep the documented ports and every override is validated', () => {
  assert.deepEqual({ ...runtimeConfig({}) }, { web: 8080, sip: 5060, tls: 5061, sipBind: '0.0.0.0', ami: 5038, rtpStart: 10000, rtpEnd: 10199, https: null });
  const custom = runtimeConfig({ CENTRALINO_PORT: '8070', CENTRALINO_SIP_PORT: '5080', CENTRALINO_RTP_START: '20000', CENTRALINO_RTP_END: '20099', CENTRALINO_AMI_PORT: '5039', CENTRALINO_SIP_BIND: '192.168.1.10', CENTRALINO_HTTPS_PORT: '8443' });
  assert.deepEqual({ ...custom }, { web: 8070, sip: 5080, tls: 5061, sipBind: '192.168.1.10', ami: 5039, rtpStart: 20000, rtpEnd: 20099, https: 8443 });
  assert.equal(runtimeConfig({ PORT: '9000', CENTRALINO_PORT: '8070' }).web, 9000, 'PORT (container) wins over CENTRALINO_PORT');
  assert.equal(runtimeConfig({ CENTRALINO_SIP_PORT: '  5090 ' }).sip, 5090);
  const bad = [
    { CENTRALINO_SIP_PORT: 'abc' }, { CENTRALINO_SIP_PORT: '5060.5' }, { CENTRALINO_SIP_PORT: '0' }, { CENTRALINO_SIP_PORT: '80' }, { CENTRALINO_SIP_PORT: '70000' }, { CENTRALINO_SIP_PORT: '-1' }, { CENTRALINO_SIP_PORT: '5060; rm' },
    { CENTRALINO_PORT: '0' }, { PORT: 'invalid' }, { CENTRALINO_AMI_PORT: '22' },
    { CENTRALINO_RTP_START: '10000', CENTRALINO_RTP_END: '10010' }, { CENTRALINO_RTP_START: '20000', CENTRALINO_RTP_END: '10000' }, { CENTRALINO_RTP_START: '10000', CENTRALINO_RTP_END: '30000' },
    { CENTRALINO_SIP_PORT: '10050' }, { CENTRALINO_AMI_PORT: '10050' }, { CENTRALINO_PORT: '10050' },
    { CENTRALINO_PORT: '5060' }, { CENTRALINO_AMI_PORT: '5060' }, { CENTRALINO_PORT: '5038' },
    { CENTRALINO_HTTPS_PORT: '8080' }, { CENTRALINO_SIP_BIND: 'example.com' }, { CENTRALINO_SIP_BIND: '::1' }, { CENTRALINO_SIP_BIND: '0.0.0.0\npermit=all' },
  ];
  for (const env of bad) assert.throws(() => runtimeConfig(env), Error, JSON.stringify(env));
  assert.throws(() => runtimeConfig({ PORT: 'x' }), /PORT deve essere compresa tra 1 e 65535/);
});

test('generated PJSIP and static Asterisk files follow the configured ports; defaults are unchanged', t => {
  assert.ok(renderConfig(initialState(), runtimeConfig({}))['pjsip.conf'].includes('[transport-udp]\ntype=transport\nprotocol=udp\nbind=0.0.0.0:5060\n'));
  const net = runtimeConfig({ CENTRALINO_SIP_PORT: '5080', CENTRALINO_SIP_BIND: '192.168.1.10', CENTRALINO_RTP_START: '20000', CENTRALINO_RTP_END: '20099', CENTRALINO_AMI_PORT: '5039' });
  assert.ok(renderConfig(initialState(), net)['pjsip.conf'].includes('bind=192.168.1.10:5080\n'));
  assert.notEqual(configFingerprint(initialState(), net), configFingerprint(initialState(), runtimeConfig({})));
  const dir = scratch(t, 'ports'), store = openStore(dir);
  bootstrapAsterisk(store, { net });
  const read = name => readFileSync(join(dir, 'asterisk', name), 'utf8');
  assert.match(read('manager.conf'), /port=5039\nbindaddr=127\.0\.0\.1\n/);
  assert.match(read('rtp.conf'), /rtpstart=20000\nrtpend=20099\n/);
  assert.equal(store.get('ami').port, 5039);
  assert.ok(readFileSync(join(dir, 'asterisk', 'current', 'pjsip.conf'), 'utf8').includes('bind=192.168.1.10:5080'));
  store.db.close();
});

test('syncRuntime updates ports in place, is idempotent and never activates unapplied edits', t => {
  const dir = scratch(t, 'sync'), store = openStore(dir);
  bootstrapAsterisk(store, { net: runtimeConfig({}) });
  const state = store.get('state'); state.appliedRevision = state.revision; store.put('state', state); store.put('appliedFingerprint', configFingerprint(state, runtimeConfig({})));
  const net = runtimeConfig({ CENTRALINO_SIP_PORT: '5099', CENTRALINO_AMI_PORT: '5040', CENTRALINO_RTP_START: '30000', CENTRALINO_RTP_END: '30199' });
  const active = () => readFileSync(join(dir, 'asterisk', 'current', 'pjsip.conf'), 'utf8');
  const secretsBefore = active().replace(/bind=[^\n]*/, '');
  const changed = syncRuntime(store, net);
  assert.deepEqual(changed.sort(), ['AMI', 'manager.conf', 'pjsip.conf', 'rtp.conf']);
  assert.ok(active().includes('bind=0.0.0.0:5099\n')); assert.equal(active().replace(/bind=[^\n]*/, ''), secretsBefore);
  assert.equal(store.get('ami').port, 5040);
  assert.equal(store.get('appliedFingerprint'), configFingerprint(store.get('state'), net), 'a fully applied configuration stays applied');
  assert.deepEqual(syncRuntime(store, net), [], 'second run changes nothing');
  // Unapplied edits must not leak into the active generation.
  const pending = store.get('state'); pending.extensions.push({ id: 'x', number: '299', name: 'Pending', enabled: true, secret: 'pendingsecret' }); pending.revision++; store.put('state', pending);
  syncRuntime(store, runtimeConfig({ CENTRALINO_SIP_PORT: '5100' }));
  assert.ok(active().includes('bind=0.0.0.0:5100\n')); assert.ok(!active().includes('pendingsecret'));
  assert.notEqual(store.get('state').appliedRevision, store.get('state').revision);
  store.db.close();
});

test('sync-config command works end to end and fails clearly before setup', async t => {
  const dir = scratch(t, 'syncbin');
  let r = await run(process.execPath, ['server/sync-config.mjs'], { CENTRALINO_DATA_DIR: dir });
  assert.equal(r.code, 1); assert.match(r.output, /Esegui prima il setup/);
  const store = openStore(dir); bootstrapAsterisk(store); store.db.close();
  r = await run(process.execPath, ['server/sync-config.mjs'], { CENTRALINO_DATA_DIR: dir, CENTRALINO_SIP_PORT: '5071' });
  assert.equal(r.code, 0, r.output); assert.match(r.output, /SIP UDP 5071/); assert.match(r.output, /Riavvia Asterisk/);
  r = await run(process.execPath, ['server/sync-config.mjs'], { CENTRALINO_DATA_DIR: dir, CENTRALINO_SIP_PORT: '5071' });
  assert.match(r.output, /Nessuna modifica/);
  r = await run(process.execPath, ['server/sync-config.mjs'], { CENTRALINO_DATA_DIR: dir, CENTRALINO_SIP_PORT: '80' });
  assert.equal(r.code, 1); assert.match(r.output, /CENTRALINO_SIP_PORT/);
});

test('.env parsing accepts only Centralino variables and lets real environment variables win', t => {
  assert.deepEqual(parseEnv('# c\n\nCENTRALINO_SIP_PORT=5080 # note\nexport BIND_ADDRESS="0.0.0.0"\nPORT=\'9000\'\nPATH=/evil\nNODE_OPTIONS=--require x\nBROKEN LINE\nCENTRALINO_X = a b\r\n'),
    { CENTRALINO_SIP_PORT: '5080', BIND_ADDRESS: '0.0.0.0', PORT: '9000', CENTRALINO_X: 'a b' });
  const dir = scratch(t, 'dotenv'), file = join(dir, '.env'); writeFileSync(file, 'CENTRALINO_SIP_PORT=5080\nCENTRALINO_RTP_START=20000\nPATH=/evil\n', { mode: 0o600 });
  const env = { CENTRALINO_RTP_START: '15000' };
  assert.deepEqual(loadDotEnv(file, env), ['CENTRALINO_SIP_PORT']);
  assert.deepEqual(env, { CENTRALINO_RTP_START: '15000', CENTRALINO_SIP_PORT: '5080' });
  assert.deepEqual(loadDotEnv(join(dir, 'missing'), {}), []);
  chmodSync(file, 0o666); assert.throws(() => loadDotEnv(file, {}), /chmod 600/);
});

test('the server reads its port from .env without Docker and the voice ports from the same file', async t => {
  const dir = scratch(t, 'envboot'), store = openStore(dir);
  const { createUser } = await import('../server/users.mjs');
  await createUser(store, { username: 'admin', displayName: 'A', role: 'admin', password: 'a-long-test-password', mustChange: false });
  bootstrapAsterisk(store); store.db.close();
  const reservation = http.createServer(); reservation.listen(0, '127.0.0.1'); await once(reservation, 'listening'); const port = reservation.address().port; await new Promise(r => reservation.close(r));
  const envFile = join(dir, 'custom.env'); writeFileSync(envFile, `CENTRALINO_PORT=${port}\nCENTRALINO_ORIGIN=http://127.0.0.1:${port}\nCENTRALINO_SIP_PORT=5077\n`, { mode: 0o600 });
  const env = { ...process.env, CENTRALINO_ENV_FILE: envFile, CENTRALINO_DATA_DIR: dir, CENTRALINO_INTERNET: '0' }; delete env.PORT; delete env.CENTRALINO_NO_DOTENV; delete env.CENTRALINO_ORIGIN; delete env.CENTRALINO_SIP_PORT; delete env.CENTRALINO_PORT;
  const child = spawn(process.execPath, ['server/server.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; child.stdout.on('data', c => out += c); child.stderr.on('data', c => out += c);
  t.after(() => child.kill('SIGKILL'));
  const end = Date.now() + 8000; while (!out.includes('backend HTTP')) { if (child.exitCode !== null || Date.now() > end) throw new Error(out); await new Promise(r => setTimeout(r, 20)); }
  assert.ok(out.includes(`127.0.0.1:${port}`));
  const login = await rawRequest(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'a-long-test-password' }) });
  assert.equal(login.status, 200);
  const headers = { Host: `127.0.0.1:${port}`, Cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.equal((await (await rawRequest(`http://127.0.0.1:${port}/api/state`, { headers })).json()).ports.sip, 5077);
  assert.equal((await (await rawRequest(`http://127.0.0.1:${port}/api/provision`, { headers })).json()).sipPort, 5077);
  child.kill('SIGTERM'); assert.equal((await once(child, 'exit'))[0], 0);
});

test('API reports the configured voice ports and the web console refuses an origin that hides the HTTPS port', async t => {
  const network = runtimeConfig({ CENTRALINO_SIP_PORT: '5088', CENTRALINO_RTP_START: '40000', CENTRALINO_RTP_END: '40099' });
  const f = await fixture(t, { network }), headers = await f.login();
  const s = await (await f.request('state', { headers })).json(); assert.deepEqual(s.ports, { sip: 5088, tls: 5061, rtpStart: 40000, rtpEnd: 40099 });
  assert.equal((await (await f.request('provision', { headers })).json()).sipPort, 5088);
  const dir = scratch(t, 'origin'), store = openStore(dir); const { createUser } = await import('../server/users.mjs');
  await createUser(store, { username: 'admin', displayName: 'A', role: 'admin', password: 'a-long-test-password', mustChange: false });
  store.users.setMfa(store.users.byUsername('admin').id, { secret: 'AAAAAAAAAAAAAAAA', lastCounter: 0, recovery: [] }); bootstrapAsterisk(store); store.db.close();
  const base = { directory: dir, internet: true, bind: '127.0.0.1', ami: new MockAmi() };
  assert.throws(() => createApplication({ ...base, origin: 'https://pbx.example.test', network: runtimeConfig({ CENTRALINO_HTTPS_PORT: '8443' }) }), /porta HTTPS configurata \(8443\)/);
  const ok = createApplication({ ...base, origin: 'https://pbx.example.test:8443', network: runtimeConfig({ CENTRALINO_HTTPS_PORT: '8443' }) }); await ok.close();
  const plain = createApplication({ ...base, origin: 'https://pbx.example.test', network: runtimeConfig({}) }); await plain.close();
});

test('SIP port health check sees a real UDP socket and rejects a closed or invalid port', async t => {
  const socket = dgram.createSocket('udp4'); socket.bind(0, '127.0.0.1'); await once(socket, 'listening'); t.after(() => socket.close());
  const port = socket.address().port;
  let r = await run('sh', ['docker/asterisk-port-check.sh', String(port)]); assert.equal(r.code, 0, r.output);
  r = await run('sh', ['docker/asterisk-port-check.sh'], { CENTRALINO_SIP_PORT: String(port) }); assert.equal(r.code, 0, r.output);
  const closed = dgram.createSocket('udp4'); closed.bind(0, '127.0.0.1'); await once(closed, 'listening'); const free = closed.address().port; closed.close(); await once(closed, 'close').catch(() => {});
  r = await run('sh', ['docker/asterisk-port-check.sh', String(free)]); assert.equal(r.code, 1); assert.match(r.output, new RegExp(`UDP ${free}`));
  for (const bad of ['abc', '5060;id', '-1']) assert.equal((await run('sh', ['docker/asterisk-port-check.sh', bad])).code, 2, bad);
  const dir = scratch(t, 'proc'); const table = join(dir, 'udp'); writeFileSync(table, '  sl  local_address rem_address   st\n   0: 00000000:13C4 00000000:0000 07\n   1: 0100007F:0035 00000000:13C4 07\n');
  assert.equal((await run('sh', ['docker/asterisk-port-check.sh', '5060', table])).code, 0);
  assert.equal((await run('sh', ['docker/asterisk-port-check.sh', '53', table])).code, 0);
  writeFileSync(table, '  sl  local_address rem_address   st\n   1: 0100007F:0035 00000000:13C4 07\n');
  assert.equal((await run('sh', ['docker/asterisk-port-check.sh', '5060', table])).code, 1, 'a remote port is not a listener');
});

test('Compose passes the ports to every service that needs them and starts the port sync before the PBX', () => {
  const base = parse(readFileSync('compose.yaml', 'utf8'), { merge: true }), prod = parse(readFileSync('compose.internet.yaml', 'utf8'), { merge: true });
  for (const key of ['setup', 'init', 'pbx', 'web']) for (const name of ['CENTRALINO_SIP_PORT', 'CENTRALINO_RTP_START', 'CENTRALINO_RTP_END', 'CENTRALINO_AMI_PORT', 'CENTRALINO_SIP_BIND']) assert.ok(base.services[key].environment[name], `${key}.${name}`);
  assert.equal(base.services.pbx.environment.CENTRALINO_SIP_PORT, '${CENTRALINO_SIP_PORT:-5060}');
  assert.equal(base.services.pbx.depends_on.init.condition, 'service_completed_successfully');
  assert.equal(base.services.web.depends_on.pbx.condition, 'service_healthy');
  assert.deepEqual(base.services.init.command, ['node', 'server/sync-config.mjs']); assert.equal(base.services.init.network_mode, 'none'); assert.equal(base.services.init.read_only, true);
  assert.equal(base.services.pbx.network_mode, 'host');
  assert.match(prod.services.https.environment.NGINX_ENVSUBST_FILTER, /HTTPS_/);
  assert.equal(prod.services.https.environment.CENTRALINO_HTTPS_PORT, '${CENTRALINO_HTTPS_PORT:-443}');
  assert.match(readFileSync('docker/https.conf.template', 'utf8'), /listen \$\{CENTRALINO_HTTPS_PORT\} ssl;\n\s+listen \[::\]:\$\{CENTRALINO_HTTPS_PORT\} ssl;/);
  const env = readFileSync('.env.example', 'utf8'); for (const name of ['CENTRALINO_PORT', 'CENTRALINO_SIP_PORT', 'CENTRALINO_RTP_START', 'CENTRALINO_RTP_END', 'CENTRALINO_AMI_PORT']) assert.match(env, new RegExp(`^${name}=\\d+$`, 'm'));
  const defaults = runtimeConfig(Object.fromEntries(env.split('\n').filter(l => /^CENTRALINO_(SIP_PORT|RTP_START|RTP_END|AMI_PORT|PORT)=/.test(l)).map(l => l.split('='))));
  assert.equal(defaults.sip, DEFAULTS.sip); assert.equal(defaults.rtpEnd, DEFAULTS.rtpEnd);
});
