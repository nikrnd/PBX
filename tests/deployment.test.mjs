import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { parse } from 'yaml';
import { scryptSync } from 'node:crypto';
import { configFingerprint } from '../server/config.mjs';
import { fixture } from './helpers.mjs';

test('Compose LAN and Internet configs parse with inherited restrictions and keep web on loopback',()=>{
 const base=parse(readFileSync('compose.yaml','utf8'),{merge:true}),prod=parse(readFileSync('compose.internet.yaml','utf8'),{merge:true});
 for(const key of ['setup','pbx','web']){const s=base.services[key];assert.equal(s.read_only,true);assert.equal(s.user,'10001:10001');assert.deepEqual(s.cap_drop,['ALL']);assert.ok(s.security_opt.includes('no-new-privileges:true'));assert.ok(prod.services[key].pids_limit<=128);}
 // Existing operators may retain a fixed LAN port in their own Compose.
 assert.equal(base.name,'centralino');const port=String(base.services.web.environment.PORT);assert.ok(port==='${CENTRALINO_PORT:-8080}'||Number.isInteger(Number(port))&&Number(port)>0&&Number(port)<65536);
 assert.equal(prod.services.web.environment.BIND_ADDRESS,'127.0.0.1');assert.equal(prod.services.web.environment.CENTRALINO_INTERNET,'1');
 assert.equal(prod.services.https.network_mode,'host');assert.equal(prod.services.https.read_only,true);assert.ok(!prod.services.https.volumes.some(x=>/docker.sock|centralino-data/.test(x)));assert.equal(prod.services.https.image,'nginx:1.30.6-alpine');
});
test('TLS proxy discards spoofed forwarding chains, restricts TLS and limits public request volume',()=>{
 const conf=readFileSync('docker/https.conf.template','utf8'),global=readFileSync('docker/nginx.conf','utf8');
 assert.match(conf,/proxy_set_header X-Forwarded-For \$remote_addr;/);assert.ok(!conf.includes('$proxy_add_x_forwarded_for'));assert.match(conf,/ssl_protocols TLSv1.2 TLSv1.3;/);assert.match(conf,/ssl_session_tickets off/);assert.match(conf,/limit_conn per_client/);assert.match(global,/limit_req_zone/);assert.match(global,/client_max_body_size 128k/);
});
test('an existing applied v0.1 config becomes pending once, without changing SIP passwords',async t=>{
 const f=await fixture(t),s=f.app.store.get('state'),secret=s.extensions[0].secret;s.appliedRevision=s.revision;f.app.store.put('state',s);
 await f.restart();assert.equal(f.app.store.get('state').appliedRevision,0);assert.equal(f.app.store.get('state').extensions[0].secret,secret);
 const headers=await f.login();f.ami.connected=true;f.ami.emit('connected');await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await f.request('apply',{method:'POST',headers,value:{revision:1}})).status,200);assert.equal(f.app.store.get('appliedFingerprint'),configFingerprint(f.app.store.get('state')));
 await f.restart();assert.equal(f.app.store.get('state').appliedRevision,1);
});
test('a successful login upgrades legacy password hashing without changing the password',async t=>{
 const f=await fixture(t),salt='legacy-salt';f.app.store.users.setPasswordRecord(f.app.store.users.byUsername('admin').id,{salt,hash:scryptSync('a-long-test-password',salt,64).toString('hex')});
 await f.login();assert.equal(f.app.store.users.byUsername('admin').password.kdf,'scrypt-32768-8-3');await f.login();
});
test('MFA CLI reports status and refuses non-interactive enrollment',async t=>{
 const f=await fixture(t);
 const run=arg=>new Promise((resolve,reject)=>{const child=spawn(process.execPath,['server/mfa.mjs',arg],{env:{...process.env,CENTRALINO_DATA_DIR:f.directory},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);child.on('error',reject);child.on('exit',code=>resolve({code,output}));});
 assert.match((await run('status')).output,/non configurata/);const denied=await run('enable');assert.equal(denied.code,1);assert.match(denied.output,/terminale interattivo/);assert.equal(f.app.store.get('mfa'),null);
});
test('simultaneous legacy logins remain valid during automatic password rehash',async t=>{
 const f=await fixture(t),salt='legacy-salt';f.app.store.users.setPasswordRecord(f.app.store.users.byUsername('admin').id,{salt,hash:scryptSync('a-long-test-password',salt,64).toString('hex')});
 const results=await Promise.all([f.login(),f.login()]);assert.equal(results.length,2);assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM sessions').get().n,2);
});
