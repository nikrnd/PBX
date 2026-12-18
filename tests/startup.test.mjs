import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { openStore } from '../server/store.mjs';
import { passwordHash } from '../server/auth.mjs';
import { bootstrapAsterisk } from '../server/config.mjs';
import { rawRequest } from './helpers.mjs';

function data(t) {
 mkdirSync('.test-data',{recursive:true});const dir=mkdtempSync('.test-data/startup-'),st=openStore(dir);st.put('admin',passwordHash('a-disposable-test-password'));bootstrapAsterisk(st);st.db.close();t.after(()=>rmSync(dir,{recursive:true,force:true}));return dir;
}
function child(t,dir,env) {
 const p=spawn(process.execPath,['server/server.mjs'],{env:{...process.env,CENTRALINO_DATA_DIR:dir,CENTRALINO_INTERNET:'0',BIND_ADDRESS:'127.0.0.1',CENTRALINO_ORIGIN:'http://127.0.0.1:8080',...env},stdio:['ignore','pipe','pipe']});let text='';p.stdout.on('data',c=>text+=c);p.stderr.on('data',c=>text+=c);const done=once(p,'exit');t.after(()=>{if(p.exitCode===null)p.kill('SIGKILL');});return{p,done,get output(){return text;}};
}
test('real server entrypoint starts, answers health endpoint and exits cleanly on SIGTERM',{timeout:15000},async t=>{
 const dir=data(t),reservation=http.createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
 const c=child(t,dir,{PORT:String(port),CENTRALINO_ORIGIN:`http://127.0.0.1:${port}`});const deadline=Date.now()+6000;
 while(!c.output.includes('Centralino 0.6.6')){if(c.p.exitCode!==null||Date.now()>deadline)throw new Error('Startup failed: '+c.output);await new Promise(resolve=>setTimeout(resolve,10));}
 const response=await rawRequest(`http://127.0.0.1:${port}/api/mode`);assert.equal(response.status,200);assert.equal((await response.json()).version,'0.6.6');c.p.kill('SIGTERM');assert.equal((await c.done)[0],0);
 const st=openStore(dir);try{assert.ok(st.users.byUsername('admin'));assert.equal(st.get('state').extensions.length,2);}finally{st.db.close();}
});
test('real server entrypoint rejects an invalid port and an Internet startup without MFA',{timeout:15000},async t=>{
 const dir=data(t);let c=child(t,dir,{PORT:'invalid'});assert.equal((await c.done)[0],1);assert.match(c.output,/PORT deve/);
 c=child(t,dir,{PORT:'8070',CENTRALINO_ORIGIN:'https://pbx.example.test',CENTRALINO_INTERNET:'1'});assert.equal((await c.done)[0],1);assert.match(c.output,/2FA/);
});
test('occupied-port startup reports the bind address and port and exits cleanly',{timeout:15000},async t=>{
 const dir=data(t),holder=http.createServer();holder.listen(0,'127.0.0.1');await once(holder,'listening');t.after(()=>holder.close());const port=holder.address().port;
 const c=child(t,dir,{PORT:String(port)});assert.equal((await c.done)[0],1);assert.ok(c.output.includes(`EADDRINUSE (127.0.0.1:${port})`),c.output);
});
