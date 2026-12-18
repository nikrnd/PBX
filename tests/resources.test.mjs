import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import http from 'node:http';
import { fixture } from './helpers.mjs';
import { syncRuntime, modulesConfig } from '../server/config.mjs';
import { EVENT_CLASSES } from '../server/ami.mjs';

const get = (url, headers = {}) => new Promise((resolve, reject) => {
  http.get(url, { headers }, response => { const chunks = []; response.on('data', c => chunks.push(c)); response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) })); }).on('error', reject);
});
const call = (id, started = new Date().toISOString()) => ({ id, source: '201', destination: '202', started, duration: 1, disposition: 'ANSWERED', direction: 'internal' });

test('the console refresh omits register and configuration the browser already holds, and sends them again after a change', async t => {
  const f = await fixture(t), headers = await f.login();
  f.app.store.addCall(call('first'));
  const full = await (await f.request('state', { headers })).json();
  assert.equal(full.calls.length, 1); assert.ok(full.callsVersion); assert.ok(full.stateVersion);
  const held = `state?calls=${encodeURIComponent(full.callsVersion)}&state=${encodeURIComponent(full.stateVersion)}`;
  let light = await (await f.request(held, { headers })).json();
  assert.equal(light.calls, undefined); assert.equal(light.state, undefined); assert.ok(light.runtime); assert.equal(light.callsVersion, full.callsVersion);
  f.app.store.addCall(call('second'));
  light = await (await f.request(held, { headers })).json();
  assert.equal(light.calls.length, 2); assert.equal(light.state, undefined); assert.notEqual(light.callsVersion, full.callsVersion);
  const saved = await f.request('settings', { method: 'PUT', headers, value: { ...full.state.settings, company: 'Nuovo nome', revision: full.state.revision } });
  assert.equal(saved.status, 200); assert.equal((await saved.json()).calls.length, 2);
  light = await (await f.request(held, { headers })).json();
  assert.equal(light.state.settings.company, 'Nuovo nome'); assert.notEqual(light.stateVersion, full.stateVersion);
  // Retention removes old calls: the register version moves too.
  f.app.store.addCall(call('old', '2000-01-01T00:00:00.000Z')); f.app.store.prune();
  assert.equal((await (await f.request(`state?calls=${encodeURIComponent(light.callsVersion)}`, { headers })).json()).calls.length, 2);
  // A write by another process (for example a command-line tool) is detected as well.
  const other = (await import('node:sqlite')).DatabaseSync, db = new other(join(f.directory, 'centralino.sqlite'));
  const before = (await (await f.request('state', { headers })).json()).callsVersion;
  db.prepare('DELETE FROM calls WHERE id=?').run('first:x'); db.prepare("INSERT INTO calls VALUES('cli','201','202',?,1,'ANSWERED','internal')").run(new Date().toISOString()); db.close();
  const after = await (await f.request(`state?calls=${encodeURIComponent(before)}`, { headers })).json();
  assert.equal(after.calls.length, 3);
});

test('the read-only state copy follows every stored change', async t => {
  const f = await fixture(t), store = f.app.store, first = store.peek('state');
  assert.equal(store.peek('state'), first, 'unchanged text is not parsed again');
  const state = store.get('state'); state.settings.company = 'Cambiata'; store.put('state', state);
  assert.equal(store.peek('state').settings.company, 'Cambiata');
});

test('console files are compressed, validated by ETag and still served without compression', async t => {
  const f = await fixture(t), host = { Host: '127.0.0.1:8080' };
  const plain = await get(f.base + '/app.js', host), original = readFileSync('dist/app.js');
  assert.equal(plain.status, 200); assert.deepEqual(plain.body, original); assert.equal(plain.headers['content-encoding'], undefined); assert.equal(plain.headers['cache-control'], 'no-cache');
  const packed = await get(f.base + '/app.js', { ...host, 'Accept-Encoding': 'gzip, deflate, br' });
  assert.equal(packed.headers['content-encoding'], 'gzip'); assert.deepEqual(gunzipSync(packed.body), original); assert.ok(packed.body.length < original.length / 2);
  assert.equal(packed.headers.etag, plain.headers.etag); assert.match(packed.headers.vary, /Accept-Encoding/);
  const again = await get(f.base + '/app.js', { ...host, 'If-None-Match': plain.headers.etag });
  assert.equal(again.status, 304); assert.equal(again.body.length, 0);
  assert.equal((await get(f.base + '/app.js', { ...host, 'Accept-Encoding': 'gzip;q=0' })).headers['content-encoding'], undefined);
  assert.equal((await get(f.base + '/', host)).headers['content-type'], 'text/html; charset=utf-8');
  assert.equal((await get(f.base + '/../server/store.mjs', host)).status, 404);
});

test('Asterisk sends the console only the event classes it uses', () => {
  assert.deepEqual(EVENT_CLASSES.split(',').sort(), ['call', 'cdr', 'security', 'system']);
});

test('existing installations get the module list and the call journal folder, hand edits are kept', async t => {
  const f = await fixture(t), root = join(f.directory, 'asterisk'), modules = join(root, 'modules.conf');
  const legacy = '[modules]\nautoload=yes\nnoload=chan_sip.so\nnoload=res_ari.so\nnoload=res_ari_channels.so\nnoload=res_http_websocket.so\nnoload=chan_iax2.so\n';
  assert.equal(readFileSync(modules, 'utf8'), modulesConfig()); assert.ok(existsSync(join(root, 'log', 'cdr-custom')), 'new installations');
  writeFileSync(modules, legacy); assert.ok(syncRuntime(f.app.store).includes('modules.conf')); assert.equal(readFileSync(modules, 'utf8'), modulesConfig());
  writeFileSync(modules, legacy + 'load=app_queue.so\n'); syncRuntime(f.app.store); assert.match(readFileSync(modules, 'utf8'), /load=app_queue/);
  for (const needed of ['app_dial', 'app_voicemail', 'pbx_config', 'chan_pjsip', 'res_pjsip', 'res_pjsip_acl', 'res_srtp', 'cdr_custom', 'cdr_manager', 'bridge_simple', 'bridge_builtin_features', 'codec_alaw', 'format_wav', 'func_strings', 'func_timeout', 'res_rtp_asterisk'])
    assert.doesNotMatch(modulesConfig(), new RegExp(`noload=${needed}\\.so`), needed);
});

test('the shell health check of the console accepts the same answers as web-health.mjs', async t => {
  const { spawn, spawnSync } = await import('node:child_process');
  let body = '{"mode":"local","version":"x"}', status = 200, seenHost;
  const server = http.createServer((req, res) => { seenHost = req.headers.host; res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body); });
  server.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); t.after(() => server.close());
  const run = origin => new Promise(resolve => { const child = spawn('bash', ['docker/web-health.sh'], { env: { ...process.env, PORT: String(server.address().port), CENTRALINO_ORIGIN: origin } }); child.on('exit', resolve); });
  assert.equal(spawnSync('bash', ['-n', 'docker/web-health.sh']).status, 0);
  assert.equal(await run('https://Centralino.Example.test:443'), 0); assert.equal(seenHost, 'centralino.example.test');
  assert.equal(await run('http://192.168.1.10:8080'), 0); assert.equal(seenHost, '192.168.1.10:8080');
  body = '{"mode":"demo"}'; assert.equal(await run('http://127.0.0.1:8080'), 1);
  body = '<html>Login</html>'; assert.equal(await run('http://127.0.0.1:8080'), 1);
  body = '{"mode":"local"}'; status = 503; assert.equal(await run('http://127.0.0.1:8080'), 1);
});
