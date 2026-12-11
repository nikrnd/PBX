import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync, readlinkSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { ingestCdr, parseCsv } from '../server/cdr.mjs';
import { applyConfig, activateConfig, stageConfig } from '../server/config.mjs';
import { DatabaseSync } from 'node:sqlite';
import { initialState } from '../server/model.mjs';

const makeDir=()=>{mkdirSync('.test-data',{recursive:true});return mkdtempSync('.test-data/run-');};
test('state survives restart and stale writes are rejected atomically',()=>{
 const dir=makeDir();let store=openStore(dir);
 try{const original=store.get('state');store.mutate(original.revision,s=>s.settings.company='Studio persistente','Rename',false);assert.throws(()=>store.mutate(original.revision,s=>s.settings.company='Overwritten','Wrong'),/cambiata/);store.db.close();store=openStore(dir);assert.equal(store.get('state').settings.company,'Studio persistente');assert.equal(store.audit().length,1);}finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('CDR journal survives partial writes and restart without duplicates',()=>{
 const dir=makeDir();let store=openStore(dir);
 try{const log=join(dir,'asterisk/log/cdr-custom');mkdirSync(log,{recursive:true});const path=join(log,'Master.csv');const epoch=Math.floor(Date.now()/1000);const line=`"u1","0","02000123","201","${epoch}","65","ANSWERED","incoming","PJSIP/provider-0001"\n`;writeFileSync(path,line+'"u2","1"');assert.equal(ingestCdr(store).imported,1);assert.equal(store.calls()[0].direction,'inbound');store.db.close();store=openStore(dir);assert.equal(ingestCdr(store).imported,0);appendFileSync(path,`,"201","202","${epoch}","12","ANSWERED","internal-destinations","PJSIP/201-0002"\n`);assert.equal(ingestCdr(store).imported,1);assert.equal(store.calls().length,2);assert.equal(store.calls().find(c=>c.id==='u2:1').direction,'internal');assert.deepEqual(parseCsv('"a,b","c""d","e"'),['a,b','c"d','e']);}finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('retention removes old call and audit data',()=>{
 const dir=makeDir(),store=openStore(dir);try{store.addCall({id:'old',source:'201',destination:'202',started:'2000-01-01T00:00:00Z',duration:1,disposition:'ANSWERED',direction:'internal'});store.prune();assert.equal(store.calls().length,0);}finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('apply refuses live calls before writing files',async()=>{
 const dir=makeDir(),store=openStore(dir);try{await assert.rejects(applyConfig(store.get('state'),join(dir,'asterisk'),{connected:true,list:async()=>[{channel:'PJSIP/201'}]}),/chiamate in corso/);}finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('failed reload restores the prior atomic configuration pointer',async()=>{
 const dir=makeDir(),store=openStore(dir);try{const root=join(dir,'asterisk');const s=store.get('state');activateConfig(stageConfig(s,root));const before=readlinkSync(join(root,'current'));let n=0;const ami={connected:true,list:async()=>[],action:async()=>{if(++n===2)throw new Error('reload failed');}};s.revision++;await assert.rejects(applyConfig(s,root,ami),/ripristinata/);assert.equal(readlinkSync(join(root,'current')),before);}finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});

test('migration from v0.1 preserves state and telephone secrets while revoking old sessions',()=>{
 const dir=makeDir(),original=initialState(),db=new DatabaseSync(join(dir,'centralino.sqlite'));
 db.exec('CREATE TABLE kv(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE sessions(id TEXT PRIMARY KEY,csrf TEXT NOT NULL,expires INTEGER NOT NULL);');
 db.prepare('INSERT INTO kv VALUES(?,?)').run('state',JSON.stringify(original)); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run('legacy','old',Date.now()+100000); db.close();
 const st=openStore(dir); try{assert.deepEqual(st.get('state'),original);assert.equal(st.db.prepare('SELECT count(*) n FROM sessions').get().n,0);assert.ok(st.db.prepare('PRAGMA table_info(sessions)').all().some(c=>c.name==='last_seen'));}finally{st.db.close();rmSync(dir,{recursive:true,force:true});}
});
test('CDR handles rotation, duplicates, invalid durations and malformed rows',()=>{
 const dir=makeDir(),st=openStore(dir); try{
  const folder=join(dir,'asterisk/log/cdr-custom');mkdirSync(folder,{recursive:true});const path=join(folder,'Master.csv'),epoch=Math.floor(Date.now()/1000);
  const line=(id,duration)=>`"${id}","0","201","202","${epoch}","${duration}","ANSWERED","internal-destinations","PJSIP/201-1"\n`;
  writeFileSync(path,line('first',10)); assert.equal(ingestCdr(st).imported,1);rmSync(path);writeFileSync(path,line('first',10)+line('second',20)+'broken,row\n'+line('bad','Infinity'));
  assert.equal(ingestCdr(st).imported,1); assert.equal(st.calls().length,2); assert.equal(ingestCdr(st).imported,0);
 }finally{st.db.close();rmSync(dir,{recursive:true,force:true});}
});
