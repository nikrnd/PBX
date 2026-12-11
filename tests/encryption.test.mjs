import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readlinkSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fixture, addUser } from './helpers.mjs';
import { renderConfig, configFingerprint, withTransport, stageConfig, syncRuntime } from '../server/config.mjs';
import { initialState } from '../server/model.mjs';
import { runtimeConfig } from '../server/runtime.mjs';
import { generateSelfSigned, checkCertificatePair, parseHosts } from '../server/tls.mjs';

const pjsip = (security, extra = {}) => renderConfig({ ...initialState(), security: { certificate: 'x', ...security }, ...extra })['pjsip.conf'];
const rev = f => f.app.store.get('state').revision;
const put = (f, path, h, method, value) => f.request(path, { method, headers: h, value: { revision: rev(f), ...value } });
const pair = (hosts = ['pbx.example.test']) => generateSelfSigned(hosts);

test('default render is unchanged: no TLS, no SRTP', () => {
  const base = initialState(), text = renderConfig(base)['pjsip.conf'];
  assert.match(text, /\[transport-udp\]/); assert.doesNotMatch(text, /tls|srtp|sdes/i);
  const legacy = { ...base }; delete legacy.security;
  assert.equal(renderConfig(legacy)['pjsip.conf'], text, 'states saved by 0.4.0 render the same');
  assert.equal(configFingerprint(legacy), configFingerprint(base));
});

test('transport modes render the right sockets and endpoint bindings', () => {
  const both = pjsip({ transport: 'both', srtp: 'off' });
  assert.match(both, /\[transport-udp\][\s\S]*\[transport-tls\]\ntype=transport\nprotocol=tls\nbind=0\.0\.0\.0:5061\ncert_file=@TLS_DIR@\/server\.crt\npriv_key_file=@TLS_DIR@\/server\.key\nmethod=tlsv1_2/);
  assert.doesNotMatch(both, /\ntransport=transport-/, 'endpoints follow the transport the phone registered on');
  const only = pjsip({ transport: 'tls', srtp: 'off' });
  assert.doesNotMatch(only, /\[transport-udp\]/); assert.match(only, /\[201\]\ntype=endpoint\ntransport=transport-tls\n/);
});

test('SRTP modes: optional is opportunistic, required is strict, off writes nothing', () => {
  assert.match(pjsip({ transport: 'both', srtp: 'optional' }), /media_encryption=sdes\nmedia_encryption_optimistic=yes\n/);
  const required = pjsip({ transport: 'tls', srtp: 'required' });
  assert.match(required, /media_encryption=sdes\n/); assert.doesNotMatch(required, /optimistic/);
  assert.doesNotMatch(pjsip({ transport: 'tls', srtp: 'off' }), /media_encryption/);
});

test('TLS ports from .env are rendered and patched into the active generation', () => {
  const net = runtimeConfig({ CENTRALINO_TLS_PORT: '5071' });
  const text = renderConfig({ ...initialState(), security: { transport: 'both', srtp: 'off', certificate: 'x' } }, net)['pjsip.conf'];
  assert.match(text, /bind=0\.0\.0\.0:5071/);
  const moved = withTransport(text, runtimeConfig({ CENTRALINO_TLS_PORT: '5081', CENTRALINO_SIP_PORT: '5090' }));
  assert.match(moved, /protocol=udp\nbind=0\.0\.0\.0:5090/); assert.match(moved, /protocol=tls\nbind=0\.0\.0\.0:5081/);
  assert.throws(() => withTransport('[other]\n', net), /non riconosciuta/);
});

test('TLS port validation', () => {
  assert.equal(runtimeConfig({}).tls, 5061);
  for (const env of [{ CENTRALINO_TLS_PORT: '5060' }, { CENTRALINO_TLS_PORT: '8080' }, { CENTRALINO_TLS_PORT: '5038' }, { CENTRALINO_TLS_PORT: '10050' }, { CENTRALINO_TLS_PORT: '80' }, { CENTRALINO_TLS_PORT: 'x' }, { CENTRALINO_TLS_PORT: '5443', CENTRALINO_HTTPS_PORT: '5443' }])
    assert.throws(() => runtimeConfig(env), Error, JSON.stringify(env));
});

test('self-signed certificates are real X.509 and pass the upload checks', async () => {
  const made = pair(['pbx.example.test', '192.168.1.10']);
  const { info, keyPem } = checkCertificatePair(made.certificate, made.privateKey);
  assert.equal(info.selfSigned, true); assert.deepEqual(info.names, ['DNS:pbx.example.test', 'IP:192.168.1.10']); assert.ok(info.daysLeft > 1800);
  assert.match(keyPem, /BEGIN PRIVATE KEY/);
  const { X509Certificate } = await import('node:crypto'); const x = new X509Certificate(made.certificate);
  assert.equal(x.ca, true, 'Android installs it as a CA certificate'); assert.match(x.keyUsage?.join?.(',') ?? '', /DigitalSignature|keyCertSign|1\.3\.6/i);
  assert.throws(() => parseHosts(''), /Indica/); assert.throws(() => parseHosts('a b c d e f.example'), /Al massimo/); assert.throws(() => parseHosts('bad host!'), /nome host|IPv4/);
});

test('certificate uploads are validated', () => {
  const a = pair(), b = pair();
  assert.throws(() => checkCertificatePair(a.certificate, b.privateKey), /non corrisponde/);
  assert.throws(() => checkCertificatePair('not a cert', a.privateKey), /PEM/);
  assert.throws(() => checkCertificatePair(a.certificate, 'junk'), /Chiave privata non leggibile/);
  assert.throws(() => checkCertificatePair(a.certificate, '-----BEGIN ENCRYPTED PRIVATE KEY-----\nAAAA\n-----END ENCRYPTED PRIVATE KEY-----'), /password/);
  assert.throws(() => checkCertificatePair(a.certificate, 'x'.repeat(70000)), /troppo grande/);
  assert.throws(() => checkCertificatePair(undefined, undefined), /PEM/);
  const old = generateSelfSigned(['old.example.test'], -5);
  assert.throws(() => checkCertificatePair(old.certificate, old.privateKey), /scaduto/);
});

test('API: only administrators reach the security card; managers are refused without side effects', async t => {
  const f = await fixture(t), admin = await f.login(), { credentials } = await addUser(f), manager = await f.login(credentials);
  const before = JSON.stringify(f.app.store.get('state'));
  for (const [path, method] of [['security', 'GET'], ['security', 'PUT'], ['security/certificate', 'GET'], ['security/certificate', 'POST'], ['security/certificate/generate', 'POST'], ['security/certificate', 'DELETE']]) {
    const r = await f.request(path, { method, headers: manager, ...(method !== 'GET' ? { value: { revision: rev(f) } } : {}) });
    assert.equal(r.status, 403, `${method} ${path}`);
  }
  assert.equal(JSON.stringify(f.app.store.get('state')), before);
  const state = await (await f.request('state', { headers: manager })).json();
  assert.equal(state.state.security, undefined, 'manager state does not include the encryption settings');
  assert.equal((await f.request('security', { headers: admin })).status, 200);
});

test('API: TLS cannot be enabled without a certificate; generate, enable, apply, remove', async t => {
  const f = await fixture(t), admin = await f.login();
  f.ami.connected = true; f.ami.emit('connected');
  let r = await put(f, 'security', admin, 'PUT', { transport: 'both', srtp: 'off' });
  assert.equal(r.status, 409); assert.equal((await r.json()).code, 'certificate_missing');
  r = await put(f, 'security/certificate/generate', admin, 'POST', {});
  assert.equal(r.status, 400, 'no hosts and no PBX address configured');
  r = await put(f, 'security/certificate/generate', admin, 'POST', { hosts: 'pbx.example.test 192.168.2.3' });
  assert.equal(r.status, 200, await r.text());
  const root = join(resolve(f.directory), 'asterisk', 'tls');
  assert.ok(readlinkSync(join(root, 'current'))); assert.equal(statSync(join(root, 'current', 'server.key')).mode & 0o777, 0o600);
  const info = await (await f.request('security', { headers: admin })).json();
  assert.equal(info.certificate.selfSigned, true); assert.equal(info.certificate.keyMatches, true); assert.equal(info.certificate.pem, undefined); assert.equal(info.listening, false);
  assert.equal(JSON.stringify(info).includes('PRIVATE KEY'), false);
  assert.equal(f.app.store.get('state').security.certificate, info.certificate.fingerprint);
  // SRTP needs TLS; solo-TLS conflicts with the provider line.
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'udp', srtp: 'required' })).status, 409);
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'x', srtp: 'off' })).status, 400);
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'both', srtp: 'maybe' })).status, 400);
  r = await put(f, 'security', admin, 'PUT', { transport: 'both', srtp: 'optional' }); assert.equal(r.status, 200, await r.text());
  const st = f.app.store.get('state'); assert.notEqual(st.appliedRevision, st.revision, 'applying is required');
  r = await put(f, 'apply', admin, 'POST', {}); assert.equal(r.status, 200, await r.text());
  const active = readFileSync(join(f.directory, 'asterisk', 'current', 'pjsip.conf'), 'utf8');
  assert.ok(active.includes(`cert_file=${join(resolve(f.directory), 'asterisk', 'tls', 'current')}/server.crt`), 'placeholder replaced by the real path');
  assert.ok(!active.includes('@TLS_DIR@')); assert.ok(existsSync(join(root, 'current', 'server.crt')));
  // Provider line cannot be enabled in TLS-only mode, and TLS-only cannot be set with it enabled.
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'tls', srtp: 'required' })).status, 200);
  const trunk = { enabled: true, host: 'sip.example.test', username: 'u1', password: 'password123', number: '0212345678', international: false };
  assert.equal((await put(f, 'trunk', admin, 'PUT', trunk)).status, 409);
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'both', srtp: 'off' })).status, 200);
  assert.equal((await put(f, 'trunk', admin, 'PUT', trunk)).status, 200);
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'tls', srtp: 'off' })).status, 409);
  // Certificate removal only while TLS is off.
  assert.equal((await put(f, 'security/certificate', admin, 'DELETE', {})).status, 409);
  assert.equal((await put(f, 'security', admin, 'PUT', { transport: 'udp', srtp: 'off' })).status, 200);
  assert.equal((await put(f, 'security/certificate', admin, 'DELETE', {})).status, 200);
  assert.equal(existsSync(root), false); assert.equal(f.app.store.get('state').security.certificate, '');
  assert.ok(f.app.store.audit().some(a => /Certificato TLS autofirmato generato/.test(a.action)));
  assert.equal(f.app.store.audit().some(a => /PRIVATE KEY/.test(a.action)), false);
});

test('API: upload installs a pair, rejects a mismatch, and replacing keeps only one generation', async t => {
  const f = await fixture(t), admin = await f.login(), a = pair(), b = pair(['other.example.test']);
  let r = await put(f, 'security/certificate', admin, 'POST', { certificate: a.certificate, key: b.privateKey });
  assert.equal(r.status, 400); assert.match((await r.json()).error, /non corrisponde/);
  assert.equal(existsSync(join(f.directory, 'asterisk', 'tls', 'current')), false, 'a rejected upload leaves nothing behind');
  r = await put(f, 'security/certificate', admin, 'POST', { certificate: a.certificate, key: a.privateKey }); assert.equal(r.status, 200, await r.text());
  r = await put(f, 'security/certificate', admin, 'POST', { certificate: b.certificate, key: b.privateKey }); assert.equal(r.status, 200);
  const root = join(f.directory, 'asterisk', 'tls');
  assert.equal(readdirSync(root).filter(x => x !== 'current').length, 1);
  const pem = await (await f.request('security/certificate', { headers: admin })).json();
  assert.match(pem.pem, /BEGIN CERTIFICATE/); assert.doesNotMatch(pem.pem, /PRIVATE/);
  // A stale revision is refused and does not replace the installed pair.
  r = await f.request('security/certificate', { method: 'POST', headers: admin, value: { revision: 1, certificate: a.certificate, key: a.privateKey } });
  assert.equal(r.status, 409);
  assert.equal(readdirSync(root).filter(x => x !== 'current').length, 1);
  assert.equal(readFileSync(join(root, 'current', 'server.crt'), 'utf8').trim(), checkCertificatePair(b.certificate, b.privateKey).certPem.trim());
});

test('apply is refused when TLS is on but the certificate files are missing', async t => {
  const f = await fixture(t), admin = await f.login();
  f.ami.connected = true; f.ami.emit('connected');
  await put(f, 'security/certificate/generate', admin, 'POST', { hosts: '10.0.0.5' });
  await put(f, 'security', admin, 'PUT', { transport: 'both', srtp: 'off' });
  const { rmSync } = await import('node:fs'); rmSync(join(f.directory, 'asterisk', 'tls'), { recursive: true });
  const reloadsBefore = f.ami.actions.filter(a => a.Action === 'Reload').length;
  const r2 = await put(f, 'apply', admin, 'POST', {}); assert.equal(r2.status, 409);
  assert.equal(f.ami.actions.filter(a => a.Action === 'Reload').length, reloadsBefore, 'Asterisk is not reloaded');
});

test('provisioning data exposes the TLS port and modes to credential readers', async t => {
  const f = await fixture(t), admin = await f.login();
  const p = await (await f.request('provision', { headers: admin })).json();
  assert.equal(p.tlsPort, 5061); assert.deepEqual(p.security, { transport: 'udp', srtp: 'off' });
});

test('syncRuntime keeps TLS bind in step with .env', async t => {
  const f = await fixture(t); await f.app.close();
  const { openStore } = await import('../server/store.mjs'); const st = openStore(f.directory);
  const state = st.get('state'); state.security = { transport: 'both', srtp: 'off', certificate: 'x' }; st.put('state', state);
  stageConfig(state, join(st.dir, 'asterisk'), runtimeConfig({}));
  const { activateConfig } = await import('../server/config.mjs'); activateConfig(stageConfig(state, join(st.dir, 'asterisk'), runtimeConfig({})));
  const changed = syncRuntime(st, runtimeConfig({ CENTRALINO_TLS_PORT: '5099' }));
  assert.ok(changed.includes('pjsip.conf'));
  assert.match(readFileSync(join(st.dir, 'asterisk', 'current', 'pjsip.conf'), 'utf8'), /protocol=tls\nbind=0\.0\.0\.0:5099/);
  st.db.close(); await f.restart();
});
