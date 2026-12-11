import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, rawRequest } from './helpers.mjs';

test('API requires authentication, exact origin and CSRF; logout revokes cookie',async t=>{
 const f=await fixture(t);assert.equal((await f.request('state')).status,401);
 const headers=await f.login();assert.equal((await f.request('state',{headers})).status,200);
 assert.equal((await f.request('contacts',{method:'POST',headers:{Cookie:headers.Cookie},value:{name:'A',phone:'201',revision:1}})).status,403);
 assert.equal((await f.request('contacts',{method:'POST',headers:{...headers,Origin:'http://evil.test'},value:{name:'A',phone:'201',revision:1}})).status,403);
 const denied=await rawRequest(f.base+'/api/state',{headers:{...headers,Host:'evil.test'}});assert.equal(denied.status,403);
 assert.equal((await f.request('logout',{method:'POST',headers,value:{}})).status,200);assert.equal((await f.request('state',{headers})).status,401);
});
test('contact CRUD preserves revision checks and extension numbers remain unique',async t=>{
 const f=await fixture(t),headers=await f.login();let r=await f.request('contacts',{method:'POST',headers,value:{revision:1,name:'Contatto',phone:'0212345678',company:'Studio',email:''}});assert.equal(r.status,200);let s=await r.json();assert.equal(s.state.contacts.length,1);
 r=await f.request('contacts',{method:'POST',headers,value:{revision:1,name:'Stale',phone:'201'}});assert.equal(r.status,409);
 r=await f.request('extensions',{method:'POST',headers,value:{revision:s.state.revision,number:'201',name:'Duplicate',enabled:true}});assert.equal(r.status,409);
 r=await f.request('contacts/'+s.state.contacts[0].id,{method:'DELETE',headers,value:{revision:s.state.revision}});assert.equal(r.status,200);assert.equal((await r.json()).state.contacts.length,0);
});
test('API normal state and exports omit all telephone secrets',async t=>{
 const f=await fixture(t),headers=await f.login();const privateState=f.app.store.get('state');
 for(const path of ['state','backup']){const r=await f.request(path,{headers});const text=await r.text();for(const e of privateState.extensions)assert.ok(!text.includes(e.secret));assert.ok(!text.includes(privateState.routing.pin));assert.ok(!text.includes(f.app.store.get('ami').password));}
 const provisioning=await f.request('provision',{headers});assert.equal((await provisioning.json()).extensions[0].password,privateState.extensions[0].secret);
});
test('AMI disconnected rejects apply and call; registration snapshots enable originate',async t=>{
 const f=await fixture(t),headers=await f.login();let s=f.app.store.get('state');assert.equal((await f.request('apply',{method:'POST',headers,value:{revision:s.revision}})).status,503);
 f.ami.connected=true;f.ami.emit('connected');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.app.runtime.contacts['201'],'online');assert.equal(f.app.runtime.snapshotReady,true);
 assert.equal((await f.request('apply',{method:'POST',headers,value:{revision:s.revision}})).status,200);
 let r=await f.request('call',{method:'POST',headers,value:{source:'201',target:'202'}});assert.equal(r.status,202);assert.ok(f.ami.actions.some(a=>a.Action==='Originate'&&a.Channel==='PJSIP/201'&&a.Exten==='202'));
 r=await f.request('call',{method:'POST',headers,value:{source:'201',target:'899123456'}});assert.equal(r.status,409);
 f.ami.connected=false;f.ami.emit('disconnected');assert.equal(f.app.runtime.snapshotReady,false);assert.equal(Object.keys(f.app.runtime.contacts).length,0);
});
test('login is throttled after five failed attempts',async t=>{
 const f=await fixture(t);for(let i=0;i<5;i++)assert.equal((await f.request('login',{method:'POST',value:{username:'admin',password:'wrong'}})).status,401);
 assert.equal((await f.request('login',{method:'POST',value:{username:'admin',password:'a-long-test-password'}})).status,429);
});

test('simultaneous saves accept exactly one revision and reject the competing writer', async t => {
 const f=await fixture(t),headers=await f.login();
 const requests=await Promise.all(['A','B'].map(name=>f.request('contacts',{method:'POST',headers,value:{revision:1,name,phone:'201'}})));
 assert.deepEqual(requests.map(r=>r.status).sort(),[200,409]); assert.equal(f.app.store.get('state').contacts.length,1); assert.equal(f.app.store.get('state').revision,2);
});
test('backend preserves a saved trunk password, reference constraints and non-PBX revisions', async t => {
 const f=await fixture(t),headers=await f.login(); let s=f.app.store.get('state');
 const trunk={enabled:true,host:'sip.example.test',number:'0212345678',username:'testuser',password:'provider-test-secret',international:false};
 let r=await f.request('trunk',{method:'PUT',headers,value:{...trunk,revision:s.revision}}); assert.equal(r.status,200); s=(await r.json()).state;
 r=await f.request('trunk',{method:'PUT',headers,value:{...trunk,password:'',number:'0298765432',revision:s.revision}}); assert.equal(r.status,200); s=(await r.json()).state; assert.equal(f.app.store.get('state').trunk.password,trunk.password);
 r=await f.request('extensions/'+s.extensions[0].id,{method:'PUT',headers,value:{...s.extensions[0],enabled:false,revision:s.revision}}); assert.equal(r.status,409); assert.equal(f.app.store.get('state').revision,s.revision);
 const current=f.app.store.get('state'); current.appliedRevision=current.revision; f.app.store.put('state',current);
 r=await f.request('settings',{method:'PUT',headers,value:{company:'Solo dati ufficio',retentionDays:30,revision:s.revision}}); const changed=(await r.json()).state; assert.equal(changed.appliedRevision,changed.revision);
});
test('web call limits reject excessive originate and hangup accepts only a known active channel', async t => {
 const f=await fixture(t),headers=await f.login(); f.ami.connected=true; f.ami.emit('connected'); await new Promise(resolve=>setImmediate(resolve));
 assert.equal((await f.request('apply',{method:'POST',headers,value:{revision:1}})).status,200);
 for(let i=0;i<6;i++) assert.equal((await f.request('call',{method:'POST',headers,value:{source:'201',target:'202'}})).status,202);
 assert.equal((await f.request('call',{method:'POST',headers,value:{source:'201',target:'202'}})).status,429);
 assert.equal((await f.request('hangup',{method:'POST',headers,value:{channel:'PJSIP/unknown'}})).status,409);
 f.ami.emit('event',{event:'Newchannel',channel:'PJSIP/201-001',calleridnum:'201',exten:'202'});
 assert.equal((await f.request('hangup',{method:'POST',headers,value:{channel:'PJSIP/201-001'}})).status,200); assert.equal(f.ami.actions.at(-1).Action,'Hangup');
});
test('password reset revokes sessions and cannot race a login already hashing the old password', async t => {
 const {passwordHash}=await import('../server/auth.mjs'); const f=await fixture(t); let passwordRead=false; const original=f.app.store.users.byUsername;
 f.app.store.users.byUsername=name=>{const value=original(name); if(name==='admin')passwordRead=true; return value;};
 const pending=f.request('login',{method:'POST',value:{username:'admin',password:'a-long-test-password'}});
 const deadline=Date.now()+3000; while(!passwordRead){if(Date.now()>deadline)throw new Error('Login did not start');await new Promise(resolve=>setImmediate(resolve));}
 f.app.store.users.setPassword(f.app.store.users.byUsername('admin').id,passwordHash('a-new-long-password'),false);
 assert.equal((await pending).status,401); assert.equal(f.app.store.db.prepare('SELECT count(*) n FROM sessions').get().n,0);
 assert.equal((await f.request('login',{method:'POST',value:{username:'admin',password:'a-new-long-password'}})).status,200);
});
test('graceful shutdown lets an accepted login finish before closing the database', async t => {
 const f=await fixture(t); let passwordRead=false; const original=f.app.store.users.byUsername; f.app.store.users.byUsername=name=>{const value=original(name); if(name==='admin')passwordRead=true; return value;};
 const pending=f.request('login',{method:'POST',value:{username:'admin',password:'a-long-test-password'}});
 const deadline=Date.now()+3000; while(!passwordRead){if(Date.now()>deadline)throw new Error('Login did not start');await new Promise(resolve=>setImmediate(resolve));}
 const closing=f.app.close(); assert.equal((await pending).status,200); await closing;
});
