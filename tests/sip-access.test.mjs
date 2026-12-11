import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_SIP_CIDRS, sipCidrs } from '../server/security.mjs';
import { configFingerprint, renderConfig } from '../server/config.mjs';
import { initialState } from '../server/model.mjs';
import { fixture } from './helpers.mjs';

function sipEnvironment(t, value) {
  const previous = process.env.CENTRALINO_SIP_ALLOWED_CIDRS;
  t.after(() => {
    if (previous === undefined) delete process.env.CENTRALINO_SIP_ALLOWED_CIDRS;
    else process.env.CENTRALINO_SIP_ALLOWED_CIDRS = previous;
  });
  if (value === undefined) delete process.env.CENTRALINO_SIP_ALLOWED_CIDRS;
  else process.env.CENTRALINO_SIP_ALLOWED_CIDRS = value;
}

test('unrestricted SIP IPv4 access requires the explicit canonical wildcard', () => {
  assert.deepEqual(sipCidrs('0.0.0.0/0'), ['0.0.0.0/0']);
  assert.deepEqual(sipCidrs(' 0.0.0.0/0, 0.0.0.0/0 '), ['0.0.0.0/0']);
  assert.deepEqual(sipCidrs('127.0.0.1/32,0.0.0.0/0'), ['127.0.0.1/32', '0.0.0.0/0']);
  for (const value of ['1.2.3.4/0', '0.0.0.0/00', '0.0.0.0/1', '0.0.0.0/7', '0.0.0.0/33', '::/0', '*', 'any', '', '0.0.0.0/0,', '0.0.0.0/0\npermit=all']) {
    assert.throws(() => sipCidrs(value), undefined, value);
  }
  assert.throws(() => sipCidrs(Array(33).fill('0.0.0.0/0').join(',')));
});

test('default SIP access stays restricted unless the operator selects the wildcard', t => {
  sipEnvironment(t, undefined);
  assert.equal(sipCidrs().join(','), DEFAULT_SIP_CIDRS);
  const pjsip = renderConfig(initialState())['pjsip.conf'];
  assert.ok(pjsip.includes('deny=0.0.0.0/0\npermit=127.0.0.1/32\n'));
  assert.ok(!pjsip.includes('permit=0.0.0.0/0\n'));
});

test('wildcard access keeps credentials and NAT handling on every enabled extension', t => {
  sipEnvironment(t, '0.0.0.0/0');
  const state = initialState();
  state.extensions.push({ ...state.extensions[0], number: '203', enabled: false });
  state.trunk = { enabled: true, host: 'sip.example.test', username: 'provider-user', password: 'provider-test-secret', number: '0212345678', international: false };
  const pjsip = renderConfig(state)['pjsip.conf'];
  for (const extension of state.extensions.filter(e => e.enabled)) {
    const endpoint = pjsip.split(`[${extension.number}]\ntype=endpoint\n`)[1]?.split('\n\n')[0];
    assert.ok(endpoint, `Endpoint ${extension.number}`);
    assert.ok(endpoint.includes('deny=0.0.0.0/0\npermit=0.0.0.0/0\n'));
    assert.ok(endpoint.includes(`auth=auth-${extension.number}\n`));
    for (const line of ['direct_media=no', 'force_rport=yes', 'rewrite_contact=yes', 'rtp_symmetric=yes']) assert.ok(endpoint.includes(line));
    const authentication = pjsip.split(`[auth-${extension.number}]\n`)[1]?.split('\n\n')[0];
    assert.equal(authentication, `type=auth\nauth_type=userpass\nusername=${extension.number}\npassword=${extension.secret}`);
  }
  assert.ok(!pjsip.includes('[203]'));
  assert.ok(!pjsip.includes('anonymous'));
  const provider = pjsip.split('[provider]\ntype=endpoint\n')[1].split('\n\n')[0];
  assert.ok(!provider.includes('permit=0.0.0.0/0'));
  assert.ok(pjsip.includes('[provider-identify]\ntype=identify\nendpoint=provider\nmatch=sip.example.test\n'));
});

test('switching to dynamic source IPs and back survives restart and apply without replacing credentials', async t => {
  sipEnvironment(t, DEFAULT_SIP_CIDRS);
  const f = await fixture(t);
  const original = f.app.store.get('state');
  const secrets = original.extensions.map(e => e.secret);
  f.ami.connected = true;
  let headers = await f.login();
  let result = await f.request('apply', { method: 'POST', headers, value: { revision: original.revision } });
  assert.equal(result.status, 200, await result.text());
  const previousFingerprint = f.app.store.get('appliedFingerprint');

  for (const value of ['0.0.0.0/0', DEFAULT_SIP_CIDRS]) {
    process.env.CENTRALINO_SIP_ALLOWED_CIDRS = value;
    await f.restart();
    assert.equal(f.app.store.get('state').appliedRevision, 0);
    headers = await f.login();
    result = await f.request('apply', { method: 'POST', headers, value: { revision: original.revision } });
    assert.equal(result.status, 200, await result.text());
    const saved = f.app.store.get('state');
    assert.equal(saved.revision, original.revision);
    assert.equal(saved.appliedRevision, original.revision);
    assert.deepEqual(saved.extensions.map(e => e.secret), secrets);
    assert.equal(f.app.store.get('appliedFingerprint'), configFingerprint(saved));
    const pjsip = readFileSync(join(f.directory, 'asterisk/current/pjsip.conf'), 'utf8');
    assert.equal(pjsip.includes('permit=0.0.0.0/0\n'), value === '0.0.0.0/0');
    const manager = readFileSync(join(f.directory, 'asterisk/manager.conf'), 'utf8');
    assert.ok(manager.includes('bindaddr=127.0.0.1\n'));
    assert.ok(!manager.includes('permit=0.0.0.0/0\n'));
    assert.ok(f.ami.actions.some(action => action.Action === 'Reload' && action.Module === 'res_pjsip.so'));
    if (value === '0.0.0.0/0') assert.notEqual(f.app.store.get('appliedFingerprint'), previousFingerprint);
    else assert.equal(f.app.store.get('appliedFingerprint'), previousFingerprint);
    await f.restart();
    assert.equal(f.app.store.get('state').appliedRevision, original.revision);
  }
});
