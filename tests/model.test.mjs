import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, validateExtension, validateSection, publicState, dialTarget } from '../server/model.mjs';
import { renderConfig } from '../server/config.mjs';

test('SIP secrets are random, distinct and absent from normal API state',()=>{
  const s=initialState(),safe=JSON.stringify(publicState(s));
  assert.notEqual(s.extensions[0].secret,s.extensions[1].secret);
  assert.equal(s.extensions[0].secret.length,48);
  for(const e of s.extensions)assert.ok(!safe.includes(e.secret));
  assert.ok(!safe.includes(s.routing.pin));
});
test('all extensions use the same model and internal numbers cannot be assigned twice',()=>{
  const s=initialState();
  const added=validateExtension({number:'203',name:'Test'},s);assert.equal(added.number,'203');assert.ok(!('kind' in added));assert.ok(!('port' in added));
  assert.throws(()=>validateExtension({number:'201',name:'Test',kind:'sip'},s),/esiste già/);
  const updated=validateExtension({...s.extensions[0],name:'Reception nuova'},s,s.extensions[0]);
  assert.equal(updated.secret,s.extensions[0].secret);
});
test('rejects dialplan/header injection and unsupported numbers',()=>{
  const s=initialState();
  for(const number of ['201\r\nAction: Command','900','112','${SHELL(id)}','203;evil'])assert.throws(()=>validateExtension({number,name:'Test',kind:'sip'},s));
  for(const host of ['sip.example.com\ncontext=from-internal','sip:example.com','host/path','host;include','$(id)'])assert.throws(()=>validateSection('settings',{...s.settings,pbxHost:host},s));
  assert.throws(()=>dialTarget('201\r\nAction: Originate',s));
});
test('routing validates enabled targets, hours, weekdays and timeout',()=>{
  const s=initialState();
  assert.throws(()=>validateSection('routing',{...s.routing,members:['999']},s));
  assert.throws(()=>validateSection('routing',{...s.routing,open:'18:00',close:'09:00'},s));
  assert.throws(()=>validateSection('routing',{...s.routing,days:[]},s));
  assert.throws(()=>validateSection('routing',{...s.routing,timeout:9},s));
  assert.equal(validateSection('routing',s.routing,s).pin,s.routing.pin);
});
test('outbound calls are blocked without a trunk and internationals require opt-in',()=>{
  const s=initialState();assert.equal(dialTarget('202',s),'202');
  assert.throws(()=>dialTarget('0212345678',s),/linea SIP/);
  s.trunk.enabled=true;
  assert.equal(dialTarget('+39 02 12345678',s),'0212345678');
  assert.equal(dialTarget('00393201234567',s),'3201234567');
  assert.equal(dialTarget('112',s),'112');
  for(const number of ['899123456','199123456','+442012345678','0012025550123','999'])assert.throws(()=>dialTarget(number,s));
  s.trunk.international=true;assert.equal(dialTarget('+442012345678',s),'00442012345678');
});
test('configuration isolates inbound calls and preserves transfers and schedule',()=>{
  const s=initialState();s.routing.schedule=true;s.extensions[0].name='Name",${SHELL(bad)};[evil]';
  const conf=renderConfig(s);assert.ok(!conf['pjsip.conf'].includes('SHELL('));
  assert.ok(conf['pjsip.conf'].includes('password='+s.extensions[0].secret));
  const inbound=conf['extensions.conf'].split('[from-provider]')[1];
  assert.ok(!inbound.includes('include => from-internal'));
  assert.match(inbound,/__TRANSFER_CONTEXT=internal-destinations/);
  assert.match(inbound,/mon&tue&wed&thu&fri,\*,\*,Europe\/Rome/);
  assert.match(inbound,/Dial\(PJSIP\/201&PJSIP\/202,25,t\)/);
  assert.ok(!conf['extensions.conf'].includes('@provider'));
});
test('trunk secrets cannot inject Asterisk configuration',()=>{
  const s=initialState();
  for(const password of ['abc\n[evil]','abc;context=x','password,app','${SHELL(evil)}'])assert.throws(()=>validateSection('trunk',{enabled:true,host:'sip.example.com',username:'user',password,number:'0212345678',international:false},s));
  const v=validateSection('trunk',{enabled:true,host:'sip.example.com',username:'user',password:'safe-secret-1234567',number:'0212345678',international:false},s);s.trunk=v;
  assert.match(renderConfig(s)['pjsip.conf'],/allow_transfer=no/);
  assert.ok(!JSON.stringify(publicState(s)).includes(v.password));
});
