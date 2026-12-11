import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { AmiClient, parseFrame } from '../server/ami.mjs';

test('AMI handles fragmented frames, action IDs and list completion',async t=>{
 const connections=new Set();const server=net.createServer(socket=>{connections.add(socket);socket.on('close',()=>connections.delete(socket));socket.write('Asterisk Call Mana');setImmediate(()=>socket.write('ger/11.0\r\n'));let buffer='';socket.on('data',chunk=>{buffer+=chunk;let i;while((i=buffer.indexOf('\r\n\r\n'))>=0){const f=parseFrame(buffer.slice(0,i));buffer=buffer.slice(i+4);const id=f.actionid;socket.write(`Response: Success\r\nActionID: ${id}\r\n\r\n`);if(f.action==='PJSIPShowContacts')socket.write(`Event: ContactList\r\nActionID: ${id}\r\nEndpoint: 201\r\nStatus: Reachable\r\n\r\nEvent: ContactListComplete\r\nActionID: ${id}\r\n\r\n`);}});});
 server.listen(0,'127.0.0.1');await once(server,'listening');const ami=new AmiClient({host:'127.0.0.1',port:server.address().port,username:'test',password:'test'});
 t.after(()=>{ami.stop();for(const socket of connections)socket.destroy();server.close();});ami.start();await once(ami,'connected');const list=await ami.list('PJSIPShowContacts','ContactList','ContactListComplete');assert.equal(list.length,1);assert.equal(list[0].endpoint,'201');await assert.rejects(ami.action({Action:'Originate',Channel:'PJSIP/201\r\nAction: Command'}),/injection/);
});
