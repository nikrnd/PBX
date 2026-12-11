import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync,readFileSync,appendFileSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { ingestCdr,cdrDate } from '../server/cdr.mjs';
import { repairReporting } from '../server/config.mjs';
import { fixture } from './helpers.mjs';
import net from 'node:net';
import { once } from 'node:events';
import { AmiClient,parseFrame } from '../server/ami.mjs';

const row=(id,epoch=Date.now()/1000)=>`"${id}","7","201","202","${epoch}","10","ANSWERED","internal-destinations","PJSIP/201-1"\n`;
function journal(f,contents,folder='cdr-custom'){const dir=join(f.directory,'asterisk/log',folder);mkdirSync(dir,{recursive:true});const path=join(dir,'Master.csv');writeFileSync(path,contents);return path;}

test('AMI completed-call event and disk journal persist one record, including after restart',async t=>{
 const f=await fixture(t),headers=await f.login(),epoch=Date.now()/1000;
 f.ami.emit('event',{event:'Cdr',uniqueid:'ami-call',sequence:'7',source:'201',destination:'202',startepoch:String(epoch),billableseconds:'10',disposition:'ANSWERED',destinationcontext:'internal-destinations',channel:'PJSIP/201-1'});
 let response=await f.request('state',{headers});let data=await response.json();assert.equal(data.calls.length,1);assert.equal(data.runtime.cdr.source,'ami');
 journal(f,row('ami-call',epoch));data=await(await f.request('state',{headers})).json();assert.equal(data.calls.length,1);assert.equal(data.runtime.cdr.journalAvailable,true);
 await f.restart();assert.equal(f.app.store.calls().length,1);
});
test('missing or malformed CDR data is visible instead of looking like an idle healthy register',async t=>{
 const f=await fixture(t),headers=await f.login();let data=await(await f.request('state',{headers})).json();assert.equal(data.runtime.cdr.status,'waiting');
 journal(f,'wrong,format\n');data=await(await f.request('state',{headers})).json();assert.equal(data.runtime.cdr.status,'error');assert.equal(data.runtime.cdr.invalidRows,1);assert.equal(data.calls.length,0);
});
test('journal recovers after copy-truncate and regrowth of the same inode',async t=>{
 const f=await fixture(t),path=journal(f,row('old'));assert.equal(ingestCdr(f.app.store).imported,1);
 writeFileSync(path,row('new-record-1')+row('new-record-2'));assert.equal(ingestCdr(f.app.store).imported,2);assert.equal(f.app.store.calls().length,3);
});
test('upgrade replays previously skipped records once without duplicating existing calls',async t=>{
 const f=await fixture(t),text=row('recover'),path=journal(f,text);
 const {statSync}=await import('node:fs');f.app.store.put('cdrCursor',{inode:statSync(path).ino,offset:Buffer.byteLength(text)});
 assert.equal(ingestCdr(f.app.store).imported,1);assert.equal(ingestCdr(f.app.store).imported,0);
});
test('legacy journal directory remains readable during an upgrade',async t=>{
 const f=await fixture(t);journal(f,row('legacy-path'),'cdr_custom');assert.equal(ingestCdr(f.app.store).imported,1);
});
test('canonical and legacy journals have independent cursors and share duplicate protection',async t=>{
 const f=await fixture(t),epoch=Date.now()/1000;journal(f,row('both',epoch));journal(f,row('both',epoch)+row('legacy-only',epoch),'cdr_custom');
 assert.equal(ingestCdr(f.app.store).imported,2);assert.equal(ingestCdr(f.app.store).imported,0);assert.equal(f.app.store.calls().length,2);
});

test('legacy timestamps use Rome standard/summer time independently of the Node timezone',()=>{
 assert.equal(cdrDate('2026-01-15 12:00:00').toISOString(),'2026-01-15T11:00:00.000Z');
 assert.equal(cdrDate('2026-07-15 12:00:00').toISOString(),'2026-07-15T10:00:00.000Z');
 for(const value of ['2026-02-30 12:00:00','2026-03-29 02:30:00','invalid','Infinity'])assert.equal(cdrDate(value),null,value);
});
test('quoted newlines, commas, unicode and partial writes are imported as one CDR',async t=>{
 const f=await fixture(t),values=['multiline','9','Ufficio, "Caffè"\nReparto','202',String(Date.now()/1000),'3','ANSWERED','internal-destinations','PJSIP/201-1'];
 const csv=values.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')+'\n',cut=Buffer.from(csv).indexOf(10)+1;
 const bytes=Buffer.from(csv),path=journal(f,bytes.subarray(0,cut));assert.equal(ingestCdr(f.app.store).imported,0);
 appendFileSync(path,bytes.subarray(cut));assert.equal(ingestCdr(f.app.store).imported,1);assert.equal(f.app.store.calls()[0].source,values[2]);assert.equal(ingestCdr(f.app.store).imported,0);
});
test('official nineteen-field custom CSV mapping is recovered with its own sequence',async t=>{
 const f=await fixture(t),values=['Caller','201','202','internal-destinations','PJSIP/201-1','PJSIP/202-1','Dial','PJSIP/202',String(Date.now()/1000),'','','5','4','ANSWERED','DOCUMENTATION','','official-schema','','3'];
 journal(f,values.map(v=>'"'+v+'"').join(',')+'\n');assert.equal(ingestCdr(f.app.store).imported,1);assert.equal(f.app.store.calls()[0].id,'official-schema:3');
});
test('reporting repair preserves configuration, credentials, current generation and call history',async t=>{
 const f=await fixture(t),before=f.app.store.get('state'),ami=f.app.store.get('ami'),config=readFileSync(join(f.directory,'asterisk/current/pjsip.conf'),'utf8');
 f.app.store.addCall({id:'kept',source:'201',destination:'202',started:new Date().toISOString(),duration:1,disposition:'ANSWERED',direction:'internal'});
 repairReporting(f.app.store);assert.deepEqual(f.app.store.get('state'),before);assert.deepEqual(f.app.store.get('ami'),ami);assert.equal(f.app.store.calls().length,1);
 assert.equal(readFileSync(join(f.directory,'asterisk/current/pjsip.conf'),'utf8'),config);
 const manager=readFileSync(join(f.directory,'asterisk/cdr_manager.conf'),'utf8');assert.match(manager,/sequence => Sequence/);assert.match(manager,/start,u => StartEpoch/);
});
test('a CDR read failure remains visible while previously collected calls stay available',async t=>{
 const f=await fixture(t),headers=await f.login(),path=journal(f,row('kept'));assert.equal((await(await f.request('state',{headers})).json()).calls.length,1);
 rmSync(path);mkdirSync(path);const data=await(await f.request('state',{headers})).json();assert.equal(data.calls.length,1);assert.equal(data.runtime.cdr.status,'error');assert.ok(!JSON.stringify(data.runtime.cdr).includes(f.directory));
});

test('fragmented AMI network events reach SQLite and HTTP, without creating calls from Hangup alone',async t=>{
 const sockets=new Set();let connection;
 const fake=net.createServer(socket=>{
  connection=socket;sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.write('Asterisk Call Manager/11.0\r\n');let buffer='';
  socket.on('data',chunk=>{buffer+=chunk;let at;while((at=buffer.indexOf('\r\n\r\n'))>=0){const frame=parseFrame(buffer.slice(0,at));buffer=buffer.slice(at+4);socket.write(`Response: Success\r\nActionID: ${frame.actionid}\r\n\r\n`);const end={PJSIPShowContacts:'ContactListComplete',CoreShowChannels:'CoreShowChannelsComplete',PJSIPShowRegistrationsOutbound:'OutboundRegistrationDetailComplete'}[frame.action];if(end)socket.write(`Event: ${end}\r\nActionID: ${frame.actionid}\r\n\r\n`);}});
 });
 fake.listen(0,'127.0.0.1');await once(fake,'listening');
 const ami=new AmiClient({host:'127.0.0.1',port:fake.address().port,username:'test',password:'test'}),ready=once(ami,'connected');
 t.after(()=>{ami.stop();for(const socket of sockets)socket.destroy();fake.close();});
 const f=await fixture(t,{ami}),headers=await f.login();await ready;
 connection.write('Event: Hangup\r\nChannel: PJSIP/201-test\r\n\r\n');assert.equal((await(await f.request('state',{headers})).json()).calls.length,0);
 const message=`Event: Cdr\r\nUniqueID: wire-call\r\nSequence: 4\r\nStartEpoch: ${Date.now()/1000}\r\nSource: 201\r\nDestination: 202\r\nBillableSeconds: 5\r\nDisposition: ANSWERED\r\nDestinationContext: internal-destinations\r\nChannel: PJSIP/201-test\r\n\r\n`;
 connection.write(message.slice(0,35));connection.write(message.slice(35));
 const deadline=Date.now()+3000;while(!f.app.store.calls().length){if(Date.now()>deadline)throw new Error('Network CDR not received');await new Promise(resolve=>setImmediate(resolve));}
 const data=await(await f.request('state',{headers})).json();assert.equal(data.calls.length,1);assert.equal(data.calls[0].id,'wire-call:4');assert.equal(data.calls[0].direction,'internal');assert.equal(data.runtime.cdr.status,'ready');
});
test('an import failure rolls back both rows and cursor so the next retry recovers the entire batch',async t=>{
 const f=await fixture(t);journal(f,row('batch-1')+row('batch-2'));const add=f.app.store.addCall;let writes=0;
 f.app.store.addCall=call=>{if(++writes===2)throw new Error('simulated disk failure');return add(call);};
 assert.throws(()=>ingestCdr(f.app.store),/disk failure/);assert.equal(f.app.store.calls().length,0);assert.equal(f.app.store.get('cdrCursor'),null);
 f.app.store.addCall=add;assert.equal(ingestCdr(f.app.store).imported,2);assert.equal(ingestCdr(f.app.store).imported,0);
});
