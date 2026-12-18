import { openSync, statSync, fstatSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const parserVersion=2;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const rome=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const parts=date=>Object.fromEntries(rome.formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));

// The PBX uses Europe/Rome. Never interpret a legacy formatted timestamp in
// the web process's possibly different timezone.
export function cdrDate(value) {
 if(typeof value!=='string')return null;
 if(/^\d+(?:\.\d+)?$/.test(value)){const date=new Date(Number(value)*1000);return Number.isFinite(date.getTime())?date:null;}
 const match=/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(value);
 if(!match)return null;
 const [,y,m,d,h,min,s]=match.map(Number),wall=Date.UTC(y,m-1,d,h,min,s);let epoch=wall;
 for(let i=0;i<3;i++){const p=parts(epoch);epoch=wall-(Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-epoch);}
 const p=parts(epoch);
 return p.year===y&&p.month===m&&p.day===d&&p.hour===h&&p.minute===min&&p.second===s?new Date(epoch):null;
}

// CSV_QUOTE doubles embedded quotes; fields can contain commas and newlines.
export function parseCsv(line) {
 const fields=[];let value='',quoted=false;
 for(let i=0;i<line.length;i++){
  const c=line[i];
  if(c==='"'){if(quoted&&line[i+1]==='"'){value+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){fields.push(value);value='';}else value+=c;
 }
 if(quoted)return null;fields.push(value.replace(/\r$/,''));return fields;
}
function records(bytes) {
 const rows=[];let quoted=false,start=0;
 for(let i=0;i<bytes.length;i++){
  if(bytes[i]===34){if(quoted&&bytes[i+1]===34)i++;else quoted=!quoted;}
  else if(bytes[i]===10&&!quoted){rows.push(bytes.subarray(start,i).toString('utf8').replace(/\r$/,''));start=i+1;}
 }
 return {rows,consumed:start};
}
function callRecord({uid,sequence,source,destination,start,billsec,disposition,context,channel},state) {
 const date=cdrDate(start);
 if(typeof uid!=='string'||!uid||uid.length>256||!/^\d+$/.test(sequence||'')||!date||!/^\d+(?:\.\d+)?$/.test(billsec||''))return null;
 if([source,destination,disposition,context,channel].some(v=>typeof v!=='string'))return null;
 const duration=Number(billsec);if(!Number.isFinite(duration))return null;
 const numbers=state.extensions.map(e=>e.number);
 const direction=context==='incoming'||context==='from-provider'||channel.startsWith('PJSIP/provider-')?'inbound':numbers.includes(source)&&numbers.includes(destination)?'internal':'outbound';
 const outcome=({'0':'NO ANSWER','1':'NO ANSWER','2':'FAILED','4':'BUSY','8':'ANSWERED','16':'CONGESTION'})[disposition]||disposition.toUpperCase();
 return {id:`${uid}:${sequence}`,source,destination,started:date.toISOString(),duration:Math.floor(duration),disposition:outcome,direction};
}
export function callFromCdrEvent(frame,state) {
 return callRecord({uid:frame.uniqueid,sequence:frame.sequence,source:frame.source,destination:frame.destination,start:frame.startepoch||frame.starttime,billsec:frame.billableseconds,disposition:frame.disposition,context:frame.destinationcontext,channel:frame.channel},state);
}
function callFromRow(row,state) {
 if(!row)return null;
 if(row.length===9){const [uid,sequence,source,destination,start,billsec,disposition,context,channel]=row;return callRecord({uid,sequence,source,destination,start,billsec,disposition,context,channel},state);}
 // Official cdr_custom sample: nineteen columns, including sequence. The
 // eighteen-column cdr_csv schema lacks sequence and is not guessed.
 if(row.length===19)return callRecord({uid:row[16],sequence:row[18],source:row[1],destination:row[2],start:row[8],billsec:row[12],disposition:row[13],context:row[3],channel:row[4]},state);
 return null;
}
function prefix(fd,length){const bytes=Buffer.alloc(length);readSync(fd,bytes,0,length,0);return hash(bytes);}

// Journals already read to the end, per store: while size, identity and times do not move there is nothing to do.
const settled=new WeakMap();
const signature=stat=>`${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
function ingestFile(store,folder) {
 const relative=`${folder}/Master.csv`,path=join(store.dir,'asterisk','log',relative);
 if(!settled.has(store))settled.set(store,new Map());
 const done=settled.get(store),known=done.get(relative);
 if(known){const now=statSync(path,{bigint:true,throwIfNoEntry:false});if(now&&signature(now)===known.signature)return {...known.result,imported:0};done.delete(relative);}
 let fd;
 try{fd=openSync(path,'r');}catch(e){if(e.code==='ENOENT')return {available:false,imported:0,invalidRows:0,pendingBytes:0};throw e;}
 try{
  const before=signature(fstatSync(fd,{bigint:true}));
  const settle=(result,end)=>{if(end===stat.size)done.set(relative,{signature:before,result});return result;};
  const stat=fstatSync(fd),previous=store.get('cdrImportStatus:'+relative)||{invalidRows:0,lastRecordAt:null,lastImportedAt:null,lastError:null};
  let cursor=store.get('cdrCursors')?.[relative]||store.get('cdrCursor')||{};
  if(cursor.version!==parserVersion||cursor.path!==relative||cursor.inode!==stat.ino||cursor.device!==stat.dev||!Number.isSafeInteger(cursor.offset)||cursor.offset<0||cursor.offset>stat.size||!cursor.prefixLength||prefix(fd,cursor.prefixLength)!==cursor.prefix)cursor={offset:0};
  const start=cursor.offset,buffer=Buffer.alloc(Math.min(1024*1024,stat.size-start));
  if(!buffer.length)return settle({...previous,available:true,source:relative,imported:0,pendingBytes:0},start);
  const bytes=readSync(fd,buffer,0,buffer.length,start),batch=records(buffer.subarray(0,bytes));
  if(!batch.consumed)return settle({...previous,available:true,source:relative,imported:0,pendingBytes:stat.size-start},start+bytes);
  const state=store.peek('state'),cutoff=Date.now()-state.settings.retentionDays*86400000;let imported=0,invalid=0,valid=0,lastRecordAt=previous.lastRecordAt;
  store.db.exec('BEGIN IMMEDIATE');
  try{
   for(const line of batch.rows){
    if(!line)continue;
    const call=callFromRow(parseCsv(line),state);
    if(!call){invalid++;continue;}
    valid++;if(new Date(call.started).getTime()<cutoff)continue;
    imported+=Number(store.addCall(call).changes);
    if(!lastRecordAt||call.started>lastRecordAt)lastRecordAt=call.started;
   }
   const offset=start+batch.consumed,prefixLength=Math.min(128,offset);
   const checkpoint={version:parserVersion,path:relative,inode:stat.ino,device:stat.dev,offset,prefixLength,prefix:prefix(fd,prefixLength)};
   store.put('cdrCursor',checkpoint);store.put('cdrCursors',{...store.get('cdrCursors'),[relative]:checkpoint});
   const status={invalidRows:previous.invalidRows+invalid,lastRecordAt,lastImportedAt:imported?new Date().toISOString():previous.lastImportedAt,lastError:invalid?'Asterisk ha prodotto record non leggibili. Verifica la configurazione del registro.':valid?null:previous.lastError};
   store.put('cdrImportStatus:'+relative,status);store.db.exec('COMMIT');
   return settle({...status,available:true,source:relative,imported,pendingBytes:stat.size-offset},start+bytes);
  }catch(e){store.db.exec('ROLLBACK');throw e;}
 }finally{closeSync(fd);}
}

export function ingestCdr(store) {
 const files=['cdr-custom','cdr_custom'].map(folder=>ingestFile(store,folder)).filter(result=>result.available);
 if(!files.length)return {available:false,imported:0,invalidRows:0,pendingBytes:0};
 const latest=key=>files.map(result=>result[key]).filter(Boolean).sort().at(-1)||null;
 return {available:true,source:files.map(result=>result.source).join(', '),imported:files.reduce((sum,result)=>sum+result.imported,0),invalidRows:files.reduce((sum,result)=>sum+result.invalidRows,0),pendingBytes:files.reduce((sum,result)=>sum+result.pendingBytes,0),lastError:files.find(result=>result.lastError)?.lastError||null,lastRecordAt:latest('lastRecordAt'),lastImportedAt:latest('lastImportedAt')};
}
