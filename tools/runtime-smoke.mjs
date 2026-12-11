// Used only by verify-docker.sh in its disposable volume/network namespace.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import dgram from 'node:dgram';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { passwordHash } from '../server/auth.mjs';
import { bootstrapAsterisk } from '../server/config.mjs';
import { AmiClient } from '../server/ami.mjs';

const directory=process.env.CENTRALINO_DATA_DIR||'/var/lib/centralino';
const credentialsFile=join(directory,'runtime-verification.json');
const base='http://127.0.0.1:8080';
const headersOf=message=>Object.fromEntries(message.split('\r\n').slice(1).filter(line=>line.includes(':')).map(line=>{const at=line.indexOf(':');return[line.slice(0,at).toLowerCase(),line.slice(at+1).trim()];}));

export function digestAuthorization(challenge,{username,password,method='REGISTER',uri='sip:127.0.0.1',cnonce=randomBytes(12).toString('hex')}) {
 const fields=Object.fromEntries([...challenge.matchAll(/([a-zA-Z]+)=(?:"([^"]*)"|([^,\s]+))/g)].map(m=>[m[1].toLowerCase(),m[2]??m[3]]));
 const algorithm=fields.algorithm||'MD5';
 if(!['MD5','SHA-256'].includes(algorithm.toUpperCase())||!fields.realm||!fields.nonce)throw new Error('Challenge SIP non supportata.');
 const hash=value=>createHash(algorithm.toLowerCase().replace('-','')).update(value).digest('hex');
 const qop=fields.qop?.split(',').map(x=>x.trim()).includes('auth')?'auth':null;
 if(fields.qop&&!qop)throw new Error('qop SIP non supportato.');
 const ha1=hash(`${username}:${fields.realm}:${password}`),ha2=hash(`${method}:${uri}`),nc='00000001';
 const response=hash(qop?`${ha1}:${fields.nonce}:${nc}:${cnonce}:${qop}:${ha2}`:`${ha1}:${fields.nonce}:${ha2}`);
 return `Digest username="${username}", realm="${fields.realm}", nonce="${fields.nonce}", uri="${uri}", response="${response}", algorithm=${algorithm}${fields.opaque?`, opaque="${fields.opaque}"`:''}${qop?`, qop=auth, nc=${nc}, cnonce="${cnonce}"`:''}`;
}

async function sipClient(extension) {
 const socket=dgram.createSocket('udp4');socket.bind(0,'127.0.0.1');await once(socket,'listening');
 const port=socket.address().port,callId=randomBytes(12).toString('hex'),tag=randomBytes(8).toString('hex');
 let sequence=0,pending;
 socket.on('message',(bytes,peer)=>{
  if(peer.address!=='127.0.0.1'||peer.port!==5060)return;
  const message=bytes.toString(),headers=headersOf(message);
  if(message.startsWith('SIP/2.0 ')){if(pending&&headers['call-id']===callId&&headers.cseq===`${sequence} REGISTER`){const resolve=pending;pending=null;resolve({status:Number(message.slice(8,11)),headers});}return;}
  // Answer qualification. No calls or outbound provider traffic are created.
  const status=message.startsWith('OPTIONS ')?'200 OK':'486 Busy Here';
  const to=headers.to.includes(';tag=')?headers.to:headers.to+`;tag=verify-${extension.number}`;
  socket.send(`SIP/2.0 ${status}\r\nVia: ${headers.via}\r\nFrom: ${headers.from}\r\nTo: ${to}\r\nCall-ID: ${headers['call-id']}\r\nCSeq: ${headers.cseq}\r\nContact: <sip:${extension.number}@127.0.0.1:${port}>\r\nContent-Length: 0\r\n\r\n`,peer.port,peer.address);
 });
 const send=authorization=>new Promise((resolve,reject)=>{
  sequence++;
  const timeout=setTimeout(()=>{pending=null;reject(new Error(`Timeout SIP interno ${extension.number}`));},6000);
  pending=result=>{clearTimeout(timeout);resolve(result);};
  const message=`REGISTER sip:127.0.0.1 SIP/2.0\r\nVia: SIP/2.0/UDP 127.0.0.1:${port};branch=z9hG4bK${randomBytes(10).toString('hex')};rport\r\nMax-Forwards: 70\r\nFrom: <sip:${extension.number}@127.0.0.1>;tag=${tag}\r\nTo: <sip:${extension.number}@127.0.0.1>\r\nCall-ID: ${callId}\r\nCSeq: ${sequence} REGISTER\r\nContact: <sip:${extension.number}@127.0.0.1:${port}>;expires=120\r\nExpires: 120\r\n${authorization?`Authorization: ${authorization}\r\n`:''}Content-Length: 0\r\n\r\n`;
  socket.send(message,5060,'127.0.0.1',error=>{if(error){clearTimeout(timeout);pending=null;reject(error);}});
 });
 return {
  async register(password=extension.secret){const challenge=await send();assert.equal(challenge.status,401,'Asterisk deve richiedere autenticazione SIP');return send(digestAuthorization(challenge.headers['www-authenticate'],{username:extension.number,password}));},
  close:()=>socket.close()
 };
}

async function seed() {
 const store=openStore(directory);
 try{
  if(store.users.count())throw new Error('Volume non vuoto: rifiutata la sovrascrittura.');
  const password=randomBytes(24).toString('hex');store.users.insert({id:crypto.randomUUID(),username:'admin',displayName:'Amministratore',role:'admin',password:passwordHash(password),mfa:null,enabled:true,mustChange:false,created:new Date().toISOString()});bootstrapAsterisk(store);
  // Only this disposable volume gets the answered Local call context. It has
  // no SIP/provider destination and is never installed in the real PBX.
  appendFileSync(join(directory,'asterisk/extensions.conf'),'\n[verification-cdr]\nexten => 202,1,Answer()\n same => n,Wait(1)\n same => n,Hangup()\n');
  writeFileSync(credentialsFile,JSON.stringify({password,ami:store.get('ami'),extensions:store.get('state').extensions}),{mode:0o600});
  console.log('Volume di verifica inizializzato.');
 }finally{store.db.close();}
}
async function probe() {
 const credentials=JSON.parse(readFileSync(credentialsFile,'utf8'));let auth={};
 const request=async(path,method='GET',value)=>{
  const response=await fetch(base+'/api/'+path,{method,headers:{...auth,...(value?{Origin:base,'Content-Type':'application/json'}:{})},...(value?{body:JSON.stringify(value)}:{}),signal:AbortSignal.timeout(path==='apply'?20000:5000)});
  return {status:response.status,headers:response.headers,body:await response.json()};
 };
 const deadline=Date.now()+60000;let ready=false;
 while(Date.now()<deadline){try{ready=(await request('mode')).status===200;if(ready)break;}catch{}await pause(250);}
 assert.ok(ready,'Web non disponibile entro 60 secondi');
 const login=await request('login','POST',{username:'admin',password:credentials.password});assert.equal(login.status,200);
 auth={Cookie:login.headers.get('set-cookie').split(';')[0],'X-CSRF-Token':login.body.csrf};
 let state=(await request('state')).body.state;
 const connectedDeadline=Date.now()+30000;
 while(!(await request('state')).body.runtime.connected&&Date.now()<connectedDeadline)await pause(250);
 assert.equal((await request('state')).body.runtime.connected,true,'Collegamento AMI reale');
 const clients=[];let control;
 try{
  for(const extension of credentials.extensions){const client=await sipClient(extension);clients.push(client);assert.notEqual((await client.register('intentionally-wrong-password')).status,200);assert.equal((await client.register()).status,200,`Registrazione SIP ${extension.number}`);}
  const saved=await request('settings','PUT',{...state.settings,company:'Verifica Docker isolata',revision:state.revision});assert.equal(saved.status,200);state=saved.body.state;
  const conflict=await request('settings','PUT',{...state.settings,company:'Revisione obsoleta',revision:state.revision-1});assert.equal(conflict.status,409);
  const applied=await request('apply','POST',{revision:state.revision});assert.equal(applied.status,200,JSON.stringify(applied.body));assert.equal(applied.body.state.appliedRevision,state.revision);
  control=new AmiClient(credentials.ami);const connected=once(control,'connected',{signal:AbortSignal.timeout(10000)});control.start();await connected;
  await control.action({Action:'Originate',Channel:'Local/202@verification-cdr/n',Application:'Wait',Data:'1',CallerID:'201',Async:'true'});
  const cdrDeadline=Date.now()+15000;let records=[],csv='';
  while(Date.now()<cdrDeadline){records=(await request('state')).body.calls;try{csv=readFileSync(join(directory,'asterisk/log/cdr-custom/Master.csv'),'utf8');}catch(error){if(error.code!=='ENOENT')throw error;}if(csv.includes('ANSWERED')&&records.some(c=>c.source==='201'&&c.destination==='202'&&c.disposition==='ANSWERED'))break;await pause(250);}
  assert.ok(records.some(c=>c.source==='201'&&c.destination==='202'&&c.disposition==='ANSWERED'),'La chiamata Local conclusa deve comparire nel registro');
  assert.ok(csv.includes('ANSWERED'),'CDR persistente realmente scritto da Asterisk');
  const publicState=await request('state');assert.equal(publicState.body.state.settings.company,'Verifica Docker isolata');
  for(const extension of credentials.extensions)assert.ok(!JSON.stringify(publicState.body).includes(extension.secret));
  assert.equal((await request('logout','POST',{})).status,200);assert.equal((await request('state')).status,401);
  console.log('OK: PBX/web, AMI, SIP 201/202, salvataggio, reload, chiamata Local interna e CDR reale su disco/API, sessioni e segreti.');
 }finally{control?.stop();for(const client of clients)client.close();}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{if(process.argv[2]==='seed')await seed();else if(process.argv[2]==='probe')await probe();else throw new Error('Uso: runtime-smoke.mjs seed|probe (solo ambiente isolato di verifica)');}
 catch(error){console.error(error.message);process.exitCode=1;}
}
