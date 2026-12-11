import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { trustedProxyIps, trustedProxyPeer, deploymentGuard, clientAddress } from '../server/security.mjs';
import { base32, totp } from '../server/auth.mjs';
import { fixture, rawRequest } from './helpers.mjs';

const origin='https://centralino.example.test',host='centralino.example.test';
const secret=base32(Buffer.alloc(20,13));
const options=()=>({origin,internet:true,bind:'0.0.0.0',proxyIps:'127.0.0.2',mfa:{secret,lastCounter:-1,recovery:[]}});
const otp=()=>totp(secret,Math.floor(Date.now()/30000));
function direct(f,path,{method='GET',value,headers={},peer='127.0.0.2'}={}) {
 return rawRequest(f.base+path,{method,localAddress:peer,headers:{Host:host,...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),...headers},...(value!==undefined?{body:JSON.stringify(value)}:{})});
}

test('external proxy list accepts exact private IPv4 addresses and rejects unsafe or ambiguous entries',()=>{
 assert.deepEqual(trustedProxyIps('192.168.1.250, 10.66.0.2,192.168.1.250'),['192.168.1.250','10.66.0.2']);assert.deepEqual(trustedProxyIps(''),[]);
 for(const value of ['0.0.0.0','192.168.1.0/24','192.168.1.250/32','proxy.local','8.8.8.8','192.168.1.250,','192.168.1.250\npermit=all','192.168.1.999','::1',null,Array(17).fill('10.0.0.1').join(',')])assert.throws(()=>trustedProxyIps(value));
});
test('external proxy startup permits wildcard IPv4 only with explicit trusted peers, HTTPS and MFA',()=>{
 const cfg={internet:true,origin:new URL(origin),bind:'0.0.0.0',mfa:{},proxyIps:['192.168.1.250']};assert.doesNotThrow(()=>deploymentGuard(cfg));
 for(const override of [{proxyIps:[]},{mfa:null},{origin:new URL('http://centralino.example.test')},{bind:'::'},{bind:'192.168.2.3'},{internet:false}])assert.throws(()=>deploymentGuard({...cfg,...override}));
});
test('proxy identity comes from the socket peer, including IPv4-mapped sockets',()=>{
 const req={socket:{remoteAddress:'::ffff:192.168.1.250'},headers:{'x-forwarded-for':'198.51.100.1, 203.0.113.8'}};
 assert.ok(trustedProxyPeer(req,['192.168.1.250']));assert.equal(clientAddress(req,true,['192.168.1.250']),'203.0.113.8');
 req.socket.remoteAddress='192.168.1.251';assert.equal(trustedProxyPeer(req,['192.168.1.250']),false);assert.equal(clientAddress(req,true,['192.168.1.250']),'192.168.1.251');
});
test('untrusted direct clients cannot reach HTML, API or login even with a forged proxy header',async t=>{
 const f=await fixture(t,options());
 for(const path of ['/','/app.js','/api/mode','/api/state'])assert.equal((await direct(f,path,{peer:'127.0.0.3',headers:{'X-Forwarded-For':'192.168.1.250'}})).status,403);
 assert.equal((await direct(f,'/api/login',{method:'POST',peer:'127.0.0.3',headers:{'X-Forwarded-For':'192.168.1.250'},value:{username:'admin',password:'a-long-test-password',otp:otp()}})).status,403);
 assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM sessions').get().n,0);
});
test('allowed external peer reaches the UI but Host and MFA checks remain required',async t=>{
 const f=await fixture(t,options());assert.equal((await direct(f,'/')).status,200);assert.equal((await direct(f,'/api/mode')).status,200);
 assert.equal((await direct(f,'/api/mode',{headers:{Host:'evil.example.test'}})).status,403);
 assert.equal((await direct(f,'/api/login',{method:'POST',headers:{'X-Forwarded-For':'203.0.113.9'},value:{username:'admin',password:'a-long-test-password'}})).status,401);
 assert.equal((await direct(f,'/api/login',{method:'POST',value:{username:'admin',password:'a-long-test-password',otp:otp()}})).status,400);
});
test('trusted NPM forwarding chain authenticates with 2FA, issues a Secure cookie and preserves CSRF on saves',async t=>{
 const f=await fixture(t,options()),forwarded={'X-Forwarded-For':'198.51.100.55, 203.0.113.9'};
 const login=await direct(f,'/api/login',{method:'POST',headers:forwarded,value:{username:'admin',password:'a-long-test-password',otp:otp()}});assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/^__Host-centralino_session=.*; Secure$/);
 const headers={...forwarded,Cookie:login.headers.get('set-cookie').split(';')[0],'X-CSRF-Token':(await login.json()).csrf};
 assert.equal((await direct(f,'/api/state',{headers})).status,200);
 assert.equal((await direct(f,'/api/contacts',{method:'POST',headers:{Cookie:headers.Cookie},value:{revision:1,name:'No CSRF',phone:'201'}})).status,403);
 const saved=await direct(f,'/api/contacts',{method:'POST',headers,value:{revision:1,name:'Contatto via NPM',phone:'201'}});assert.equal(saved.status,200);assert.equal(f.app.store.get('state').contacts[0].name,'Contatto via NPM');
 assert.equal((await direct(f,'/api/state',{peer:'127.0.0.3',headers})).status,403);
 assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM attempts WHERE key=?').get('login:203.0.113.9').n,1);
 assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM attempts WHERE key=?').get('login:198.51.100.55').n,0);
});
test('forged XFF prefixes cannot bypass the per-client failed-login limit behind NPM',async t=>{
 const f=await fixture(t,options());
 for(let i=0;i<5;i++)assert.equal((await direct(f,'/api/login',{method:'POST',headers:{'X-Forwarded-For':`198.51.100.${i+1}, 203.0.113.9`},value:{username:'admin',password:'wrong'}})).status,401);
 assert.equal((await direct(f,'/api/login',{method:'POST',headers:{'X-Forwarded-For':'198.51.100.99, 203.0.113.9'},value:{username:'admin',password:'a-long-test-password',otp:otp()}})).status,429);
 assert.equal((await direct(f,'/api/login',{method:'POST',headers:{'X-Forwarded-For':'203.0.113.10'},value:{username:'admin',password:'a-long-test-password',otp:otp()}})).status,200);
});
test('malformed or overlong forwarding chains fail instead of weakening the client-IP check',()=>{
 const req={socket:{remoteAddress:'192.168.1.250'},headers:{}};
 for(const value of ['','unknown','1.2.3.4, invalid','1.2.3.4,',Array(17).fill('1.2.3.4').join(','),'x'.repeat(1025)]){req.headers['x-forwarded-for']=value;assert.throws(()=>clientAddress(req,true,['192.168.1.250']));}
});
test('loopback health checks remain available with external-proxy restrictions enabled',async t=>{
 const f=await fixture(t,options());
 const child=spawn(process.execPath,['docker/web-health.mjs'],{env:{...process.env,CENTRALINO_ORIGIN:origin,PORT:String(f.app.server.address().port)},stdio:'ignore'});
 assert.equal((await once(child,'exit'))[0],0);
});
test('external proxy Compose profile passes the allowlist and does not start a second HTTPS proxy',()=>{
 const config=parse(readFileSync('compose.proxy.yaml','utf8'));
 assert.deepEqual(Object.keys(config.services),['web']);const env=config.services.web.environment;
 assert.equal(env.BIND_ADDRESS,'0.0.0.0');assert.equal(env.CENTRALINO_INTERNET,'1');assert.match(env.CENTRALINO_TRUSTED_PROXY_IPS,/\$\{CENTRALINO_TRUSTED_PROXY_IPS:\?/);assert.equal(env.PORT,'${CENTRALINO_PORT:-8070}');
 assert.ok(!JSON.stringify(config).includes('CENTRALINO_TLS_DIR'));
});
test('real HTTP proxy hop appends the socket client and forwards login without trusting a spoofed prefix',async t=>{
 const f=await fixture(t,options());
 const proxy=http.createServer((req,res)=>{
  const forwarded=req.headers['x-forwarded-for'];
  const upstream=http.request(f.base+req.url,{method:req.method,localAddress:'127.0.0.2',headers:{...req.headers,'x-forwarded-for':forwarded?`${forwarded}, ${req.socket.remoteAddress}`:req.socket.remoteAddress}},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});
  upstream.on('error',()=>{res.writeHead(502);res.end();});req.pipe(upstream);
 });
 proxy.listen(0,'127.0.0.1');await once(proxy,'listening');t.after(()=>new Promise(resolve=>proxy.close(resolve)));
 const response=await rawRequest(`http://127.0.0.1:${proxy.address().port}/api/login`,{method:'POST',localAddress:'127.0.0.4',headers:{Host:host,Origin:origin,'Content-Type':'application/json','X-Forwarded-For':'203.0.113.99'},body:JSON.stringify({username:'admin',password:'a-long-test-password',otp:otp()})});
 assert.equal(response.status,200);assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM attempts WHERE key=?').get('login:127.0.0.4').n,1);assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM attempts WHERE key=?').get('login:203.0.113.99').n,0);
});

test('two trusted proxies identify the visitor and never trust a visitor-controlled prefix',()=>{
 const req={socket:{remoteAddress:'::ffff:192.168.2.250'},headers:{'x-forwarded-for':'198.51.100.99, 203.0.113.8, 192.168.1.250'}};
 assert.equal(clientAddress(req,true,['192.168.1.250','192.168.2.250']),'203.0.113.8');
 assert.equal(clientAddress(req,true,['192.168.2.250']),'192.168.1.250');
 req.headers['x-forwarded-for']='203.0.113.8, ::ffff:192.168.1.250';
 assert.equal(clientAddress(req,true,['192.168.1.250','192.168.2.250']),'203.0.113.8');
 req.headers['x-forwarded-for']='192.168.1.250, 192.168.2.250';
 assert.throws(()=>clientAddress(req,true,['192.168.1.250','192.168.2.250']));
});

test('two real proxy hops preserve HTML, login, cookies, all configuration saves and per-visitor limits',async t=>{
 const f=await fixture(t,{...options(),proxyIps:'127.0.0.2,127.0.0.3'});
 async function proxy(target,source,edge){
  const server=http.createServer((req,res)=>{
   const client=req.socket.remoteAddress,xff=edge?client:(req.headers['x-forwarded-for']+', '+client);
   const upstream=http.request(target+req.url,{method:req.method,localAddress:source,headers:{...req.headers,'x-forwarded-for':xff,'x-forwarded-proto':'https'}},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});
   upstream.on('error',()=>{res.writeHead(502);res.end();});req.pipe(upstream);
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
 }
 const inner=await proxy(f.base,'127.0.0.3',false),outer=await proxy(inner,'127.0.0.2',true);
 const request=(path,{method='GET',value,headers={},peer='127.0.0.4'}={})=>rawRequest(outer+path,{method,localAddress:peer,headers:{Host:host,...(method!=='GET'?{Origin:origin,'Content-Type':'application/json'}:{}),'X-Forwarded-For':'198.51.100.99',...headers},...(value!==undefined?{body:JSON.stringify(value)}:{})});
 for(const path of ['/','/app.js','/styles.css','/api/mode'])assert.equal((await request(path)).status,200,path);
 assert.equal((await request('/api/state')).status,401);
 const login=await request('/api/login',{method:'POST',value:{username:'admin',password:'a-long-test-password',otp:otp()}});
 assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/; Secure$/);
 const headers={Cookie:login.headers.get('set-cookie').split(';')[0],'X-CSRF-Token':(await login.json()).csrf};
 let state=(await (await request('/api/state',{headers})).json()).state;
 for(const [section,value] of [
  ['settings',{...state.settings,pbxHost:'192.168.2.3'}],
  ['routing',{...state.routing,timeout:40,schedule:true}],
  ['trunk',{...state.trunk,enabled:true,host:'sip.example.test',username:'test',number:'0212345678',password:'provider-test-secret'}],
  ['settings',{company:'Salvato attraverso due proxy',retentionDays:30}],
  ['contacts',{name:'Rubrica remota',phone:'201'}]
 ]){
  const response=await request('/api/'+section,{method:section==='contacts'?'POST':'PUT',headers,value:{...value,revision:state.revision}});
  assert.equal(response.status,200,section);state=(await response.json()).state;
 }
 const extension=state.extensions[0];const edited=await request('/api/extensions/'+extension.id,{method:'PUT',headers,value:{...extension,name:'Reception remota',revision:state.revision}});assert.equal(edited.status,200);
 assert.equal((await request('/api/settings',{method:'PUT',headers:{Cookie:headers.Cookie},value:{company:'No CSRF',retentionDays:30,revision:state.revision+1}})).status,403);
 assert.equal((await request('/api/state',{headers:{...headers,Host:'evil.test'}})).status,403);
 for(let i=0;i<5;i++)assert.equal((await request('/api/login',{peer:'127.0.0.5',method:'POST',value:{username:'admin',password:'wrong'}})).status,401);
 assert.equal((await request('/api/login',{peer:'127.0.0.5',method:'POST',value:{username:'admin',password:'wrong'}})).status,429);
 assert.equal((await request('/api/state',{headers})).status,200);
 assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM attempts WHERE key=?').get('login:127.0.0.2').n,0);
 assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM attempts WHERE key=?').get('login:198.51.100.99').n,0);
 await f.restart();assert.equal(f.app.store.get('state').settings.company,'Salvato attraverso due proxy');assert.equal(f.app.store.get('state').settings.pbxHost,'192.168.2.3');
});
