import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { fixture } from './helpers.mjs';

const html = readFileSync('dist/index.html', 'utf8');
const script = readFileSync('dist/app.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(fn) { const end = Date.now() + 6000; while (!fn()) { if (Date.now() > end) throw new Error('UI condition timed out'); await tick(); } }
async function ui(t, f, page = 'contacts', authenticated = true, preview = {}) {
  const auth = authenticated && !preview.demo ? await f.login() : {};
  const dom = new JSDOM(html, { url: `http://127.0.0.1:8080/#${page}`, runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => dom.window.close()); const w = dom.window;
  w.structuredClone = structuredClone; w.AbortSignal = AbortSignal; w.scrollTo = () => {};
  let mobile = !!preview.mobile;
  w.matchMedia = () => ({ matches: mobile, addEventListener() {}, removeEventListener() {} });
  w.testViewport = value => { mobile = value; w.dispatchEvent(new w.Event('resize')); };
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; this.dispatchEvent(new w.Event('close')); };
  const calls = [], intervals = [];
  const interval = w.setInterval.bind(w);
  w.setInterval = (fn, ms) => { intervals.push({fn, ms}); return interval(fn, ms); };
  if(preview.saved)w.localStorage.setItem('centralino.preview.v1',preview.saved);
  w.fetch = async (path, options = {}) => {
    calls.push({ path, options });
    if(preview.demo)return{status:404,ok:false,headers:{get:()=> 'application/json'}};
    const r = await f.request(path.slice('/api/'.length), { method: options.method, headers: { ...(auth.Cookie ? { Cookie: auth.Cookie } : {}), ...options.headers }, ...(options.body ? { value: JSON.parse(options.body) } : {}) });
    const cookie = r.headers.get('set-cookie'); if (cookie) auth.Cookie = cookie.split(';')[0]; return r;
  };
  w.eval(script + '\nwindow.testCsvCell = csvCell;'); await until(() => w.document.querySelector(authenticated ? '.sidebar' : '#login-form'));
  const submit = form => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  const set = (form, name, value) => { const input = form.querySelector(`[name="${name}"]`); assert.ok(input, name); if (input.type === 'checkbox') input.checked = value; else input.value = value; };
  const edit = (form, name, value) => { set(form, name, value); form.querySelector(`[name="${name}"]`).dispatchEvent(new w.Event('input', {bubbles:true})); };
  const poll = () => intervals.find(x => x.ms === 10000).fn();
  return { w, calls, submit, set, edit, poll, $: selector => w.document.querySelector(selector), eval: code => w.eval(code) };
}

test('automatic refresh preserves a changed form after focus has left the input', async t => {
  const f=await fixture(t), u=await ui(t,f,'settings');
  u.edit(u.$('#settings-form'),'pbxHost','192.168.1.172');
  u.$('[name="pbxHost"]').focus();u.$('[name="pbxHost"]').blur();
  await u.poll();
  assert.equal(u.$('#settings-form [name="pbxHost"]').value,'192.168.1.172');
  assert.ok(u.$('#settings-form').textContent.includes('Modifiche da salvare'));
});
test('saving preferences preserves the unsaved SIP line and its password on the same page', async t => {
  const f=await fixture(t),u=await ui(t,f,'settings');
  u.edit(u.$('#trunk-form'),'host','sip.example.test');u.edit(u.$('#trunk-form'),'password','provider-test-secret');
  const form=u.$('#settings-form');u.edit(form,'company','Ufficio nuovo');u.submit(form);
  await until(()=>u.$('#toast').textContent==='Modifiche salvate.');
  assert.equal(u.$('#trunk-form [name="host"]').value,'sip.example.test');
  assert.equal(u.$('#trunk-form [name="password"]').value,'provider-test-secret');
  const trunk=u.$('#trunk-form');u.submit(trunk);
  await until(()=>!trunk.isConnected);
  assert.equal(f.app.store.get('state').trunk.password,'provider-test-secret');
  assert.equal(u.$('#trunk-form [name="password"]').value,'');
});
test('a pending refresh cannot discard edits typed while its HTTP request is in flight',async t=>{
  const f=await fixture(t),u=await ui(t,f,'settings'),fetch=u.w.fetch;
  let release,started;const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);
  u.w.fetch=async(path,options)=>{const response=await fetch(path,options);if(path.split('?')[0]==='/api/state'){started();await gate;}return response;};
  const pending=u.poll();await ready;u.edit(u.$('#settings-form'),'company','Bozza durante aggiornamento');release();await pending;
  assert.equal(u.$('#settings-form [name="company"]').value,'Bozza durante aggiornamento');
});
test('failed saves show a persistent error beside Save and retain the entered values',async t=>{
  const f=await fixture(t),u=await ui(t,f,'settings'),form=u.$('#settings-form'),fetch=u.w.fetch;
  u.edit(form,'pbxHost','192.168.1.172');u.w.fetch=(path,options)=>options?.method==='PUT'?Promise.reject(new Error('offline')):fetch(path,options);
  u.submit(form);await until(()=>!form.querySelector('[type="submit"]').disabled);
  assert.match(form.querySelector('.form-message')?.textContent||'',/non risponde/);
  assert.equal(form.querySelector('[name="pbxHost"]').value,'192.168.1.172');
  u.w.fetch=fetch;u.submit(form);await until(()=>f.app.store.get('state').settings.pbxHost==='192.168.1.172');
});
test('conflicting preferences retain the draft until the saved values are explicitly reloaded',async t=>{
  const f=await fixture(t),u=await ui(t,f,'settings');
  u.edit(u.$('#settings-form'),'company','La mia bozza');
  f.app.store.mutate(1,s=>s.settings.company='Altra sessione','Concurrent update',false);
  // Even an explicit refresh must not turn an old draft into an authorized overwrite.
  u.$('[data-action="refresh"]')?.click();
  const form=u.$('#settings-form');u.submit(form);
  await until(()=>form.querySelector('[data-action="form-reload"]'));
  assert.equal(form.querySelector('[name="company"]').value,'La mia bozza');
  assert.equal(f.app.store.get('state').settings.company,'Altra sessione');
  form.querySelector('[data-action="form-reload"]').click();
  await until(()=>u.$('#settings-form [name="company"]').value==='Altra sessione');
  u.edit(u.$('#settings-form'),'company','Modifica riesaminata');u.submit(u.$('#settings-form'));
  await until(()=>f.app.store.get('state').settings.company==='Modifica riesaminata');
});
test('typing again while a save is pending retains the newer text as an unsaved draft',async t=>{
  const f=await fixture(t),u=await ui(t,f,'settings'),fetch=u.w.fetch;
  let release,started;const ready=new Promise(r=>started=r),gate=new Promise(r=>release=r);
  u.w.fetch=async(path,options)=>{const response=await fetch(path,options);if(path==='/api/settings'&&options?.method==='PUT'){started();await gate;}return response;};
  const form=u.$('#settings-form');u.edit(form,'company','Primo salvataggio');u.submit(form);await ready;
  u.edit(form,'company','Nuova bozza');release();await until(()=>!form.isConnected);
  assert.equal(f.app.store.get('state').settings.company,'Primo salvataggio');
  assert.equal(u.$('#settings-form [name="company"]').value,'Nuova bozza');
  u.w.fetch=fetch;u.submit(u.$('#settings-form'));await until(()=>f.app.store.get('state').settings.company==='Nuova bozza');
});

test('GUI creates and edits contacts through the API despite named-property clobbering; restart persists', async t => {
  const f = await fixture(t), u = await ui(t, f);
  u.$('[data-action="contact-new"]').click(); let form = u.$('#contact-form');
  u.set(form, 'name', 'Mario Rossi'); u.set(form, 'phone', '0212345678');
  Object.defineProperty(form, 'id', { value: form.querySelector('[name="entryId"]') });
  u.submit(form); await until(() => !u.$('#modal').open); assert.equal(f.app.store.get('state').contacts[0].name, 'Mario Rossi');
  u.$('[data-action="contact-edit"]').click(); form = u.$('#contact-form');
  u.set(form, 'name', 'Nome aggiornato'); u.submit(form); await until(() => !u.$('#modal').open);
  assert.ok(u.calls.some(x => x.options.method === 'PUT' && /\/contacts\//.test(x.path)));
  await f.restart(); assert.equal(f.app.store.get('state').contacts[0].name, 'Nome aggiornato');
});
test('GUI creates and edits ordinary extensions without device fields and preserves credentials', async t => {
  const f = await fixture(t), secret = f.app.store.get('state').extensions[0].secret, u = await ui(t, f, 'extensions');
  u.$('[data-action="extension-new"]').click(); let form = u.$('#extension-form'); u.set(form, 'number', '203'); u.set(form, 'name', 'Telefono SIP');
  Object.defineProperty(form, 'id', { value: form.querySelector('[name="entryId"]') });
  u.submit(form); await until(() => !u.$('#modal').open); assert.equal(f.app.store.get('state').extensions.length, 3);
  u.$('[data-action="extension-edit"]').click(); form = u.$('#extension-form'); u.set(form, 'name', 'Reception aggiornata'); u.submit(form); await until(() => !u.$('#modal').open);
  assert.equal(f.app.store.get('state').extensions[0].name, 'Reception aggiornata'); assert.equal(f.app.store.get('state').extensions[0].secret, secret);
});
for (const [page, formId, field, value, section] of [['settings','settings-form','pbxHost','192.168.1.172','settings'],['routing','routing-form','timeout','35','routing'],['settings','settings-form','company','Ufficio aggiornato','settings'],['settings','trunk-form','host','sip.example.test','trunk']]) {
  test(`GUI saves ${formId} through API with correct data types`, async t => {
    const f = await fixture(t), u = await ui(t, f, page), form = u.$('#' + formId); u.set(form, field, value); u.submit(form);
    await until(() => u.$('#toast').textContent === 'Modifiche salvate.');
    assert.equal(String(f.app.store.get('state')[section][field]), value);
    assert.equal(u.$('#toast').textContent, 'Modifiche salvate.');
  });
}
test('GUI shows conflicts, keeps entered text, restores Save and suppresses duplicate submissions', async t => {
  const f = await fixture(t), u = await ui(t, f); u.$('[data-action="contact-new"]').click(); const form = u.$('#contact-form'); u.set(form, 'name', 'Mantieni questo testo'); u.set(form, 'phone', '201');
  f.app.store.mutate(1, s => s.settings.company = 'Altra sessione', 'Concurrent update', false);
  u.submit(form); u.submit(form); await until(() => u.$('#modal-error').textContent.includes('cambiata'));
  assert.equal(u.calls.filter(x => x.options.method === 'POST' && x.path === '/api/contacts').length, 1);
  assert.equal(form.querySelector('[name="name"]').value, 'Mantieni questo testo'); assert.equal(form.querySelector('[type="submit"]').disabled, false); assert.equal(f.app.store.get('state').contacts.length, 0);
});
test('GUI escapes hostile contact names and neutralizes spreadsheet formulas in exports', async t => {
  const f = await fixture(t); f.app.store.mutate(1, s => s.contacts.push({ id:'xss-test', name:'<img src=x onerror=alert(1)>', phone:'201', company:'<script>bad()</script>', email:'' }), 'Malicious fixture', false);
  const u = await ui(t, f); assert.equal(u.$('#app img[src="x"]'), null); assert.ok(u.$('#app').textContent.includes('<img src=x onerror=alert(1)>'));
  for (const input of ['=1+1', ' +1', '\t=1', '\r@SUM(1)', '-1']) assert.ok(u.w.testCsvCell(input).startsWith('"\''));
});
test('GUI displays MFA challenge and submits OTP with login; failed login remains visible', async t => {
  const { base32, totp } = await import('../server/auth.mjs'); const secret = base32(Buffer.alloc(20, 7));
  const f = await fixture(t, { mfa: { secret, lastCounter: -1, recovery: [] } }), u = await ui(t, f, 'overview', false), form = u.$('#login-form');
  assert.ok(form.querySelector('[name="otp"]')); u.set(form, 'username', 'admin'); u.set(form, 'password', 'wrong'); u.set(form, 'otp', '000000'); u.submit(form); await until(() => form.querySelector('.error').textContent.includes('non valide'));
  u.set(form, 'password', 'a-long-test-password'); u.set(form, 'otp', totp(secret, Math.floor(Date.now()/30000))); u.submit(form); await until(() => u.$('.sidebar'));
});
test('hosted demo saves contacts and extension edits and restores them after reopening',async t=>{
 const u=await ui(t,null,'contacts',true,{demo:true});u.$('[data-action="contact-new"]').click();let form=u.$('#contact-form');u.set(form,'name','Contatto anteprima');u.set(form,'phone','201');u.submit(form);await until(()=>!u.$('#modal').open);
 const saved=u.w.localStorage.getItem('centralino.preview.v1');assert.equal(JSON.parse(saved).state.contacts.at(-1).name,'Contatto anteprima');
 const reopened=await ui(t,null,'extensions',true,{demo:true,saved});reopened.$('[data-action="extension-edit"]').click();form=reopened.$('#extension-form');reopened.set(form,'name','Reception anteprima');reopened.submit(form);await until(()=>!reopened.$('#modal').open);
 const state=JSON.parse(reopened.w.localStorage.getItem('centralino.preview.v1')).state;assert.equal(state.extensions[0].name,'Reception anteprima');assert.equal(state.contacts.at(-1).name,'Contatto anteprima');assert.equal(reopened.calls.length,1);
});

function romeHour(hour) {
 const now=Date.now(),format=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}),today=format.format(now);
 for(let i=-24;i<=24;i++){const date=new Date(now+i*3600000);if(format.format(date)===today&&Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hour:'numeric',hourCycle:'h23'}).format(date))===hour)return date.toISOString();}
 throw new Error('Rome hour unavailable');
}
test('dashboard includes internal calls and traffic outside office hours',async t=>{
 const f=await fixture(t);
 for(const call of [{id:'internal',source:'201',destination:'202',direction:'internal',started:romeHour(2)},{id:'late',source:'201',destination:'0212345678',direction:'outbound',started:romeHour(23)}])f.app.store.addCall({...call,duration:12,disposition:'ANSWERED'});
 const u=await ui(t,f,'overview');
 assert.equal(u.$('.stats .stat-number').textContent,'2');
 assert.ok(Number(u.$('.chart-col[data-hour="2"] .chart-bar.internal')?.dataset.height)>0);
 assert.ok(Number(u.$('.chart-col[data-hour="23"] .chart-bar.out')?.dataset.height)>0);
 assert.match(u.$('.chart-footer').textContent,/00:00.*23:59/);
});
test('new journal records reach the register, dashboard totals and chart on the next refresh',async t=>{
 const f=await fixture(t),u=await ui(t,f,'overview'),folder=join(f.directory,'asterisk/log/cdr-custom');mkdirSync(folder,{recursive:true});
 writeFileSync(join(folder,'Master.csv'),`"gui-cdr","0","02001234","201","${Date.now()/1000}","30","ANSWERED","incoming","PJSIP/provider-1"\n`);
 await u.poll();
 assert.equal(u.$('.stats .stat-number').textContent,'1');
 assert.match(u.$('.data-table').textContent,/02001234/);
 assert.ok([...u.w.document.querySelectorAll('.chart-bar:not(.out):not(.internal)')].some(el=>Number(el.dataset.height)>0));
 assert.match(u.$('#cdr-status').textContent,/aggiornato/i);
});
test('a draft on another page does not freeze call statistics',async t=>{
 const f=await fixture(t),u=await ui(t,f,'settings');u.edit(u.$('#trunk-form'),'host','sip.example.test');
 u.w.location.hash='overview';await until(()=>u.$('.stats'));
 f.app.store.addCall({id:'during-draft',source:'201',destination:'202',started:new Date().toISOString(),duration:1,disposition:'ANSWERED',direction:'internal'});
 await u.poll();assert.equal(u.$('.stats .stat-number').textContent,'1');
 u.w.location.hash='settings';await until(()=>u.$('#trunk-form'));
 assert.equal(u.$('#trunk-form [name="host"]').value,'sip.example.test');
});

test('all console pages and extension forms use ordinary extensions with no device choices', async t => {
 const f=await fixture(t),u=await ui(t,f,'extensions');
 u.$('[data-action="extension-new"]').click();
 const form=u.$('#extension-form');
 assert.ok(!form.querySelector('[name="kind"], [name="port"]'));
 assert.deepEqual([...new Set([...form.elements].map(el=>el.name).filter(Boolean))],['entryId','number','name','enabled','addContact']);
 u.$('#modal [data-action="close"]').click();
 for(const [page,title] of [['overview','Panoramica'],['calls','Registro chiamate'],['contacts','Rubrica'],['routing','Flusso chiamate'],['settings','Impostazioni'],['help','Guida rapida'],['extensions','Interni']]){
  u.w.location.hash=page;await until(()=>u.$('.breadcrumb b').textContent===title);
  assert.doesNotMatch(u.$('#app').textContent,/MP.?202|AudioCodes|\bFXS\b|Tipo di dispositivo|Porte telefoniche/i,page);
  assert.equal(u.$('a[href="#gateway"]'),null);
 }
});

test('mobile navigation locks the page, remains open during polling and preserves its own scroll position', async t => {
 const f=await fixture(t),u=await ui(t,f,'overview',true,{mobile:true});
 assert.equal(u.$('#menu-toggle').getAttribute('aria-expanded'),'false');
 assert.ok(u.$('#sidebar').hasAttribute('inert'));assert.equal(u.$('#sidebar-backdrop').hidden,true);
 u.$('#menu-toggle').click();
 assert.equal(u.$('#menu-toggle').getAttribute('aria-expanded'),'true');
 assert.equal(u.$('#sidebar').getAttribute('aria-hidden'),'false');
 assert.ok(u.$('#main-content').hasAttribute('inert'));
 assert.ok(u.w.document.documentElement.classList.contains('scroll-locked'));
 assert.ok(u.$('#sidebar').contains(u.w.document.activeElement));
 u.$('.sidebar-scroll').scrollTop=137;
 await u.poll();
 assert.ok(u.$('#sidebar').classList.contains('open'));
 assert.equal(u.$('.sidebar-scroll').scrollTop,137);
 assert.ok(u.$('#main-content').hasAttribute('inert'));
 assert.ok(u.$('#sidebar').contains(u.w.document.activeElement));
 u.$('#sidebar-backdrop').click();
 assert.equal(u.$('#menu-toggle').getAttribute('aria-expanded'),'false');
 assert.ok(!u.$('#main-content').hasAttribute('inert'));
 assert.ok(!u.w.document.documentElement.classList.contains('scroll-locked'));
 assert.equal(u.w.document.activeElement,u.$('#menu-toggle'));
});

test('navigation scroll is retained when the current page refreshes or a list search rerenders', async t => {
 const f=await fixture(t),u=await ui(t,f,'extensions');
 u.$('.sidebar-scroll').scrollTop=89;
 const input=u.$('#list-search');input.value='201';input.dispatchEvent(new u.w.Event('input',{bubbles:true}));
 assert.equal(u.$('.sidebar-scroll').scrollTop,89);
 await u.poll();assert.equal(u.$('.sidebar-scroll').scrollTop,89);
 assert.equal(u.$('#list-search').value,'201');
});

test('mobile navigation supports Escape and keyboard wrapping and closes after selecting a page', async t => {
 const f=await fixture(t),u=await ui(t,f,'overview',true,{mobile:true});
 u.$('#menu-toggle').click();
 const items=[...u.$('#sidebar').querySelectorAll('a[href],button:not([disabled]),[tabindex="0"]')];
 items.at(-1).focus();u.w.document.dispatchEvent(new u.w.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));
 assert.equal(u.w.document.activeElement,items[0]);
 u.w.document.dispatchEvent(new u.w.KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}));
 assert.equal(u.w.document.activeElement,items.at(-1));
 u.w.document.dispatchEvent(new u.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
 assert.ok(!u.$('#sidebar').classList.contains('open'));
 assert.equal(u.w.document.activeElement,u.$('#menu-toggle'));
 u.$('#menu-toggle').click();u.$('#sidebar a[href="#extensions"]').click();
 await until(()=>u.$('.extensions-cards'));
 assert.ok(!u.$('#main-content').hasAttribute('inert'));
 assert.ok(!u.$('#sidebar').classList.contains('open'));
 assert.equal(u.w.document.activeElement,u.$('#page-title'));
});

test('resizing to desktop releases mobile navigation and a dialog keeps page scrolling locked until closed', async t => {
 const f=await fixture(t),u=await ui(t,f,'extensions',true,{mobile:true});
 u.$('#menu-toggle').click();u.w.testViewport(false);
 assert.ok(!u.$('#main-content').hasAttribute('inert'));assert.ok(!u.$('#sidebar').hasAttribute('inert'));
 assert.ok(!u.w.document.documentElement.classList.contains('scroll-locked'));
 u.w.testViewport(true);u.$('[data-action="extension-new"]').click();
 assert.ok(u.$('#modal').open);assert.equal(u.$('#modal').getAttribute('aria-labelledby'),'modal-title');
 assert.ok(u.w.document.documentElement.classList.contains('scroll-locked'));
 u.$('#modal [data-action="close"]').click();
 assert.ok(!u.w.document.documentElement.classList.contains('scroll-locked'));
});

test('a legacy device bookmark leads to settings and saved demo data upgrades without losing contacts', async t => {
 const state={state:{schemaVersion:1,revision:7,appliedRevision:0,extensions:[{id:'one',number:'201',name:'Reception',kind:'fxs',port:'1',enabled:true}],contacts:[{id:'saved',name:'Contatto conservato',phone:'201',company:'',email:''}],gateway:{model:'MP-202',host:'192.168.1.172',pbxHost:'pbx.example.test'},settings:{company:'Ufficio',retentionDays:90},routing:{members:['201'],timeout:25,schedule:false,days:['mon'],open:'09:00',close:'18:00',voicemail:true,mailbox:'201'},trunk:{enabled:false,host:'',number:'',username:'',international:false}},runtime:{connected:false,contacts:{},channels:{}},calls:[],audit:[]};
 const u=await ui(t,null,'gateway',true,{demo:true,saved:JSON.stringify(state)});
 assert.ok(u.$('#settings-form'));assert.equal(u.$('#settings-form [name="pbxHost"]').value,'pbx.example.test');
 const saved=JSON.parse(u.w.localStorage.getItem('centralino.preview.v1'));
 assert.equal(saved.state.schemaVersion,2);assert.equal(saved.state.contacts[0].name,'Contatto conservato');
 assert.ok(!('gateway' in saved.state));assert.ok(!('kind' in saved.state.extensions[0]));assert.ok(!('port' in saved.state.extensions[0]));
});

test('registration credentials show the configured central address without a device category', async t => {
 const f=await fixture(t);f.app.store.mutate(1,s=>s.settings.pbxHost='pbx.example.test','Address',false);
 const u=await ui(t,f,'extensions');u.$('[data-action="provision"]').click();
 await until(()=>u.$('.secret-row code'));
 assert.match(u.$('#modal').textContent,/pbx\.example\.test/);assert.doesNotMatch(u.$('#modal').textContent,/MP.?202|\bFXS\b|AudioCodes/i);
 assert.equal(u.$('.secret-row code').textContent,f.app.store.get('state').extensions[0].secret);
});

test('responsive styles parse and provide an independent sidebar scroll container', t => {
 const css=readFileSync('dist/styles.css','utf8'),dom=new JSDOM(`<style>${css}</style><aside class="sidebar"><div class="sidebar-scroll">Menu</div></aside>`);
 t.after(()=>dom.window.close());
 const sheet=dom.window.document.styleSheets[0];assert.ok(sheet?.cssRules.length>0);
 const sidebar=dom.window.getComputedStyle(dom.window.document.querySelector('.sidebar'));
 const scroll=dom.window.getComputedStyle(dom.window.document.querySelector('.sidebar-scroll'));
 assert.equal(sidebar.position,'fixed');assert.equal(sidebar.overflow,'hidden');
 assert.equal(scroll.overflowY,'auto');assert.equal(Number.parseFloat(scroll.minHeight),0);assert.equal(scroll.overscrollBehaviorY,'contain');
 assert.ok([...sheet.cssRules].some(rule=>rule.conditionText==='(max-width:600px)'||rule.conditionText==='(max-width: 600px)'));
});
