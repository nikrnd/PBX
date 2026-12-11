import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, symlinkSync } from 'node:fs';
import { scryptSync } from 'node:crypto';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { passwordHash, checkPassword, base32, totp, totpCounter, secondFactor, hashId, session, newSession, sessionCookie, SESSION_IDLE_MS, SESSION_MAX_MS } from '../server/auth.mjs';
import { deploymentGuard, clientAddress, consumeBudget, sipCidrs, privateAddress } from '../server/security.mjs';
import { renderConfig } from '../server/config.mjs';
import { createApplication } from '../server/server.mjs';
import { fixture, rawRequest, MockAmi } from './helpers.mjs';

function storeFor(t) { mkdirSync('.test-data', { recursive: true }); const dir = mkdtempSync('.test-data/security-'), st = openStore(dir); t.after(() => { st.db.close(); rmSync(dir, { recursive: true, force: true }); }); return st; }
const fixedSecret = base32(Buffer.from('12345678901234567890'));
test('TOTP matches RFC 6238 SHA1 vectors and rejects stale, malformed and replayed codes', () => {
  for (const [time, code] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']]) assert.equal(totp(fixedSecret, Math.floor(time/30), 8), code);
  const now = 1234567890000, step = Math.floor(now/30000), code = totp(fixedSecret, step);
  assert.equal(totpCounter(fixedSecret, code, now), step); assert.equal(totpCounter(fixedSecret, code, now, step), null);
  assert.equal(totpCounter(fixedSecret, code, now + 90000), null);
  for (const v of [null, 123456, '12345', '1234567', 'abcdef']) assert.equal(totpCounter(fixedSecret, v, now), null);
});
test('MFA consumes OTPs and recovery codes once and never bypasses a configured factor', t => {
  const st = storeFor(t), now = 1234567890000, code = totp(fixedSecret, Math.floor(now/30000));
  st.users.insert({ id:'u1', username:'admin', displayName:'A', role:'admin', password:{}, mfa:{ secret: fixedSecret, lastCounter: -1, recovery: [hashId('0123456789ABCDEF')] }, enabled:true, mustChange:false, created:new Date().toISOString() });
  const user = () => st.users.get('u1');
  assert.equal(secondFactor(st, user(), undefined, now), false); assert.equal(secondFactor(st, user(), code, now), true); assert.equal(secondFactor(st, user(), code, now), false);
  assert.equal(secondFactor(st, user(), '0123-4567-89ab-cdef', now), true); assert.equal(secondFactor(st, user(), '0123-4567-89ab-cdef', now), false); assert.deepEqual(user().mfa.recovery, []);
  assert.equal(secondFactor(st, { id:'none', mfa:null }, undefined, now), true, 'accounts without 2FA are decided by the deployment profile');
});
test('password hashing is salted, asynchronous, constant-length and compatible with existing passwords', async () => {
  const a = passwordHash('a-long-test-password'), b = passwordHash('a-long-test-password'); assert.notEqual(a.hash, b.hash); assert.equal(a.kdf, 'scrypt-32768-8-3');
  assert.equal(await checkPassword('a-long-test-password', a), true); assert.equal(await checkPassword('wrong', a), false); assert.equal(await checkPassword('x'.repeat(257), a), false);
  const old = { salt: 'legacy-salt', hash: scryptSync('legacy-password', 'legacy-salt', 64).toString('hex') }; assert.equal(await checkPassword('legacy-password', old), true);
  assert.equal(await checkPassword('test', { salt:'x', hash:'bad' }), false);
});
test('sessions expire after idle and absolute deadlines, cap concurrent sessions and use host cookies for HTTPS', t => {
  const st = storeFor(t), now = Date.now(); st.users.insert({ id:'u1', username:'admin', displayName:'A', role:'admin', password:{}, mfa:null, enabled:true, mustChange:false, created:new Date().toISOString() }); const auth = newSession(st, 'u1', now), req = { headers: { cookie: 'centralino_session=' + auth.token } };
  assert.ok(session(st, req, false, now + 60001, false));
  assert.equal(st.db.prepare('SELECT last_seen FROM sessions').get().last_seen, now, 'background polling must not renew inactivity');
  assert.equal(session(st, req, false, now + SESSION_IDLE_MS), null);
  assert.ok(session(st, req, false, now + 120000));
  assert.equal(session(st, req, false, now + SESSION_MAX_MS), null);
  assert.equal(session(st, req, true, now), null); assert.equal(session(st, { headers:{ cookie:req.headers.cookie+'; '+req.headers.cookie } }, false, now), null);
  for (let i=0;i<6;i++) newSession(st, 'u1', now + i); assert.equal(st.db.prepare('SELECT count(*) n FROM sessions').get().n, 5);
  assert.match(sessionCookie('token', true), /^__Host-centralino_session=token; HttpOnly; SameSite=Strict; Path=\/; Max-Age=28800; Secure$/);
});
test('Internet startup refuses HTTP, non-loopback binding and missing MFA', t => {
  for (const opts of [{ origin:new URL('http://pbx.test'), bind:'127.0.0.1', mfa:{} },{ origin:new URL('https://pbx.test'), bind:'0.0.0.0', mfa:{} },{ origin:new URL('https://pbx.test'), bind:'127.0.0.1', mfa:null }]) assert.throws(() => deploymentGuard({ ...opts, internet:true }));
  assert.doesNotThrow(() => deploymentGuard({ internet:true, origin:new URL('https://pbx.test'), bind:'127.0.0.1', mfa:{} }));
  const st = storeFor(t); st.put('admin', passwordHash('a-long-test-password')); st.put('state', st.get('state')); assert.throws(() => createApplication({ directory:st.dir, origin:'https://pbx.test', internet:true, ami:new MockAmi() }), /2FA/);
});
test('proxy headers are trusted only on loopback by default and use the rightmost appended address', () => {
  const req = { socket:{ remoteAddress:'198.51.100.2' }, headers:{ 'x-forwarded-for':'203.0.113.1' } };
  assert.equal(clientAddress(req, true), '198.51.100.2'); req.socket.remoteAddress='127.0.0.1'; assert.equal(clientAddress(req, true), '203.0.113.1'); assert.equal(clientAddress(req, false), '127.0.0.1');
  req.headers['x-forwarded-for']='1.2.3.4, 2.3.4.5';assert.equal(clientAddress(req,true),'2.3.4.5');
  for (const value of ['1.2.3.4, invalid', '', 'unknown', undefined]) { req.headers['x-forwarded-for']=value; assert.throws(() => clientAddress(req, true)); }
});
test('plain HTTP recognizes private and VPN peers and rejects public IPv4 and IPv6 sources',()=>{
 for(const address of ['127.0.0.1','192.168.1.172','10.66.0.2','172.16.0.1','100.64.0.2','::1','::ffff:192.168.2.3','fd42::1','fe80::1%eth0'])assert.ok(privateAddress(address),address);
 for(const address of ['198.51.100.5','8.8.8.8','172.32.0.1','100.128.0.1','2001:db8::1','not-an-ip',undefined])assert.equal(privateAddress(address),false,address);
});
test('rate limits persist across reopen, expire correctly and bound their table', t => {
  const st = storeFor(t), now = Date.now(); assert.ok(consumeBudget(st,'test',2,1000,now)); assert.ok(consumeBudget(st,'test',2,1000,now)); assert.equal(consumeBudget(st,'test',2,1000,now), false);
  const other = openStore(st.dir); try { assert.equal(consumeBudget(other,'test',2,1000,now), false); } finally { other.db.close(); }
  assert.ok(consumeBudget(st,'test',2,1000,now+1001));
  for(let i=0;i<2047;i++) consumeBudget(st,'ip:'+i,1,100000,now+1002);
  assert.equal(consumeBudget(st,'overflow',1,1000,now+1002), false); assert.equal(st.db.prepare('SELECT count(*) n FROM attempts').get().n, 2048);
});
test('SIP endpoints have a private-network ACL and no anonymous matching; provider inbound is isolated', t => {
  const st = storeFor(t), config = renderConfig(st.get('state'));
  assert.match(config['pjsip.conf'], /context=from-internal\ndeny=0.0.0.0\/0\npermit=127.0.0.1\/32/);
  assert.ok(!config['pjsip.conf'].includes('anonymous'));
  for (const value of ['1.2.3.4/0','1.2.3.999/32','192.168.1.0/24\npermit=0.0.0.0/0','192.168.1.1','::1/128','']) assert.throws(() => sipCidrs(value));
  assert.deepEqual(sipCidrs('192.168.1.172/32,10.66.0.0/24'), ['192.168.1.172/32','10.66.0.0/24']);
});
test('HTTP blocks cross-site reads, invalid media types, large payloads, absolute URLs and static symlink escape', async t => {
  const f = await fixture(t), headers = await f.login();
  assert.equal((await f.request('state',{headers:{...headers,'Sec-Fetch-Site':'cross-site'}})).status,403);
  const post = (body, more = {}) => rawRequest(f.base+'/api/login',{method:'POST',headers:{Host:'127.0.0.1:8080',Origin:'http://127.0.0.1:8080','Content-Type':'application/json',...more},body});
  assert.equal((await post('{}',{'Content-Type':'application/json-invalid'})).status,415);
  assert.equal((await post('{"password":"'+'x'.repeat(9000)+'"}')).status,413);
  assert.equal((await post('[1,2]')).status,400); assert.equal((await post('{bad}')).status,400);
  assert.equal((await rawRequest(f.base,{path:'https://evil.test/api/mode',headers:{Host:'127.0.0.1:8080'}})).status,400);
  assert.equal((await rawRequest(f.base+'/%E0%A4%A',{headers:{Host:'127.0.0.1:8080'}})).status,400);
  const secretPath=join(f.directory,'private-test'), link='dist/security-test-link'; writeFileSync(secretPath,'private fixture'); symlinkSync(join(process.cwd(),secretPath),link); t.after(()=>rmSync(link,{force:true}));
  assert.equal((await rawRequest(f.base+'/security-test-link',{headers:{Host:'127.0.0.1:8080'}})).status,404);
});
test('Internet login requires password plus fresh OTP, uses a secure cookie and rejects OTP replay after restart', async t => {
  const f = await fixture(t,{ origin:'https://pbx.example.test', internet:true, bind:'127.0.0.1', mfa:{secret:fixedSecret,lastCounter:-1,recovery:[]} }), forwarded={'X-Forwarded-For':'203.0.113.1'};
  assert.equal((await f.request('login',{method:'POST',headers:forwarded,value:{username:'admin',password:'a-long-test-password'}})).status,401);
  const otp=totp(fixedSecret,Math.floor(Date.now()/30000)); const headers=await f.login({otp},forwarded); assert.ok(headers.Cookie.startsWith('__Host-centralino_session='));
  const state=await f.request('state',{headers}); assert.equal(state.status,200); assert.equal(state.headers.get('strict-transport-security'),'max-age=31536000'); assert.equal(state.headers.get('cache-control'),'no-store');
  assert.equal((await f.request('logout',{method:'POST',headers,value:{}})).status,200); await f.restart();
  assert.equal((await f.request('login',{method:'POST',headers:forwarded,value:{username:'admin',password:'a-long-test-password',otp}})).status,401);
});
test('provisioning requires a recent login and polling cannot prevent idle expiry', async t => {
  const f=await fixture(t),headers=await f.login(); f.app.store.db.exec('UPDATE sessions SET created=created-360000');
  assert.equal((await f.request('provision',{headers})).status,403); f.app.store.db.exec('UPDATE sessions SET last_seen=last_seen-1800001');
  assert.equal((await f.request('state',{headers})).status,401);
});
