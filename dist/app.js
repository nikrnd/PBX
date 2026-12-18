'use strict';
const $ = s => document.querySelector(s);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iconPaths = {
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 3 5.2 2 2 0 0 1 5 3h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L9 10.9a16 16 0 0 0 4.1 4.1l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 1.9z"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/><circle cx="9" cy="7" r="4"/>',
 contacts:'<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M3 7h4M3 12h4M3 17h4m3-1a3 3 0 0 1 6 0"/><circle cx="13" cy="9" r="2"/>',
 route:'<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5m-7 5v-5h14v5"/>',
 settings:'<path d="m12 3 2 3 3-.2.2 3 2.8 1.7-1.5 2.8.5 3-3 .7-2 2.5-2.5-1.7-3 .3-.8-3-2.5-1.8 1.5-2.7-.4-3 3-.8z"/><circle cx="12" cy="12" r="3"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
 plus:'<path d="M12 5v14M5 12h14"/>', chevron:'<path d="m9 5 7 7-7 7"/>',
 down:'<path d="m6 9 6 6 6-6"/>', arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
 incoming:'<path d="M17 3 7 13m0-8v8h8M4 17v4h16v-4"/>', outgoing:'<path d="m7 13 10-10m-8 0h8v8M4 17v4h16v-4"/>',
 missed:'<path d="m3 3 7 7 10-7m-6 0h6v6M4 17v4h16v-4"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 check:'<path d="m5 12 4 4L19 6"/>', circleCheck:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.01"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3v.01"/>',
 download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5"/>',
 shield:'<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"/><path d="m8 12 3 3 5-6"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-11 12a2 2 0 0 0 4 0"/>',
 edit:'<path d="m16 3 5 5-12 12-6 1 1-6zm-2 2 5 5"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>', copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V3H3v13h5"/>',
 key:'<circle cx="8" cy="9" r="5"/><path d="m12 13 8 8m-4-4 3-3m-6 0 3-3"/>',
 logout:'<path d="M9 21H3V3h6m6 5 4 4-4 4m-8-4h12"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 office:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M9 15h.01M15 15h.01M10 21v-3h4v3"/>',
 server:'<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01"/>',
 voicemail:'<circle cx="6" cy="12" r="4"/><circle cx="18" cy="12" r="4"/><path d="M6 16h12"/>',
 refresh:'<path d="M20 6v5h-5M4 18v-5h5M5 8a7 7 0 0 1 12-3l3 6M4 13l3 6a7 7 0 0 0 12-3"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
 leaf:'<path d="M20 3C7 3 3 8 5 15c2 7 15 5 15-12ZM5 20l9-9"/>',
 activity:'<path d="M2 12h5l3-9 4 18 3-9h5"/>',
 external:'<path d="M14 3h7v7m0-7L10 14m-1-9H3v16h16v-6"/>',
 lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
 save:'<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h12l4 4v12a2 2 0 0 1-2 2ZM7 3v6h10V3M7 21v-8h10v8"/>'
};
const icon = (name, cls='') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name]||iconPaths.info}</svg>`;
const id = () => crypto.randomUUID();
// Building a formatter is expensive and the register has up to 2000 rows: create each one once.
const timeFormat = new Intl.DateTimeFormat('it-IT',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Rome'});
const dateFormat = new Intl.DateTimeFormat('it-IT',{day:'2-digit',month:'short',timeZone:'Europe/Rome'});
const dayFormat = new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Europe/Rome'});
const fmtTime = date => timeFormat.format(new Date(date));
const fmtDate = date => dateFormat.format(new Date(date));
const dayKey = date => dayFormat.format(new Date(date));
const duration = secs => `${Math.floor(secs/60)}:${String(Math.floor(secs%60)).padStart(2,'0')}`;
const initials = value => value.split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase();
const normalPhone = value => String(value||'').replace(/[\s().-]/g,'');
const titles = { overview:'Panoramica', calls:'Registro chiamate', extensions:'Interni', contacts:'Rubrica', routing:'Flusso chiamate', settings:'Impostazioni', security:'Sicurezza', users:'Utenti', account:'Account', help:'Guida rapida' };
const roleLabels = { admin:'Amministratore', manager:'Manager' };
// UI only: the server enforces every permission independently.
const isAdmin = () => mode === 'demo' || data?.me?.role === 'admin';
const pagesFor = () => mode === 'demo' ? ['overview','calls','extensions','contacts','routing','settings','help'] : isAdmin() ? Object.keys(titles) : ['overview','calls','extensions','account','help'];
let usersLoading = false, secLoading = false, forcedUser = null;
let mfaRequired = false;
let mode = 'loading', csrf = '', data, page = 'overview', query = '', callFilter = 'all', period = 'today', pollError = false, menuOpen = false;
const storageKey = 'centralino.preview.v1';
let memoryOnly = false;
let lastActivity = Date.now(), lastHeartbeat = 0;
const formBaselines = new WeakMap(), drafts = new Map(), formMessages = new Map();
let writing = false, polling = false, stateEpoch = 0, lastShown = '';
const editableForm = form => /^(routing|settings|trunk|security)-form$/.test(form?.getAttribute('id') || '');
const formValues = form => [...new FormData(form).entries()];
const signature = values => JSON.stringify(values);
function formMessage(form) {
 if(!editableForm(form))return;
 let el=form.querySelector('.form-message');
 if(!el){el=document.createElement('div');el.className='form-message';el.setAttribute('role','status');el.setAttribute('aria-live','polite');form.append(el);}
 const key=form.getAttribute('id'), message=formMessages.get(key);
 el.replaceChildren();el.classList.toggle('is-error',!!message?.error);
 el.setAttribute('role',message?.error?'alert':'status');
 el.append(document.createTextNode(message?.text || (drafts.has(key)?'Modifiche da salvare.':'')));
 if(message?.conflict){const button=document.createElement('button');button.type='button';button.className='btn btn-secondary';button.dataset.action='form-reload';button.dataset.form=key;button.textContent='Ricarica i valori salvati';el.append(button);}
}
function rememberDraft(form) {
 const baseline=formBaselines.get(form);if(!editableForm(form)||!baseline)return;
 const key=form.getAttribute('id'),values=formValues(form),previous=drafts.get(key);
 if(signature(values)===baseline.signature)drafts.delete(key);
 else drafts.set(key,{values,revision:previous?.revision ?? baseline.revision});
}
function rememberPage(){document.querySelectorAll('#app form').forEach(rememberDraft);}
function enhanceForms() {
 document.querySelectorAll('#app form').forEach(form=>{
  if(!editableForm(form))return;
  const key=form.getAttribute('id'),draft=drafts.get(key);
  formBaselines.set(form,{signature:signature(formValues(form)),revision:data.state.revision});
  if(draft)for(const input of form.elements){if(!input.name||input.type==='submit')continue;const values=draft.values.filter(([name])=>name===input.name).map(([,value])=>value);if(['checkbox','radio'].includes(input.type))input.checked=values.includes(input.value);else if(values.length)input.value=values[0];}
  formMessage(form);
 });
}
function changedForm(event){const form=event.target.closest('form');if(!editableForm(form))return;rememberDraft(form);formMessages.delete(form.getAttribute('id'));formMessage(form);}
document.addEventListener('input',changedForm);
document.addEventListener('change',changedForm);
window.addEventListener('beforeunload',event=>{rememberPage();if(drafts.size||writing){event.preventDefault();event.returnValue='';}});
async function pollState() {
 // Nobody is looking at a hidden tab: it catches up as soon as it becomes visible again.
 if(document.visibilityState==='hidden')return;
 rememberPage();
 if(polling||writing||mode!=='local'||!data)return;
 const epoch=stateEpoch;polling=true;
 try{
  // Register and configuration are sent again only when they changed.
  const held=data.callsVersion&&data.stateVersion,next=await api('state'+(held?`?calls=${encodeURIComponent(data.callsVersion)}&state=${encodeURIComponent(data.stateVersion)}`:''));
  rememberPage();if(epoch!==stateEpoch||writing||mode!=='local'||!data)return;
  // A save completed meanwhile may have replaced our copies: without a match, wait for the next refresh.
  if(!next.calls){if(data.callsVersion!==next.callsVersion)return;next.calls=data.calls;}
  if(!next.state){if(data.stateVersion!==next.stateVersion)return;next.state=data.state;}
  // Telemetry continues while a configuration draft or edit dialog is open.
  // Keep its configuration revision so another session cannot be overwritten.
  const modalOpen=$('#modal').open,editing=editableForm(document.activeElement?.closest('form'));
  const keptUsers=data.users,keptSec=data.sec;data=drafts.size||modalOpen?{...next,state:data.state,stateVersion:data.stateVersion}:next;data.users=keptUsers;data.sec=keptSec;pollError=false;
  // Rebuild the page only when something visible could differ (the day matters for today's figures).
  const shown=JSON.stringify([dayKey(new Date()),{...data,calls:undefined}]);
  if(!modalOpen&&!editing&&shown!==lastShown){render();lastShown=shown;}
 }catch(e){if(e.status!==401&&epoch===stateEpoch&&data){pollError=true;if(!$('#modal').open&&!editableForm(document.activeElement?.closest('form')))render();}}
 finally{polling=false;}
}
function activity(){if(mode!=='local'||!data)return;lastActivity=Date.now();if(lastActivity-lastHeartbeat>60000){lastHeartbeat=lastActivity;api('activity','POST',{}).catch(()=>{});}}
document.addEventListener('pointerdown',activity,{passive:true});
document.addEventListener('keydown',activity,{passive:true});
function checkIdle(){if(mode==='local'&&data&&Date.now()-lastActivity>=30*60000){$('#modal').close();loginPage('Sessione chiusa dopo 30 minuti di inattività.');}}
document.addEventListener('visibilitychange',()=>{checkIdle();if(!document.hidden)pollState();});
setInterval(checkIdle,15000);
function example() {
  const now = new Date();
  const contacts = [
    {id:id(),name:'Studio Bianchi',company:'Consulenza',phone:'0200001280',email:'studio@example.com'},
    {id:id(),name:'Elena Rossi',company:'Design & Co.',phone:'3200000145',email:'elena@example.com'},
    {id:id(),name:'Marco Ferri',company:'Fornitore',phone:'0200000920',email:''},
    {id:id(),name:'Giulia Costa',company:'Cliente',phone:'3400000198',email:'giulia@example.com'},
  ];
  const calls = Array.from({length:12},(_,i)=>{
    const time = new Date(now); time.setHours(8+Math.floor(i*.7),[12,24,38,45][i%4],0,0);
    return {id:id(),source:i%3===0?'201':contacts[i%4].phone,destination:i%3===0?contacts[i%4].phone:i%2===0?'202':'201',started:time.toISOString(),duration:i===4||i===8?0:[142,226,83,305,41,187][i%6],disposition:i===4||i===8?'NO ANSWER':'ANSWERED',direction:i%3===0?'outbound':'inbound'};
  }).sort((a,b)=>b.started.localeCompare(a.started));
  return {me:{id:'demo',username:'demo',displayName:'Anteprima',role:'admin',mfa:false,mustChange:false},ports:{sip:5060,rtpStart:10000,rtpEnd:10199},state:{revision:1,appliedRevision:0,schemaVersion:2,extensions:[{id:id(),number:'201',name:'Reception',enabled:true},{id:id(),number:'202',name:'Amministrazione',enabled:true},{id:id(),number:'203',name:'Commerciale',enabled:true}],contacts,routing:{members:['201','202'],timeout:25,schedule:true,days:['mon','tue','wed','thu','fri'],open:'09:00',close:'18:00',timezone:'Europe/Rome',voicemail:true,mailbox:'201'},trunk:{enabled:false,host:'',username:'',number:'',international:false,hasPassword:false},settings:{company:'Il mio ufficio',retentionDays:90,pbxHost:''}},runtime:{connected:false,contacts:{},channels:{},trunkStatus:'unknown',lastSync:null,snapshotReady:false},calls,audit:[]};
}
function upgradePreview(value) {
 const s=value.state;
 if((s.schemaVersion||1)<2){s.settings.pbxHost=s.settings.pbxHost??s.gateway?.pbxHost??'';delete s.gateway;for(const e of s.extensions){delete e.kind;delete e.port;}s.schemaVersion=2;s.revision++;}
 return value;
}
function persist() { try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch { memoryOnly = true; toast('La memoria del browser non è disponibile. Le modifiche dureranno fino alla chiusura della pagina.',true); } }
function toast(message, error = false) { const el=$('#toast'); el.textContent=message;el.className=`show${error?' toast-error':''}`;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.className='',5500); }
async function api(path, method='GET', value) {
  let response;
  try { response=await fetch('/api/'+path,{method,credentials:'same-origin',headers:{...(value?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(value?{body:JSON.stringify(value)}:{}),signal:AbortSignal.timeout(12000)}); }
  catch { throw new Error('Il servizio locale non risponde. Controlla la connessione e riprova.'); }
  let result;
  try { result=await response.json(); } catch { throw new Error('Il servizio ha restituito una risposta non valida.'); }
  if (!response.ok) { const error=new Error(result.error||'Operazione non riuscita.');error.status=response.status;error.code=result.code;if(result.code==='password_change_required'&&mode==='local'&&!forcedUser)enter().catch(()=>{});if(response.status===401&&mode==='local'&&path!=='login')loginPage('La sessione è scaduta. Accedi di nuovo.');throw error; }
  return result;
}
async function enter(){
  const s=await api('session');csrf=s.csrf;
  if(s.me?.mustChange){forcePasswordPage(s.me);return;}
  data=await api('state');init();
}
async function loadUsers(force=false){
  if(mode!=='local'||!isAdmin()||usersLoading||(!force&&data.users!==undefined))return;
  usersLoading=true;
  try{const r=await api('users');if(data){data.users=r.users;}}catch(e){if(e.status!==401)toast(e.message,true);if(data&&data.users===undefined)data.users=[];}
  finally{usersLoading=false;}
  if(data&&page==='users'&&!$('#modal').open)render();
}
async function loadSecurity(force=false){
  if(mode!=='local'||!isAdmin()||secLoading||(!force&&data.sec!==undefined))return;
  secLoading=true;
  try{const [r,g]=await Promise.all([api('security'),api('intrusion')]);if(data)data.sec={...r,guard:g};}catch(e){if(e.status!==401)toast(e.message,true);if(data&&data.sec===undefined)data.sec={error:e.message};}
  finally{secLoading=false;}
  if(data&&page==='security'&&!$('#modal').open&&!editableForm(document.activeElement?.closest('form')))render();
}
async function boot() {
  try {
    const response=await fetch('/api/mode',{signal:AbortSignal.timeout(7000),cache:'no-store'});
    const type=response.headers.get('content-type')||'';
    if(response.status===404||response.status===405||(response.ok&&type.includes('text/html'))){mode='demo';try{const saved=JSON.parse(localStorage.getItem(storageKey));data=saved?.state?.revision&&Array.isArray(saved.calls)&&Array.isArray(saved.state.extensions)?upgradePreview(saved):example();}catch{data=example();}data.me??=example().me;data.ports??=example().ports;persist();init();return;}
    if(!response.ok)throw new Error('Il servizio non è disponibile.');
    const result=await response.json();if(result.mode!=='local')throw new Error('Modalità del servizio non riconosciuta.');mode='local';mfaRequired=!!result.mfaRequired;
    try{await enter();}catch(e){if(e.status===401)loginPage();else throw e;}
  }catch(e){$('#app').innerHTML=`<div class="boot">${icon('server')}<p>${esc(e.message)}</p><button class="btn btn-secondary" data-action="retry">${icon('refresh')} Riprova</button></div>`;}
}
function init(){stateEpoch++;readHash();render();if(mode==='local'){lastActivity=Date.now();activity();clearInterval(init.timer);init.timer=setInterval(pollState,10000);if(!init.security)init.security=setInterval(()=>{if(isAdmin()&&!document.hidden)loadSecurity(true);},30000);}}
function readHash(){const p=location.hash.replace('#','');page=p==='gateway'?'settings':(titles[p]&&pagesFor().includes(p))?p:'overview';query='';}
window.addEventListener('hashchange',()=>{menuOpen=false;readHash();render();window.scrollTo({top:0});$('#page-title')?.focus({preventScroll:true});});
function badge(text,color='',name=''){return `<span class="badge ${color}">${name?icon(name):''}${esc(text)}</span>`;}
function online(e){return mode==='local'&&data.runtime.connected&&data.runtime.snapshotReady&&data.runtime.contacts[e.number]==='online';}
function status(e){return !e.enabled?badge('Disabilitato'):online(e)?badge('Registrato','green','check'):badge(mode==='demo'?'Non collegato':'Non registrato','','');}
function person(number){const clean=normalPhone(number);const contact=data.state.contacts.find(c=>normalPhone(c.phone)===clean);const ext=data.state.extensions.find(e=>e.number===clean);return contact?.name||ext?.name||number||'Numero riservato';}
function btn(action,label,name='plus',kind='primary',extra=''){return `<button class="btn btn-${kind}" data-action="${action}" ${extra}>${icon(name)}<span>${esc(label)}</span></button>`;}
function head(eyebrow,title,subtitle,actions=''){return `<div class="page-heading"><div><div class="eyebrow">${esc(eyebrow)}</div><h1 id="page-title" tabindex="-1">${esc(title)}</h1><p class="page-subtitle">${esc(subtitle)}</p></div><div class="heading-actions">${actions}</div></div>`;}
const narrowLayout = () => !!window.matchMedia?.('(max-width: 840px)').matches;
function syncScrollLock() {
  const locked = (menuOpen && narrowLayout()) || !!$('#modal')?.open;
  document.documentElement.classList.toggle('scroll-locked', locked);
}
function setMenu(open, restoreFocus = true) {
  menuOpen = !!open && narrowLayout();
  const sidebar = $('#sidebar'), main = $('#main-content'), toggle = $('#menu-toggle'), backdrop = $('#sidebar-backdrop');
  sidebar?.classList.toggle('open', menuOpen);
  if (sidebar) { sidebar.toggleAttribute('inert', narrowLayout() && !menuOpen); sidebar.setAttribute('aria-hidden', String(narrowLayout() && !menuOpen)); }
  main?.toggleAttribute('inert', menuOpen);
  toggle?.setAttribute('aria-expanded', String(menuOpen));
  if (backdrop) backdrop.hidden = !menuOpen;
  syncScrollLock();
  if (restoreFocus) {
    if (menuOpen) sidebar?.querySelector('a[aria-current="page"], .nav a')?.focus({preventScroll:true});
    else toggle?.focus({preventScroll:true});
  }
}
window.addEventListener('resize', () => { if (data) setMenu(menuOpen, false); });
function render(){
  lastShown='';
  if(!data)return;
  rememberPage();
  const focus=document.activeElement?.id, selection=document.activeElement?.selectionStart;
  const focusedNav=document.activeElement?.closest('#sidebar a')?.getAttribute('href');
  const navScroll=$('.sidebar-scroll')?.scrollTop||0;
  const s=data.state;
  const me=data.me||{displayName:'Utente',role:'manager'};
  const nav=[['overview','grid','Panoramica'],['calls','phone','Chiamate'],['extensions','users','Interni'],...(isAdmin()?[['contacts','contacts','Rubrica'],['routing','route','Flusso chiamate']]:[])];
  const system=[...(isAdmin()&&mode==='local'?[['users','shield','Utenti']]:[]),...(mode==='local'?[['account','key','Account']]:[]),...(isAdmin()&&mode==='local'?[['security','lock','Sicurezza']]:[]),...(isAdmin()?[['settings','settings','Impostazioni']]:[]),['help','help','Guida rapida']];
  const navLink=([p,i,t])=>`<a href="#${p}" class="${page===p?'active':''}" ${page===p?'aria-current="page"':''}>${icon(i)}<span>${t}</span>${p==='extensions'?`<span class="count">${s.extensions.length}</span>`:''}${p==='security'&&data.sec?.guard?.counts?.active?`<span class="count count-alert" title="Indirizzi bloccati">${data.sec.guard.counts.active}</span>`:''}</a>`;
  const registered=s.extensions.filter(online).length;
  const connection=mode==='demo'?'Anteprima':pollError?'Connessione persa':data.runtime.connected?'Asterisk collegato':'Asterisk offline';
  const connected=mode==='local'&&data.runtime.connected&&!pollError;
  $('#app').innerHTML=`<div class="shell">
    <aside class="sidebar" id="sidebar" aria-label="Navigazione del centralino">
      <div class="sidebar-header"><a href="#overview" class="brand"><img src="/favicon.svg" alt="">centralino</a><button type="button" id="menu-close" class="sidebar-close icon-btn" data-action="menu-close" aria-label="Chiudi menu">${icon('close')}</button></div>
      <div class="sidebar-scroll" tabindex="0" aria-label="Scorri le sezioni del centralino">
        <div class="nav-label">WORKSPACE</div><nav class="nav" aria-label="Menu principale">${nav.map(navLink).join('')}<div class="nav-spacer"></div><div class="nav-label">SISTEMA</div>${system.map(navLink).join('')}</nav>
      </div>
      <div class="sidebar-foot"><a href="#extensions" class="system-mini"><span class="system-mini-icon">${icon('users')}</span><div><strong>I tuoi interni</strong><span><i class="dot ${registered?'green':''}"></i>${mode==='demo'?'Stato dimostrativo':`${registered} di ${s.extensions.filter(e=>e.enabled).length} registrati`}</span></div></a><div class="profile"><div class="avatar">${esc(initials(mode==='demo'?s.settings.company:me.displayName))}</div><div><strong>${esc(me.displayName)}</strong><small>${mode==='demo'?'Modalità anteprima':esc(roleLabels[me.role]||me.role)}</small></div><button class="icon-btn" aria-label="${mode==='demo'?'Informazioni anteprima':'Esci'}" data-action="${mode==='demo'?'about':'logout'}">${icon(mode==='demo'?'info':'logout')}</button></div></div>
    </aside>
    <button type="button" class="sidebar-backdrop" id="sidebar-backdrop" data-action="menu-close" aria-label="Chiudi menu" tabindex="-1" hidden></button>
    <main class="main" id="main-content"><header class="topbar">
      <button class="mobile-toggle icon-btn" id="menu-toggle" aria-label="Apri menu" aria-controls="sidebar" aria-expanded="false" data-action="menu">${icon('menu')}</button>
      <div class="breadcrumb">${icon('office')}<span class="breadcrumb-workspace">Workspace</span><span class="breadcrumb-separator">/</span><b>${titles[page]}</b></div>
      <div class="topbar-right"><div class="connection-status">${badge(connection,connected?'green':'amber',connected?'check':mode==='demo'?'info':'server')}<span class="connection-indicator ${connected?'is-connected':''}" role="img" aria-label="${connection}" title="${connection}"></span></div>${isAdmin()?`<button class="search-trigger" data-action="search" aria-label="Cerca nel centralino">${icon('search')}<span>Cerca nel centralino...</span><kbd>⌘ K</kbd></button>`:''}<span class="top-divider"></span><button class="icon-btn activity-trigger" data-action="activity" aria-label="Attività del sistema">${icon('bell')}</button></div>
    </header><div class="content">${pollError?'<div class="error">Collegamento al servizio interrotto. Gli stati visualizzati potrebbero non essere aggiornati.</div>':''}${mode==='local'&&s.appliedRevision!==s.revision?`<div class="apply-bar">${icon('info')}<span>Modifiche salvate. Applica la configurazione per attivarle su Asterisk.</span>${btn('apply','Applica modifiche','check','secondary')}</div>`:''}${({overview,calls:callPage,extensions:extensionPage,contacts:contactPage,routing:routingPage,settings:settingsPage,security:securityPage,users:usersPage,account:accountPage,help:helpPage}[page])()}<footer class="footer"><span>${icon('leaf')} Semplice da usare. Fatto per connettere.</span><span>Centralino v0.6.6 · ${mode==='demo'?'Dati di esempio · Salvataggio '+(memoryOnly?'temporaneo':'nel browser'):'Dati locali · Europe/Rome'}</span></footer></div></main></div>`;
  enhanceForms();
  if(page==='users')loadUsers();
  if(page==='security')loadSecurity();
  $('.sidebar-scroll').scrollTop=navScroll;
  setMenu(menuOpen,false);
  document.querySelectorAll('[data-height]').forEach(el=>{el.style.height=el.dataset.height+'%';});
  if(focus){const el=document.getElementById(focus);if(el&&el.matches('input,button')){el.focus({preventScroll:true});if(selection!==null&&el.type==='search')el.setSelectionRange(selection,selection);}}
  if(menuOpen&&focusedNav)$('#sidebar').querySelector(`a[href="${focusedNav}"]`)?.focus({preventScroll:true});
}
function notice(){return mode==='demo'?`<div class="preview-notice"><div class="notice-icon">${icon('info')}</div><div><strong>Il tuo centralino, pronto a connetterti.</strong><p>Esplora la console con dati di esempio. Per telefonare, installa il servizio e registra i tuoi interni.</p></div>${btn('download-kit','Progetto installabile','download','secondary')}</div>`:`<div class="preview-notice"><div class="notice-icon">${icon(data.runtime.connected?'circleCheck':'server')}</div><div><strong>${data.runtime.connected?'La console comunica con Asterisk.':'Pronto per il primo collegamento.'}</strong><p>${data.runtime.connected?'Lo stato degli interni viene rilevato dal motore telefonico.':'Avvia Asterisk e registra i tuoi interni per iniziare.'}</p></div><a class="btn btn-secondary" href="#extensions">Gestisci interni ${icon('arrow')}</a></div>`;}
function overview(){
 const today=data.calls.filter(c=>dayKey(c.started)===dayKey(new Date()));const answered=today.filter(c=>c.disposition==='ANSWERED');const missed=today.filter(c=>c.direction==='inbound'&&c.disposition!=='ANSWERED');const avg=answered.length?Math.round(answered.reduce((a,c)=>a+c.duration,0)/answered.length):0;const registered=data.state.extensions.filter(online).length;
 const date=new Intl.DateTimeFormat('it-IT',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Rome'}).format(new Date());
 return head('TUTTO QUELLO CHE CONTA','Il tuo ufficio, connesso.','Una visione chiara delle tue comunicazioni, ogni giorno.',`<button class="btn btn-secondary" data-action="refresh">${icon('calendar')}<span>${esc(date)}</span></button>${isAdmin()?btn('dial','Nuova chiamata','phone'):''}`)+notice()+cdrNotice()+`<div class="stats">${[
 ['Chiamate oggi',today.length,'phone',`${mode==='demo'?'Dati dimostrativi':'Registro locale'} · ${answered.length} risposte`,''],
 ['Chiamate perse',missed.length,'missed',missed.length?'Da ricontattare con un clic':'Nessuna chiamata persa','red'],
 ['Tempo medio',duration(avg),'clock','Durata delle chiamate risposte',''],
 ['Interni registrati',`${registered}<span class="unit">/ ${data.state.extensions.filter(e=>e.enabled).length}</span>`,'users',mode==='demo'?'Collega il motore telefonico':'Stato di registrazione SIP','']
 ].map(([t,n,i,note,color])=>`<div class="stat"><div class="stat-head">${t}<span class="stat-icon ${color}">${icon(i)}</span></div><div class="stat-number">${n}</div><div class="stat-note">${icon(i==='missed'?'clock':'activity')}${esc(note)}</div></div>`).join('')}</div><div class="dashboard-grid"><div><section class="card chart-card"><div class="card-header"><div><h2 class="card-title">L’andamento della giornata</h2><p class="card-subtitle">Ogni conversazione, al momento giusto.</p></div><div class="chart-tools"><div class="legend"><span><i></i>In entrata</span><span><i></i>In uscita</span><span><i class="internal"></i>Interne</span></div><select id="chart-period" class="period-select" aria-label="Periodo grafico"><option value="today" ${period==='today'?'selected':''}>Oggi</option><option value="yesterday" ${period==='yesterday'?'selected':''}>Ieri</option></select></div></div><div class="card-content">${chart()}</div><div class="chart-footer"><span>${mode==='demo'?'Visualizzazione di esempio':'Rilevazione dal registro locale'}</span><b>Orario di Roma · 00:00 – 23:59</b></div></section><section class="card"><div class="card-header"><div><h2 class="card-title">Le ultime chiamate</h2><p class="card-subtitle">Le tue conversazioni più recenti.</p></div><a href="#calls" class="btn btn-text">Vedi tutte ${icon('arrow')}</a></div>${callTable(data.calls.slice(0,5),false)}</section><section class="card extension-summary"><div class="card-header"><h2 class="card-title">Le persone, al centro.</h2><a href="#extensions" class="btn btn-text">Gestisci interni ${icon('arrow')}</a></div><div class="extension-grid">${data.state.extensions.slice(0,3).map(e=>`<div class="extension-tile"><div class="extension-number">${esc(e.number)}</div><div><strong>${esc(e.name)}</strong><p>${e.enabled?'Abilitato':'Disabilitato'}</p></div><i class="dot ${online(e)?'green':''}"></i></div>`).join('')}</div></section></div><aside class="dashboard-right">${systemCard()}<section class="card quick-card"><div class="card-header"><h2 class="card-title">Un passo avanti, in un clic.</h2></div><div class="quick-list">${[['extension-new','users','Aggiungi un interno','Fai spazio a una nuova connessione'],['contact-new','contacts','Nuovo contatto','La tua rubrica, sempre a portata'],['routing-open','route','Organizza le chiamate','Orari e gruppo di squillo']].filter(([a])=>isAdmin()||a==='extension-new').map(([a,i,t,sub])=>`<button class="quick-action" data-action="${a}">${icon(i)}<div><strong>${t}</strong><small>${sub}</small></div>${icon('chevron')}</button>`).join('')}</div></section><div class="hint-card">${icon('leaf','hint-icon')}<h3>Ogni interno, una connessione.</h3><p>Aggiungi le persone del tuo ufficio e organizza le chiamate con un unico gruppo di squillo.</p><a href="#extensions">Gestisci i tuoi interni ${icon('arrow')}</a></div></aside></div>`;
}
function chart(){
 const now=new Date(),day=dayKey(now);
 // Shift the Rome calendar day, independently from browser timezone and DST.
 const yesterday=new Date(day+'T12:00:00Z');yesterday.setUTCDate(yesterday.getUTCDate()-1);
 const selected=period==='yesterday'?yesterday.toISOString().slice(0,10):day;
 const subset=data.calls.filter(c=>dayKey(c.started)===selected),hours=Array.from({length:24},(_,hour)=>({hour,in:0,out:0,internal:0}));
 const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Europe/Rome'});
 for(const call of subset){const bucket=hours[Number(clock.format(new Date(call.started)))];if(call.direction==='inbound')bucket.in++;else if(call.direction==='internal')bucket.internal++;else bucket.out++;}
 const max=Math.max(3,...hours.flatMap(c=>[c.in,c.out,c.internal]));
 return `<div class="chart" data-max="${subset.length}"><div class="chart-y"><span>${max}</span><span>${Math.round(max*2/3)}</span><span>${Math.round(max/3)}</span><span>0</span></div><div class="chart-plot">${hours.map(c=>`<div class="chart-col" data-hour="${c.hour}" title="${String(c.hour).padStart(2,'0')}:00 · ${c.in} in entrata, ${c.out} in uscita, ${c.internal} interne"><div class="chart-bar" data-height="${c.in/max*100}"></div><div class="chart-bar out" data-height="${c.out/max*100}"></div><div class="chart-bar internal" data-height="${c.internal/max*100}"></div><span>${c.hour%3===0?String(c.hour).padStart(2,'0')+':00':''}</span></div>`).join('')}${!subset.length?'<div class="empty-chart">Nessuna chiamata conclusa in questa giornata</div>':''}</div></div>`;
}
function cdrNotice(){
 if(mode!=='local')return '';
 const cdr=data.runtime.cdr;
 if(!cdr)return '';
 const text=cdr.status==='error'?cdr.lastError||'La raccolta delle chiamate richiede una verifica.':cdr.status==='ready'?`Registro aggiornato${cdr.lastImportedAt?' alle '+fmtTime(cdr.lastImportedAt):''}. Le chiamate compaiono alla conclusione.`:data.calls.length?'In attesa di nuovi dati da Asterisk. Le chiamate già raccolte sono conservate.':'In attesa della prima chiamata conclusa. Le chiamate in corso compaiono nel registro alla chiusura.';
 return `<div id="cdr-status" class="callout${cdr.status==='error'?' cdr-error':''}" role="${cdr.status==='error'?'alert':'status'}">${icon(cdr.status==='error'?'info':'clock')} ${esc(text)}</div>`;
}

function systemCard(){const s=data.state, registered=s.extensions.filter(online).length,enabled=s.extensions.filter(e=>e.enabled).length;return `<section class="card system-card"><div class="system-top"><h2 class="card-title">Il tuo sistema</h2>${badge(mode==='demo'?'Da collegare':data.runtime.connected?'Collegato':'Offline',data.runtime.connected&&mode==='local'?'green':'amber')}</div><div class="system-list"><div class="system-item"><div class="mini-icon">${icon('server')}</div><div class="system-info"><strong>Motore Asterisk</strong><p>Il cuore delle comunicazioni</p></div>${badge(mode==='demo'?'Locale':data.runtime.connected?'Connesso':'Offline',data.runtime.connected?'green':'')}</div><div class="system-item"><div class="mini-icon">${icon('users')}</div><div class="system-info"><strong>Interni</strong><p>${enabled} abilitati · ${registered} registrati</p></div>${badge(`${registered} / ${enabled}`,registered?'green':'')}</div><div class="system-item"><div class="mini-icon">${icon('phone')}</div><div class="system-info"><strong>Linea esterna</strong><p>${s.trunk.enabled?esc(s.trunk.host):'Configura il tuo operatore'}</p></div>${badge(s.trunk.enabled?(data.runtime.trunkStatus==='Registered'?'Registrata':'In attesa'):'Da attivare',data.runtime.trunkStatus==='Registered'?'green':'')}</div></div><div class="system-footer">${icon('refresh')}${data.runtime.lastSync?`Ultima verifica alle ${fmtTime(data.runtime.lastSync)}`:'In attesa della prima verifica reale'}</div></section>`;}
function callTable(calls,full=true){if(!calls.length)return empty('phone','Ancora nessuna chiamata','Le conversazioni compariranno qui quando il centralino sarà operativo.');return `<div class="table-scroll"><table class="data-table call-table"><thead><tr><th>CONTATTO</th><th>${full?'DATA E ORA':'ORA'}</th><th>DURATA</th><th>ESITO</th><th><span class="screen-reader-only">Azioni</span></th></tr></thead><tbody>${calls.map(c=>{const num=c.direction==='outbound'?c.destination:c.source;const missed=c.direction==='inbound'&&c.disposition!=='ANSWERED';const direction=missed?'missed':c.direction==='outbound'?'outgoing':'incoming';return `<tr><td class="call-contact"><div class="call-person"><div class="call-direction ${missed?'missed':c.direction}">${icon(direction)}</div><div><strong>${esc(person(num))}</strong><small>${esc(num)} · ${c.direction==='inbound'?'In entrata':c.direction==='outbound'?'In uscita':'Interna'}</small></div></div></td><td class="call-time">${full?fmtDate(c.started)+' · ':''}${fmtTime(c.started)}</td><td class="call-duration">${c.duration?duration(c.duration):'—'}</td><td class="call-outcome">${badge(c.disposition==='ANSWERED'?'Risposta':c.disposition==='BUSY'?'Occupato':missed?'Persa':c.disposition==='NO ANSWER'?'Non risposta':'Fallita',c.disposition==='ANSWERED'?'green':missed?'red':'')}</td><td class="call-actions"><div class="row-actions">${isAdmin()?`<button class="icon-btn" aria-label="Richiama ${esc(num)}" data-action="dial" data-target="${esc(num)}">${icon('phone')}</button>`:''}</div></td></tr>`;}).join('')}</tbody></table></div>`;}
function empty(name,title,text,action='',label=''){return `<div class="empty">${icon(name)}<strong>${esc(title)}</strong><p>${esc(text)}</p>${action?btn(action,label):''}</div>`;}
function searchField(placeholder){return `<div class="input-wrap">${icon('search')}<input id="list-search" type="search" aria-label="${esc(placeholder)}" placeholder="${esc(placeholder)}" value="${esc(query)}"></div>`;}
function callPage(){let filtered=data.calls.filter(c=>callFilter==='all'||callFilter==='missed'&&c.direction==='inbound'&&c.disposition!=='ANSWERED'||c.direction===callFilter);if(query){const q=query.toLowerCase();filtered=filtered.filter(c=>`${person(c.source)} ${person(c.destination)} ${c.source} ${c.destination}`.toLowerCase().includes(q));}return head('OGNI CONVERSAZIONE, A PORTATA','Il filo delle tue chiamate.','Cerca, consulta e ritrova tutte le conversazioni.',btn('export-calls','Esporta CSV','download','secondary')+(isAdmin()?btn('dial','Nuova chiamata','phone'):''))+cdrNotice()+`<div class="content-toolbar">${searchField('Cerca un nome o un numero...')}<div class="filter-tabs" aria-label="Filtra chiamate">${[['all','Tutte'],['inbound','In entrata'],['outbound','In uscita'],['internal','Interne'],['missed','Perse']].map(([f,l])=>`<button data-action="call-filter" data-value="${f}" class="${callFilter===f?'active':''}" aria-pressed="${callFilter===f}">${l}</button>`).join('')}</div></div>${liveCalls()}<section class="card full-table">${callTable(filtered)}<div class="table-bottom"><span>${filtered.length} conversazioni${mode==='demo'?' di esempio':''}</span><span>Ultimi 2.000 record · ${data.state.settings.retentionDays} giorni</span></div></section>`;}
function liveCalls(){const channels=Object.values(data.runtime.channels);if(!channels.length)return '';const groups=[...new Map(channels.map(c=>[c.linkedid,c])).values()];return `<section class="card quick-card"><div class="card-header"><h2 class="card-title">Chiamate in corso</h2>${badge(groups.length+' conversazioni','green')}</div><div class="live-list">${groups.map(c=>`<div class="live-call"><div class="call-direction">${icon('phone')}</div><div><strong>${esc(person(c.source))} → ${esc(person(c.destination))}</strong><p>${esc(c.channel)}</p></div>${badge(c.state,'green')}<button class="btn btn-danger" data-action="hangup" data-channel="${esc(c.channel)}">Chiudi</button></div>`).join('')}</div></section>`;}
function extensionPage(){const filtered=data.state.extensions.filter(e=>`${e.name} ${e.number}`.toLowerCase().includes(query.toLowerCase()));return head('LE PERSONE DIETRO OGNI NUMERO','Un interno per ognuno.','Numeri, persone e stato di registrazione, in un unico posto.',btn('provision','Credenziali','key','secondary')+btn('extension-new','Nuovo interno','plus'))+`<div class="content-toolbar">${searchField('Cerca un interno...')}<span class="mini-stats">${filtered.length} interni</span></div><div class="extensions-cards">${filtered.map(e=>`<section class="card extension-card"><div class="ext-top"><div class="extension-number">${esc(e.number)}</div>${status(e)}</div><h3>${esc(e.name)}</h3><p>Interno ${esc(e.number)}</p><div class="ext-bottom"><span class="ext-detail">${icon('users')} ${e.enabled?'Abilitato':'Disabilitato'}</span><div class="row-actions">${isAdmin()?`<button class="icon-btn" data-action="extension-edit" data-id="${esc(e.id)}" aria-label="Modifica interno ${esc(e.number)}">${icon('edit')}</button><button class="icon-btn" data-action="extension-delete" data-id="${esc(e.id)}" aria-label="Elimina interno ${esc(e.number)}">${icon('trash')}</button>`:''}</div></div><div class="ext-footer">${isAdmin()?`<button class="btn btn-secondary" data-action="dial" data-target="${esc(e.number)}">${icon('phone')} Chiama</button>`:''}<span class="muted">${online(e)?'Pronto a ricevere':'In attesa di registrazione'}</span></div></section>`).join('')}</div>${!filtered.length?empty('users','Nessun interno trovato','Prova un’altra ricerca o aggiungi un nuovo interno.','extension-new','Aggiungi interno'):''}<div class="callout">${icon('info')} Apri le credenziali per registrare un interno. Il suo stato si aggiorna automaticamente quando si collega al centralino.</div>`;}
function contactPage(){const contacts=data.state.contacts.filter(c=>`${c.name} ${c.company} ${c.phone} ${c.email}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name,'it'));return head('I TUOI CONTATTI, VICINI','Una rubrica che ti conosce.','Nomi, numeri e relazioni. Tutto a portata di chiamata.',btn('contact-import','Importa interni','users','secondary')+btn('contact-new','Nuovo contatto','plus'))+`<div class="content-toolbar contact-toolbar">${searchField('Cerca nella rubrica...')}<div class="rubrica-export"><label class="screen-reader-only" for="export-format">Formato di esportazione</label><select id="export-format">${EXPORT_OPTIONS.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select>${btn('contact-export','Esporta','download','secondary')}</div><span class="mini-stats">${contacts.length} contatti</span></div><section class="card full-table">${contacts.length?`<div class="table-scroll"><table class="data-table contact-table"><thead><tr><th>CONTATTO</th><th>NUMERO</th><th>EMAIL</th><th><span class="screen-reader-only">Azioni</span></th></tr></thead><tbody>${contacts.map(c=>`<tr><td class="contact-person"><div class="call-person"><div class="contact-avatar">${esc(initials(c.name))}</div><div><strong>${esc(c.name)}</strong><small>${esc(c.company||'Contatto personale')}</small></div></div></td><td class="contact-number">${esc(c.phone)}</td><td class="contact-email">${esc(c.email||'—')}</td><td class="contact-actions"><div class="row-actions"><button class="icon-btn" data-action="dial" data-target="${esc(c.phone)}" aria-label="Chiama ${esc(c.name)}">${icon('phone')}</button><button class="icon-btn" data-action="contact-edit" data-id="${esc(c.id)}" aria-label="Modifica ${esc(c.name)}">${icon('edit')}</button><button class="icon-btn" data-action="contact-delete" data-id="${esc(c.id)}" aria-label="Elimina ${esc(c.name)}">${icon('trash')}</button></div></td></tr>`).join('')}</tbody></table></div>`:empty('contacts','La prossima conversazione inizia qui.','Aggiungi il tuo primo contatto per trovarlo subito.','contact-new','Nuovo contatto')}<div class="table-bottom"><span>${mode==='demo'?'Esempi modificabili':'Rubrica condivisa locale'}</span><span>Fino a 2.000 contatti</span></div></section>`;}
function field(label,name,value='',type='text',extra='',help=''){return `<div class="field"><label for="f-${name}">${esc(label)}</label><input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>${help?`<small>${help}</small>`:''}</div>`;}
function selectField(label,name,options,value,help=''){return `<div class="field"><label for="f-${name}">${esc(label)}</label><select id="f-${name}" name="${name}">${options.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(value)?'selected':''}>${esc(t)}</option>`).join('')}</select>${help?`<small>${help}</small>`:''}</div>`;}
function toggle(label,help,name,checked){return `<label class="toggle-row"><span><strong>${esc(label)}</strong><p>${esc(help)}</p></span><input class="switch" type="checkbox" name="${name}" aria-label="${esc(label)}" ${checked?'checked':''}></label>`;}
function routingPage(){const r=data.state.routing;return head('LE CHIAMATE, NEL POSTO GIUSTO','Ogni chiamata trova la sua strada.','Un flusso semplice: linea, orari, persone e segreteria.')+`<div class="config-grid"><div><form id="routing-form" class="card form-card"><h2>Gruppo di squillo</h2><p class="help">Gli interni selezionati squillano contemporaneamente. Il primo che risponde riceve la chiamata.</p><div class="check-list">${data.state.extensions.filter(e=>e.enabled).map(e=>`<label><input type="checkbox" name="members" value="${esc(e.number)}" ${r.members.includes(e.number)?'checked':''}><span class="number-tag">${esc(e.number)}</span> ${esc(e.name)}</label>`).join('')}</div>${field('Tempo di squillo (secondi)','timeout',r.timeout,'number','min="10" max="90" required')}<h2>Orari dell’ufficio</h2>${toggle('Rispetta gli orari di apertura','Fuori orario, passa alla segreteria o chiudi la chiamata.','schedule',r.schedule)}<div class="day-picker">${[['mon','Lun'],['tue','Mar'],['wed','Mer'],['thu','Gio'],['fri','Ven'],['sat','Sab'],['sun','Dom']].map(([v,l])=>`<label><input type="checkbox" name="days" value="${v}" ${r.days.includes(v)?'checked':''}><span>${l}</span></label>`).join('')}</div><div class="form-grid">${field('Apertura','open',r.open,'time','required')}${field('Chiusura','close',r.close,'time','required')}</div><p class="note-inline">Fuso orario Europe/Rome. L’ora legale viene gestita dal sistema. Un intervallo al giorno, uguale per i giorni selezionati.</p><h2 class="section-gap">Quando non risponde nessuno</h2>${toggle('Segreteria telefonica','Raccoglie i messaggi dopo lo squillo o a ufficio chiuso.','voicemail',r.voicemail)}${selectField('Casella dell’interno','mailbox',data.state.extensions.filter(e=>e.enabled).map(e=>[e.number,`${e.number} · ${e.name}`]),r.mailbox,'Ascolta i messaggi dal telefono componendo <strong>*97</strong> e il PIN della casella.')}<div class="form-footer"><button class="btn btn-primary" type="submit">${icon('save')} Salva flusso</button></div></form></div><aside class="config-side"><section class="card"><div class="card-header"><h2 class="card-title">Il percorso della chiamata</h2></div><div class="route-flow">${[['phone','Chiamata in entrata',data.state.trunk.enabled?data.state.trunk.number:'Dalla linea del tuo operatore'],['clock','Verifica degli orari',r.schedule?`${r.open} – ${r.close} · Europe/Rome`:'Ufficio sempre aperto'],['users','Squillano i tuoi interni',r.members.map(n=>`${n} · ${person(n)}`).join(', ')+` · ${r.timeout} secondi`],['voicemail',r.voicemail?'Un messaggio, nessuna occasione persa':'Fine della chiamata',r.voicemail?`Segreteria dell’interno ${r.mailbox}`:'Nessuna registrazione di messaggi']].map(([i,t,p])=>`<div class="route-step"><div class="route-icon">${icon(i)}</div><div><strong>${esc(t)}</strong><p>${esc(p)}</p></div></div>`).join('')}</div></section><div class="callout">Il flusso entra in funzione dopo aver configurato la linea SIP e applicato le modifiche ad Asterisk.</div></aside></div>`;}

function settingsPage(){const s=data.state;return head('UNA BASE SOLIDA, OGNI GIORNO','Il tuo centralino, come vuoi tu.','Configura la linea e mantieni il controllo dei tuoi dati.')+`<div class="config-grid"><div><form id="settings-form" class="card form-card"><h2>Il tuo workspace</h2><p class="help">Un nome familiare e una conservazione dei dati adatta al tuo ufficio.</p><div class="form-grid">${field('Nome dell’ufficio','company',s.settings.company,'text','maxlength="80" required')}${selectField('Conserva il registro per','retentionDays',[[30,'30 giorni'],[90,'90 giorni'],[180,'180 giorni'],[365,'365 giorni']],s.settings.retentionDays)}</div>${field('Indirizzo del centralino per gli interni','pbxHost',s.settings.pbxHost||'','text','placeholder="centralino.example.com" maxlength="253" autocapitalize="none" spellcheck="false"','IP o nome del server raggiungibile dagli interni, senza protocollo o porta. La telefonia usa UDP ${data.ports?.sip||5060} (porta scelta nel file .env). Questo campo aggiorna la guida e le credenziali, senza modificare rete o firewall.')}<div class="form-footer"><button type="submit" class="btn btn-primary">${icon('save')} Salva preferenze</button></div></form><form id="trunk-form" class="card form-card"><h2>La tua linea SIP</h2><p class="help">Profilo di base con registrazione SIP UDP. Parametri particolari del provider, NAT e identificazione delle chiamate vanno verificati sull’impianto.</p>${toggle('Abilita la linea esterna','Permette di ricevere e chiamare tramite il tuo operatore.','enabled',s.trunk.enabled)}<div class="form-grid">${field('Server SIP / registrar','host',s.trunk.host,'text','placeholder="sip.operatore.it" maxlength="253"')}${field('Numero della linea','number',s.trunk.number,'tel','placeholder="+3902..." maxlength="20"')}${field('Nome utente SIP','username',s.trunk.username,'text','maxlength="80" autocomplete="off"')}${field('Password SIP','password','','password',`autocomplete="new-password" maxlength="128" placeholder="${s.trunk.hasPassword?'Già impostata · lascia vuoto per mantenerla':'Password fornita dall’operatore'}"`,mode==='demo'?'Nell’anteprima le password non vengono salvate.':'La password non viene restituita dalla normale API di configurazione.')}</div>${toggle('Consenti numeri internazionali','Abilita le destinazioni internazionali con prefisso 00. I numeri +39 sono normalizzati alla forma italiana.','international',s.trunk.international)}<p class="note-inline">Piano base: numeri nazionali 0/3, 112 e interni. Gli altri numeri brevi e speciali richiedono un piano personalizzato. La raggiungibilità del 112 deve essere collaudata con il provider secondo le sue procedure.</p><div class="form-footer"><button type="submit" class="btn btn-primary">${icon('save')} Salva linea</button></div></form><section class="card form-card"><h2>I tuoi dati, sotto controllo</h2><p class="help">Esporta rubrica, configurazione e registro in JSON. L’esportazione non include password, PIN, sessioni o messaggi vocali. Non è un backup completo per il ripristino.</p>${btn('export-data','Esporta i dati','download','secondary')}${mode==='demo'?`<div class="form-footer">${btn('reset-demo','Ripristina esempi','refresh','secondary')}</div>`:''}</section></div><aside class="config-side">${systemCard()}${portsCard()}<section class="card form-card"><h2>Una console protetta</h2><p class="help">Nel servizio locale: password amministratore, sessioni HttpOnly, protezione CSRF e database SQLite. Le credenziali telefoniche restano sul server.</p><p class="note-inline">Il pannello parte su 127.0.0.1. Per altri dispositivi, configura un accesso HTTPS tramite VPN o reverse proxy e l’origine consentita.</p></section><section class="card form-card"><h2>Le ultime attività</h2><div class="activity-list">${activityMarkup()}</div></section></aside></div>`;}
function activityMarkup(){return data.audit.length?data.audit.slice(0,12).map(a=>`<div class="activity"><i class="dot"></i><span>${esc(a.action)}${a.actor?' · '+esc(a.actor):''}</span><small>${fmtDate(a.created)} · ${fmtTime(a.created)}</small></div>`).join(''):'<p class="note-inline">Le modifiche e gli accessi compariranno qui.</p>';}
function helpPage(){return head('POCHE COSE, SPIEGATE BENE','Pronto alla prima conversazione.','La console è il punto di controllo. Asterisk gestisce le chiamate.',(mode==='demo'?btn('download-kit','Scarica il progetto','download','primary'):''))+`<div class="help-grid">${[
 ['server','1. Installa il motore locale','Il progetto include un servizio Node.js 24 con SQLite e il generatore per Asterisk 22 LTS. Trovi prerequisiti, comandi e configurazione nel <strong>README.md</strong> del pacchetto.'],
 ['key','2. Crea il tuo accesso','Esegui <code>npm run setup</code> nel terminale del server. Scegli una password di almeno 14 caratteri. L’utente è <code>admin</code>; non ci sono password predefinite. Altri utenti (amministratori o manager) si creano dalla sezione Utenti. Le porte si scelgono nel file <code>.env</code>.'],
 ['users','3. Collega i tuoi interni','In <strong>Interni → Credenziali</strong> trovi numero, utente e password di ogni interno. Imposta l’indirizzo del centralino e la porta <code>${data.ports?.sip||5060} UDP</code> sul dispositivo che vuoi usare. Ogni interno ha credenziali proprie.'],
 ['route','4. Scegli come rispondere','Configura gruppo di squillo e orari. La segreteria raccoglie i messaggi quando non risponde nessuno. Ascoltali con <code>*97</code> e il PIN visualizzato nelle credenziali.'],
 ['phone','5. Gestisci le conversazioni','Il pulsante Nuova chiamata fa prima squillare il tuo telefono: rispondi per collegarti al destinatario. Dal telefono, usa <code>##</code> per trasferimento diretto o <code>*2</code> per trasferimento con consultazione, poi componi l’interno.'],
 ['shield','6. Verifica prima dell’uso','Controlla audio in entrambe le direzioni, DTMF, trasferimenti, chiamate entranti e uscenti, orari, segreteria e riavvio. Il kit include un piano di collaudo: l’anteprima non verifica il tuo impianto.']
 ].map(([i,t,p])=>`<section class="card">${icon(i)}<h3>${t}</h3><p>${p}</p></section>`).join('')}</div><div class="callout">${mode==='demo'?'Questa è un’anteprima interattiva con dati di esempio. Le modifiche restano in questo browser e non vengono trasferite automaticamente al server. Le chiamate sono disabilitate.':'La console comunica con il motore locale tramite AMI su loopback. Asterisk deve essere installato e avviato separatamente.'}</div><div class="help-links"><a href="https://docs.asterisk.org/Configuration/Channel-Drivers/SIP/Configuring-res_pjsip/res_pjsip-Configuration-Examples/" target="_blank" rel="noopener noreferrer">Documentazione Asterisk ${icon('external')}</a></div>`;}
function modal(title,subtitle,body,actions='',formId=''){setMenu(false,false);const el=$('#modal');el.setAttribute('aria-labelledby','modal-title');el.innerHTML=`${formId?`<form id="${formId}">`:''}<div class="modal-head"><div><h2 id="modal-title">${esc(title)}</h2>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div><button class="icon-btn" type="button" data-action="close" aria-label="Chiudi">${icon('close')}</button></div><div class="modal-body"><div id="modal-error" class="error" role="alert"></div>${body}</div>${actions?`<div class="modal-actions">${actions}</div>`:''}${formId?'</form>':''}`;if(!el.open)el.showModal();syncScrollLock();}
const cancelBtn = '<button type="button" class="btn btn-secondary" data-action="close">Annulla</button>';
const submitBtn = '<button class="btn btn-primary" type="submit">Salva</button>';
function extensionModal(entry){modal(entry?'Modifica interno':'Nuovo interno','Un numero e un nome: tutto quello che serve.',`<input type="hidden" name="entryId" value="${esc(entry?.id||'')}"><div class="form-grid">${field('Numero interno','number',entry?.number||'','text','inputmode="numeric" pattern="[2-8][0-9]{2,3}" maxlength="4" placeholder="204" required')}${field('Nome','name',entry?.name||'','text','maxlength="80" required')}</div>${toggle('Interno abilitato','Gli interni del gruppo devono rimanere abilitati.','enabled',entry?.enabled??true)}${entry?'':toggle('Aggiungi a contatti','Inserisce anche l’interno in rubrica con il suo nome. Non crea duplicati.','addContact',false)}<p class="note-inline">Le credenziali vengono generate automaticamente. Per disabilitare o rinumerare un interno usato nel flusso, rimuovilo prima dal gruppo e dalla segreteria.</p>`,cancelBtn+submitBtn,'extension-form');}
const EXPORT_OPTIONS = [['vcard','vCard (.vcf)'],['excel','CSV per Excel'],['google','CSV per Google Contatti']];
// Same rule as the server: the same number, whatever the prefix, is one contact.
const phoneKey = value => String(value ?? '').replace(/[\s().-]/g,'').replace(/^00/,'').replace(/^\+/,'');
function contactImportModal(){
 const known=new Set(data.state.contacts.map(c=>phoneKey(c.phone)));
 const rows=data.state.extensions.map(e=>{const present=known.has(phoneKey(e.number));return `<label class="import-row"><input type="checkbox" name="extensions" value="${esc(e.number)}" ${present?'disabled':'checked'}><span class="number-tag">${esc(e.number)}</span><span>${esc(e.name)}${e.enabled?'':' · disabilitato'}${present?' · già in rubrica':''}</span></label>`;}).join('');
 modal('Importa interni in rubrica','Ogni interno diventa un contatto con il suo nome. Quelli già presenti non vengono duplicati.',
  rows?`<div class="import-tools"><button type="button" class="btn btn-secondary" data-action="import-all">Seleziona tutti</button><button type="button" class="btn btn-secondary" data-action="import-none">Deseleziona tutti</button></div><div class="check-list import-list">${rows}</div>`:'<div class="callout">Non ci sono interni da importare.</div>',
  cancelBtn+(rows?'<button class="btn btn-primary" type="submit">Importa</button>':''),'contact-import-form');
}
async function exportContacts(){
 const format=document.getElementById('export-format')?.value||'vcard';
 let response;
 try{response=await fetch('/api/contacts/export?format='+encodeURIComponent(format),{credentials:'same-origin'});}
 catch{toast('Il servizio locale non risponde. Riprova.',true);return;}
 if(!response.ok){toast('Esportazione non riuscita. Verifica di essere amministratore.',true);return;}
 const blob=await response.blob(), name=(response.headers.get('content-disposition')||'').match(/filename="([^"]+)"/)?.[1]||'centralino-rubrica.txt';
 const url=URL.createObjectURL(blob), a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 toast('Rubrica esportata.');
}
function contactModal(entry){modal(entry?'Modifica contatto':'Facciamo spazio a un contatto.','Lo ritroverai in rubrica e nel registro chiamate.',`<input type="hidden" name="entryId" value="${esc(entry?.id||'')}">${field('Nome e cognome / ragione sociale','name',entry?.name||'','text','maxlength="80" required')}${field('Numero di telefono','phone',entry?.phone||'','tel','maxlength="30" required placeholder="02 12345678"')}<div class="form-grid">${field('Azienda','company',entry?.company||'','text','maxlength="80"')}${field('Email','email',entry?.email||'','email','maxlength="120"')}</div>`,cancelBtn+submitBtn,'contact-form');}
function dialModal(target=''){const enabled=data.state.extensions.filter(e=>e.enabled);const ready=mode==='local'&&data.runtime.connected&&data.runtime.snapshotReady&&data.state.appliedRevision===data.state.revision&&enabled.some(online);modal('Una nuova conversazione.','Scegli il telefono di origine, poi il numero da chiamare.',`${mode==='demo'?'<div class="callout">Le chiamate sono disponibili nel servizio locale, dopo il collegamento di Asterisk e dei telefoni.</div>':''}${selectField('Chiama dal tuo interno','source',enabled.map(e=>[e.number,`${e.number} · ${e.name}${online(e)?' · Registrato':''}`]),enabled.find(online)?.number||enabled[0]?.number)}${field('Numero di destinazione','target',target,'tel','class="dial-input" required maxlength="25" autocomplete="off" placeholder="Numero o interno"')}<div class="dial-pad">${['1','2','3','4','5','6','7','8','9','+','0','⌫'].map(n=>`<button type="button" data-action="dial-key" data-value="${n}" aria-label="${n==='⌫'?'Cancella ultima cifra':n}">${n}</button>`).join('')}</div><p class="dial-help">${ready?'Rispondi al tuo telefono: il centralino chiamerà poi il destinatario.':'Per chiamare serve un interno registrato e una configurazione applicata.'}</p>`,cancelBtn+`<button type="submit" class="btn btn-primary" ${!ready?'disabled':''}>${icon('phone')} Avvia chiamata</button>`,'dial-form');}
async function provision(){if(mode==='demo'){modal('Credenziali degli interni','Disponibili sul tuo centralino.',`<p>Le password di interni e segreteria vengono generate durante l’installazione. Apri questa schermata sulla tua installazione per visualizzarle.</p><div class="callout">L’anteprima contiene soltanto dati di esempio.</div>`,`<button class="btn btn-primary" data-action="close">Ho capito</button>`);return;}modal('Credenziali degli interni','Caricamento in corso…','<p>Attendi un momento.</p>');try{const p=await api('provision');modal('Credenziali degli interni','Ogni interno ha un utente e una password propri.',`<div class="callout">Server: <strong>${esc(p.pbxHost||'Da impostare in Impostazioni')}</strong> · ${({udp:`UDP ${esc(p.sipPort||5060)}`,both:`UDP ${esc(p.sipPort||5060)} oppure TLS ${esc(p.tlsPort||5061)}`,tls:`solo TLS ${esc(p.tlsPort||5061)}`})[p.security?.transport||'udp']}${p.security?.srtp&&p.security.srtp!=='off'?` · voce cifrata SRTP (${p.security.srtp==='required'?'obbligatoria':'facoltativa'})`:''}.</div>${p.extensions.map(e=>`<div class="secret-row"><strong>${esc(e.number)} · ${esc(e.name)}</strong><p>Utente: ${esc(e.username)}</p><code>${esc(e.password)}</code><button type="button" class="btn btn-secondary" data-action="copy" data-value="${esc(e.password)}">${icon('copy')} Copia password</button></div>`).join('')}<div class="secret-row"><strong>Segreteria ${esc(p.mailbox)} · PIN</strong><code>${esc(p.pin)}</code></div>`,`<button class="btn btn-primary" data-action="close">Chiudi</button>`);}catch(e){$('#modal').close();toast(e.message,true);}}
function deleteModal(collection,entry){modal('Confermi l’eliminazione?',`${entry.name}${entry.number?' · '+entry.number:''}`,`<p>${collection==='extensions'?'L’interno verrà rimosso dalla configurazione salvata. Prima deve essere escluso dal gruppo di squillo e dalla segreteria.':'Il contatto verrà rimosso dalla rubrica. Il registro delle chiamate verrà conservato.'}</p>`,cancelBtn+`<button class="btn btn-danger" data-action="delete-confirm" data-collection="${collection}" data-id="${esc(entry.id)}">Elimina</button>`);}
async function mutate(path,method,value,revision=data.state.revision){
 stateEpoch++;
 if(mode==='local'){const keptUsers=data.users,keptSec=data.sec;data=await api(path,method,{...value,revision});data.users=keptUsers;data.sec=keptSec;if(path.startsWith('security'))loadSecurity(true);return;}
 const clone=structuredClone(data),s=clone.state;const [collection,entryId]=path.split('/');
 if(['extensions','contacts'].includes(collection)){
  const previous=entryId?s[collection].find(e=>e.id===entryId):null;
  if(entryId&&!previous)throw new Error('Elemento non trovato. Aggiorna la pagina.');
  if(collection==='extensions'){
   if(method!=='DELETE'){
    if(!/^[2-8]\d{2,3}$/.test(value.number))throw new Error('Usa 3 o 4 cifre, iniziando da 2 a 8.');
    if(s.extensions.some(e=>e.number===value.number&&e.id!==entryId))throw new Error('Questo numero interno esiste già.');
    if(method==='POST'&&s.extensions.length>=32)throw new Error('Sono consentiti al massimo 32 interni.');
   }
   if(previous&&(method==='DELETE'||previous.number!==value.number||!value.enabled)&&(s.routing.members.includes(previous.number)||s.routing.mailbox===previous.number))throw new Error('Rimuovi prima questo interno dal gruppo e dalla segreteria.');
  }else if(method!=='DELETE'){
   value.phone=normalPhone(value.phone);if(!/^\+?\d{2,15}$/.test(value.phone))throw new Error('Inserisci un numero valido, da 2 a 15 cifre.');
   if(method==='POST'&&s.contacts.length>=2000)throw new Error('Limite di 2.000 contatti raggiunto.');
  }
  if(method==='DELETE')s[collection]=s[collection].filter(e=>e.id!==entryId);else{const entry={...value,id:entryId||id()};s[collection]=entryId?s[collection].map(e=>e.id===entryId?entry:e):[...s[collection],entry];}
 }else{
  if(collection==='routing'){if(!value.members.length)throw new Error('Seleziona almeno un interno.');if(!value.days.length)throw new Error('Seleziona almeno un giorno.');if(value.open>=value.close)throw new Error('La chiusura deve seguire l’apertura.');}
  if(collection==='settings'){const host=value.pbxHost||'';if(host&&(host.length>253||!host.split('.').every(p=>/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(p))))throw new Error('Usa un IP o un nome host, senza protocollo o porta.');}
  if(collection==='trunk'){if(value.enabled&&(!value.host||!value.username||!value.number))throw new Error('Completa server, utente e numero della linea.');delete value.password;value.hasPassword=false;}
  s[collection]=value;
 }
 s.revision++;clone.audit.unshift({created:new Date().toISOString(),action:collection==='contacts'?'Rubrica aggiornata':collection==='extensions'?'Interni aggiornati':'Configurazione '+collection+' salvata'});clone.audit=clone.audit.slice(0,50);data=clone;persist();
}
async function saveForm(form){const formId=form.getAttribute('id'),values=new FormData(form),sent=[...values.entries()],revision=drafts.get(formId)?.revision??formBaselines.get(form)?.revision??data?.state?.revision;let v=Object.fromEntries(values),path,method='PUT';
 // A control named "id" overrides form.id in browsers. Always read the attribute.
 if(formId==='extension-form'){const entryId=v.entryId;delete v.entryId;v.enabled=values.has('enabled');if(!entryId)v.addContact=values.has('addContact');path='extensions'+(entryId?'/'+encodeURIComponent(entryId):'');method=entryId?'PUT':'POST';}
 if(formId==='contact-form'){const entryId=v.entryId;delete v.entryId;path='contacts'+(entryId?'/'+encodeURIComponent(entryId):'');method=entryId?'PUT':'POST';}
 if(formId==='contact-import-form'){await mutate('contacts/import','POST',{extensions:values.getAll('extensions')});const r=data.importResult||{added:0,skipped:0};delete data.importResult;$('#modal').close();render();toast(`Importati ${r.added} contatti${r.skipped?`, ${r.skipped} già in rubrica`:''}.`);return;}
 if(formId==='routing-form'){path='routing';v={...v,members:values.getAll('members'),days:values.getAll('days'),timeout:Number(v.timeout),schedule:values.has('schedule'),voicemail:values.has('voicemail'),timezone:'Europe/Rome'};}
 if(formId==='settings-form'){path='settings';v.retentionDays=Number(v.retentionDays);}
 if(formId==='security-form'){path='security';}
 if(formId==='trunk-form'){path='trunk';v.enabled=values.has('enabled');v.international=values.has('international');}
 if(formId==='user-form'){
   const entryId=v.entryId;
   if(entryId){await api('users/'+encodeURIComponent(entryId),'PUT',{displayName:v.displayName,role:v.role,enabled:values.has('enabled')});await loadUsers(true);$('#modal').close();render();toast('Utente aggiornato.');return;}
   const r=await api('users','POST',{username:v.username,displayName:v.displayName,role:v.role,password:v.password||undefined});await loadUsers(true);secretModal('Utente creato','Consegna queste credenziali di persona: la password è mostrata una sola volta e andrà cambiata al primo accesso.',r.user,r.password,r.mfa);render();return;}
  if(formId==='password-form'){
   if(v.password!==v.confirm)throw new Error('Le due password non coincidono.');
   await api('account/password','POST',{current:v.current,password:v.password});
   if(forcedUser){forcedUser=null;await enter();toast('Password aggiornata.');return;}
   form.reset();toast('Password aggiornata. Le altre sessioni sono state chiuse.');return;}
  if(formId==='mfa-start-form'){const r=await api('account/mfa/start','POST',{password:v.password});mfaConfirmModal(r);return;}
  if(formId==='mfa-confirm-form'){const r=await api('account/mfa/confirm','POST',{otp:v.otp});recoveryModal(r.recovery);return;}
  if(formId==='mfa-disable-form'){await api('account/mfa/disable','POST',{password:v.password,otp:v.otp});$('#modal').close();data=await api('state');render();toast('Verifica in due passaggi disattivata.');return;}
  if(formId==='intrusion-form'){await api('intrusion/policy','PUT',{enabled:v.enabled==='yes',maxFailures:Number(v.maxFailures),windowMinutes:Number(v.windowMinutes),banMinutes:Number(v.banMinutes),allow:v.allow});toast('Regole salvate.');await loadSecurity(true);render();return;}
  if(formId==='ban-form'){await api('intrusion/bans','POST',{ip:v.ip,minutes:Number(v.minutes)});$('#modal').close();toast('Indirizzo bloccato.');await loadSecurity(true);render();return;}
  if(formId==='cert-generate-form'){await mutate('security/certificate/generate','POST',{hosts:v.hosts});$('#modal').close();render();toast('Certificato generato. Applica le modifiche e riavvia Asterisk.');return;}
  if(formId==='cert-upload-form'){await mutate('security/certificate','POST',{certificate:v.certificate,key:v.key});$('#modal').close();render();toast('Certificato installato.');return;}
  if(formId==='dial-form'){const r=await api('call','POST',v);$('#modal').close();toast(r.message);return;}
 if(!path)throw new Error('Modulo non riconosciuto. Ricarica la pagina e riprova.');
 await mutate(path,method,v,revision);
 // Our successful write may rebase other drafts from the same revision. A
 // concurrent session's revision is never adopted silently for an edited form.
 for(const draft of drafts.values())if(draft.revision===revision)draft.revision=data.state.revision;
 if(editableForm(form)){
  const latest=form.isConnected?formValues(form):drafts.get(formId)?.values||sent;
  if(signature(latest)!==signature(sent))drafts.set(formId,{values:latest,revision:data.state.revision});
  else drafts.delete(formId);
  formBaselines.delete(form);
  formMessages.set(formId,{text:drafts.has(formId)?'Modifiche salvate. Altre modifiche da salvare.':'Modifiche salvate.'});
 }
 if($('#modal').open&&$('#modal').contains(form))$('#modal').close();render();toast(mode==='demo'?'Salvato nell’anteprima di questo browser.':'Modifiche salvate.');
}
const submitting=new WeakSet();
document.addEventListener('submit',async event=>{
 const form=event.target;if(!(form instanceof HTMLFormElement))return;event.preventDefault();if(submitting.has(form))return;
 const formId=form.getAttribute('id'),isLogin=formId==='login-form';
 if(writing&&!isLogin){formMessages.set(formId,{text:'Attendi il salvataggio in corso, poi riprova.',error:true});formMessage(form);toast('Attendi il salvataggio in corso, poi riprova.',true);return;}
 rememberPage();submitting.add(form);if(!isLogin)writing=true;
 const button=form.querySelector('[type="submit"]'),label=button?.innerHTML;if(button){button.disabled=true;button.textContent=isLogin?'Accesso in corso…':'Salvataggio in corso…';}form.setAttribute('aria-busy','true');
 try{if(isLogin){const values=Object.fromEntries(new FormData(form));await api('login','POST',values);await enter();return;}await saveForm(form);}
 catch(e){if(editableForm(form)){formMessages.set(formId,{text:e.message,error:true,conflict:e.status===409});formMessage(form);}const inline=$('#modal')?.open?$('#modal-error'):form.querySelector('.error');if(inline)inline.textContent=e.message;else toast(e.message,true);}
 finally{submitting.delete(form);if(!isLogin)writing=false;form.removeAttribute('aria-busy');if(button&&button.isConnected){button.disabled=false;button.innerHTML=label;}}
});
function download(name,text,type='application/json'){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function csvCell(value){const text=String(value);return '"'+(/^[\s\x00-\x1f]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text)?"'"+text:text).replaceAll('"','""')+'"';}
function exportCalls(){const rows=[['Data UTC','Origine','Destinazione','Durata secondi','Esito','Direzione'],...data.calls.map(c=>[c.started,c.source,c.destination,c.duration,c.disposition,c.direction])];download('centralino-chiamate.csv','\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');}
function searchModal(){modal('Trova la prossima connessione.','Cerca un contatto o un interno.',`<div class="input-wrap">${icon('search')}<input id="global-search" type="search" placeholder="Nome, numero, azienda..." aria-label="Cerca contatti e interni" autofocus></div><div class="search-results" id="search-results"></div>`);updateSearch('');$('#global-search').focus();}
function updateSearch(value){const q=value.toLowerCase();const items=[...data.state.extensions.map(e=>({...e,type:'extension'})),...data.state.contacts.map(c=>({...c,type:'contact'}))].filter(x=>`${x.name} ${x.number||x.phone} ${x.company||''}`.toLowerCase().includes(q)).slice(0,10);$('#search-results').innerHTML=items.length?items.map(x=>`<button class="search-result" data-action="${x.type==='extension'?'extension-edit':'contact-edit'}" data-id="${esc(x.id)}">${icon(x.type==='extension'?'users':'contacts')}<div><strong>${esc(x.name)}</strong><small>${esc(x.number||x.phone)} · ${x.type==='extension'?'Interno':'Rubrica'}</small></div></button>`).join(''):'<p class="note-inline">Nessun risultato. Prova un altro nome o numero.</p>';}
document.addEventListener('input',event=>{if(event.target.id==='list-search'){query=event.target.value;render();}if(event.target.id==='global-search')updateSearch(event.target.value);});
document.addEventListener('change',event=>{if(event.target.id==='chart-period'){period=event.target.value;render();}
 const picker=event.target.closest?.('.file-fill');
 if(picker&&picker.files?.[0]){const file=picker.files[0],target=document.getElementById(picker.dataset.fill);if(file.size>65536){toast('File troppo grande.',true);picker.value='';return;}file.text().then(text=>{if(target)target.value=text;picker.value='';}).catch(()=>toast('Impossibile leggere il file.',true));}
});
document.addEventListener('click',async event=>{
 const el=event.target.closest('[data-action]');if(!el||el.disabled)return;const a=el.dataset.action;
 try{
  if(a==='form-reload'){if(writing)return;const next=await api('state');stateEpoch++;data=next;const form=document.getElementById(el.dataset.form);if(form)formBaselines.delete(form);drafts.delete(el.dataset.form);formMessages.delete(el.dataset.form);render();return;}
  if(a==='retry'){location.reload();return;}
  if(a==='close'){$('#modal').close();return;}
  if(a==='menu'){setMenu(!menuOpen);return;}
  if(a==='menu-close'){setMenu(false);return;}
  if(a==='search'){searchModal();return;}
  if(a==='extension-new'){extensionModal();return;}
  if(a==='contact-new'){contactModal();return;}
  if(a==='extension-edit'){extensionModal(data.state.extensions.find(e=>e.id===el.dataset.id));return;}
  if(a==='contact-import'){if(mode!=='local'){toast('Disponibile nel servizio locale.',true);return;}contactImportModal();return;}
  if(a==='import-all'){document.querySelectorAll('.import-list input:not(:disabled)').forEach(i=>{i.checked=true;});return;}
  if(a==='import-none'){document.querySelectorAll('.import-list input').forEach(i=>{i.checked=false;});return;}
  if(a==='contact-export'){if(mode!=='local'){toast('Disponibile nel servizio locale.',true);return;}exportContacts();return;}
  if(a==='contact-edit'){contactModal(data.state.contacts.find(e=>e.id===el.dataset.id));return;}
  if(a==='extension-delete'||a==='contact-delete'){const collection=a==='extension-delete'?'extensions':'contacts';deleteModal(collection,data.state[collection].find(e=>e.id===el.dataset.id));return;}
  if(a==='delete-confirm'){el.disabled=true;await mutate(el.dataset.collection+'/'+el.dataset.id,'DELETE',{});$('#modal').close();render();toast('Elemento eliminato.');return;}
  if(a==='dial'){dialModal(el.dataset.target||'');return;}
  if(a==='dial-key'){const input=$('#f-target');input.value=el.dataset.value==='⌫'?input.value.slice(0,-1):(input.value+el.dataset.value).slice(0,25);return;}
  if(a==='routing-open'){location.hash='routing';return;}
  if(a==='call-filter'){callFilter=el.dataset.value;render();return;}
  if(a==='provision'){await provision();return;}
  if(a==='copy'){try{await navigator.clipboard.writeText(el.dataset.value);toast('Copiato.');}catch{toast('Copia manualmente il valore: gli appunti non sono disponibili.',true);}return;}
  if(a==='export-calls'){exportCalls();return;}
  if(a==='export-data'){const backup=mode==='local'?await api('backup'):{format:'centralino-preview-v1',created:new Date().toISOString(),state:data.state,calls:data.calls};download('centralino-dati.json',JSON.stringify(backup,null,2));toast('Esportazione preparata, senza password.');return;}
  if(a==='download-kit'){const link=document.createElement('a');link.href='/downloads/centralino-kit.zip';link.download='centralino-kit.zip';document.body.append(link);link.click();link.remove();return;}
  if(a==='refresh'){if(writing)return;rememberPage();const epoch=++stateEpoch;if(mode==='local'){const next=await api('state');if(epoch!==stateEpoch||!data)return;data=next;}pollError=false;render();toast(mode==='demo'?'Anteprima aggiornata. Nessun dispositivo fisico collegato.':'Dati aggiornati.');return;}
  if(a==='activity'){modal('Le ultime attività','Modifiche e accessi al centralino.',`<div class="activity-list">${activityMarkup()}</div>`);return;}
  if(a==='about'){modal('La console, prima del collegamento.','Anteprima privata · versione 0.6.6',`<p>Questa versione online ti permette di esplorare le funzioni e modificare i dati di esempio. Le chiamate e le verifiche SIP funzionano nel servizio locale incluso nel progetto.</p><div class="callout">Le modifiche restano in questo browser. Non passano automaticamente alla tua installazione del centralino.</div>`,`<button class="btn btn-primary" data-action="close">Chiaro</button>`);return;}
  if(a==='reset-demo'){modal('Ripartiamo dagli esempi?','Le modifiche di questo browser verranno eliminate.','<p>Verranno ripristinati interni, contatti, registro e impostazioni dimostrative.</p>',cancelBtn+'<button class="btn btn-danger" data-action="reset-confirm">Ripristina</button>');return;}
  if(a==='reset-confirm'){data=example();persist();$('#modal').close();render();toast('Dati di esempio ripristinati.');return;}
  if(a==='apply'){el.disabled=true;data=await api('apply','POST',{revision:data.state.revision});render();toast('Configurazione ricaricata. Verifica gli stati e completa il collaudo telefonico.');return;}
  if(a==='hangup'){modal('Terminare questa chiamata?','L’operazione interrompe la conversazione in corso.','<p>Conferma soltanto se vuoi chiudere la chiamata selezionata.</p>',cancelBtn+`<button class="btn btn-danger" data-action="hangup-confirm" data-channel="${esc(el.dataset.channel)}">Termina chiamata</button>`);return;}
  if(a==='hangup-confirm'){el.disabled=true;await api('hangup','POST',{channel:el.dataset.channel});$('#modal').close();data=await api('state');render();toast('Richiesta di chiusura inviata.');return;}
  if(a==='sec-refresh'){await loadSecurity(true);return;}
  if(a==='cert-source'){const value=el.dataset.value,cfg=data.state.security;if(value===cfg.certSource)return;el.disabled=true;await mutate('security','PUT',{transport:cfg.transport,srtp:cfg.srtp,certSource:value});await loadSecurity(true);render();toast(value==='npm'?'Origine impostata: automatica, da Nginx Proxy Manager.':'Origine impostata: manuale. Genera o carica il certificato.');return;}
  if(a==='intrusion-ban'){banModal();return;}
  if(a==='intrusion-unban'){el.disabled=true;await api('intrusion/bans/'+el.dataset.id+'/unban','POST',{});toast('Indirizzo sbloccato.');await loadSecurity(true);render();return;}
  if(a==='import-install'){el.disabled=true;await mutate('import/install','POST',{});toast('Certificato installato. Riavvia Asterisk per usarlo.');await loadSecurity(true);render();return;}
  if(a==='cert-generate'){certGenModal();return;}
  if(a==='cert-upload'){certUploadModal();return;}
  if(a==='cert-remove'){certRemoveModal();return;}
  if(a==='cert-remove-confirm'){el.disabled=true;await mutate('security/certificate','DELETE',{});$('#modal').close();render();toast('Certificato rimosso.');return;}
  if(a==='cert-download'){const r=await api('security/certificate');download('centralino-certificato.crt',r.pem,'application/x-x509-ca-cert');toast('Certificato scaricato. Installalo sui telefoni che verificano il server.');return;}
  if(a==='user-new'){userModal();return;}
  if(a==='user-edit'){userModal(data.users.find(u=>u.id===el.dataset.id));return;}
  if(a==='user-password'||a==='user-mfa-reset'||a==='user-delete'){const u=data.users.find(x=>x.id===el.dataset.id);userConfirm(a,u);return;}
  if(a==='user-confirm'){el.disabled=true;await userAction(el.dataset.kind,el.dataset.id);return;}
  if(a==='2fa-start'){mfaStartModal();return;}
  if(a==='2fa-disable'){mfaDisableModal();return;}
  if(a==='2fa-done'){$('#modal').close();data=await api('state');render();return;}
  if(a==='logout-forced'){await api('logout','POST',{});forcedUser=null;loginPage();return;}
  if(a==='logout'){await api('logout','POST',{});clearInterval(init.timer);data=null;csrf='';loginPage();return;}
 }catch(e){const error=$('#modal').open?$('#modal-error'):null;if(error)error.textContent=e.message;else toast(e.message,true);if(el.isConnected)el.disabled=false;}
});
$('#modal').addEventListener('click',event=>{if(event.target===$('#modal')){const r=event.target.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();}});
$('#modal').addEventListener('close',()=>{$('#modal').innerHTML='';syncScrollLock();});
document.addEventListener('click',event=>{if(menuOpen&&event.target.closest('#sidebar a[href^="#"]')){setMenu(false,false);$('#page-title')?.focus({preventScroll:true});}});
document.addEventListener('keydown',event=>{
 if(!menuOpen)return;
 if(event.key==='Escape'){event.preventDefault();setMenu(false);return;}
 if(event.key==='Tab'){
  const items=[...$('#sidebar').querySelectorAll('a[href],button:not([disabled]),[tabindex="0"]')],first=items[0],last=items.at(-1),active=document.activeElement;
  if(event.shiftKey&&(active===first||!$('#sidebar').contains(active))){event.preventDefault();last?.focus();}
  else if(!event.shiftKey&&(active===last||!$('#sidebar').contains(active))){event.preventDefault();first?.focus();}
 }
});
document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'&&data&&isAdmin()){event.preventDefault();searchModal();}});
function portsCard(){const p=data.ports||{sip:5060,rtpStart:10000,rtpEnd:10199};return `<section class="card form-card"><h2>Porte di rete</h2><p class="help">Si scelgono nel file <code>.env</code> del server e non si cambiano da qui. Apri le stesse porte nel firewall.</p><div class="system-list"><div class="system-item"><div class="system-info"><strong>SIP · telefoni</strong><p>UDP ${esc(p.sip)}</p></div></div><div class="system-item"><div class="system-info"><strong>SIP cifrato · TLS</strong><p>TCP ${esc(p.tls||5061)}</p></div></div><div class="system-item"><div class="system-info"><strong>Audio · RTP</strong><p>UDP ${esc(p.rtpStart)}–${esc(p.rtpEnd)}</p></div></div></div></section>`;}
const transportLabels = { udp:'Solo UDP · nessuna cifratura', both:'UDP + TLS · per migrare un telefono alla volta', tls:'Solo TLS · massima protezione' };
const srtpLabels = { off:'Disattivata', optional:'Facoltativa · cifra se il telefono la supporta', required:'Obbligatoria · senza cifratura la chiamata non parte' };
const fmtDay = date => new Intl.DateTimeFormat('it-IT',{day:'2-digit',month:'short',year:'numeric',timeZone:'Europe/Rome'}).format(new Date(date));
// Sicurezza: tutte le schede condividono la stessa struttura (titolo, descrizione, corpo) e le stesse spaziature.
function secBlock({title,help='',body,action='',form='',wide=false}){
 const cls=`card sec${wide?' sec-wide':''}`;
 const open=form?`<form id="${form}" class="${cls}">`:`<section class="${cls}">`;
 const head=`<div class="sec-head"><div><h2>${title}</h2>${help?`<p class="help">${help}</p>`:''}</div>${action?`<div class="sec-action">${action}</div>`:''}</div>`;
 return `${open}${head}<div class="sec-body">${body}</div>${form?'</form>':'</section>'}`;
}
function secTiles(items){return `<div class="sec-tiles">${items.map(([label,value,tone])=>`<div class="sec-tile${tone?' '+tone:''}"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div>`;}
function secRows(rows){return `<div class="sec-list">${rows.map(([title,badgeHtml])=>`<div class="sec-row"><div class="sec-info"><strong>${title}</strong></div>${badgeHtml||''}</div>`).join('')}</div>`;}
function certSummary(x,rows=[]){
 const left=x.daysLeft,state=left<0?badge('Scaduto','amber','info'):left<30?badge(`Scade tra ${left} giorni`,'amber','clock'):badge(`Valido ancora ${left} giorni`,'green','check');
 const all=[['Intestato a',esc(x.subject)],['Indirizzi validi',x.names.length?x.names.map(esc).join('<br>'):'Nessun SAN'],['Validità',`${fmtDay(x.validFrom)} → ${fmtDay(x.validTo)}<br>${state}`],...rows];
 return `<dl class="cert-summary">${all.map(([t,d])=>`<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
}
const fmtDateTime = date => new Intl.DateTimeFormat('it-IT',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Rome'}).format(new Date(date));
function certificateBody(sec){
 const cfg=data.state.security,c=sec.certificate,imp=sec.import||{},auto=cfg.certSource==='npm',ready=!!(c&&!c.error);
 const seg=`<div class="segmented" role="group" aria-label="Chi gestisce il certificato">`+
  `<button type="button" class="seg-btn" data-action="cert-source" data-value="npm" aria-pressed="${auto}" ${imp.enabled?'':'disabled'}>Automatica · Nginx Proxy Manager</button>`+
  `<button type="button" class="seg-btn" data-action="cert-source" data-value="manual" aria-pressed="${!auto}">Manuale · genera o carica</button></div>`;
 const parts=[seg,`<p class="help sec-note">${auto?'Il certificato di Nginx Proxy Manager viene copiato dal servizio certsync e aggiornato da solo. Generazione e caricamento manuali sono disattivati.':'Generi o carichi tu il certificato. Il servizio certsync non interviene e non sostituisce quello in uso.'}</p>`];
 if(!imp.enabled)parts.push(`<div class="callout">${imp.error?'Automatica non disponibile: '+esc(imp.error):'Automatica non disponibile: il servizio certsync non ha ancora scritto il suo stato nella cartella dati (<code>import/status.json</code>). Se è attivo, controlla con <code>docker compose logs certsync</code>. Il profilo richiesto nel file <code>.env</code> è <code>certs</code>.'}</div>`);
 if(sec.restartNeeded)parts.push(`<div class="callout red">Il certificato installato è più recente di quello in uso: riavvia Asterisk (<code>docker compose restart pbx</code>) perché i telefoni lo ricevano.</div>`);
 if(auto){
  if(imp.enabled){
   if(imp.error)parts.push(`<div class="callout red">${esc(imp.error)}</div>`);
   if(imp.stale)parts.push(`<div class="callout">L’ultima verifica del certificato di Nginx Proxy Manager non è recente: controlla che il servizio certsync sia in esecuzione.</div>`);
   if(imp.info){
    const i=imp.info;
    const action=i.matches?badge('Già in uso','green','check'):i.newer?btn('import-install','Installa questo certificato','download','primary'):badge('Più vecchio di quello in uso','amber','info');
    parts.push(certSummary(i,[['Ultima verifica',imp.checkedAt?fmtDateTime(imp.checkedAt):'—']]));
    parts.push(`<div class="btn-row">${action}${ready?btn('cert-download','Scarica per i telefoni','download','secondary'):''}</div>`);
   }else parts.push(`<div class="callout">In attesa della prima copia dal servizio certsync.</div>`);
  }
 }else{
  if(c?.error)parts.push(`<div class="callout red">${esc(c.error)}</div>`);
  else if(!c)parts.push(`<div class="callout">Nessun certificato installato.</div>`);
  else{
   parts.push(`<p class="help sec-note">${c.selfSigned?'Autofirmato: i telefoni devono fidarsi manualmente (scarica il certificato e installalo) oppure disattivare la verifica.':'Emesso da '+esc(c.issuer)+'.'}</p>`);
   parts.push(certSummary(c,[['Chiave',esc(c.keyType)+(c.keyMatches?'':' · <strong>non corrisponde</strong>')],['Impronta SHA-256',`<span class="fp">${esc(c.fingerprint.match(/.{1,2}/g).join(':').toUpperCase())}</span>`]]));
  }
  parts.push(`<div class="btn-row">${btn('cert-generate','Genera autofirmato','key','secondary')}${btn('cert-upload','Carica il tuo','download','secondary')}${ready?btn('cert-download','Scarica per i telefoni','download','secondary'):''}${c&&cfg.transport==='udp'?btn('cert-remove','Rimuovi','trash','secondary'):''}</div>`);
 }
 return parts.join('');
}
function securityPageBase(extraTiles=[]){
 const head0=head('CIFRATURA','Telefoni e voce, protetti.','TLS cifra la segnalazione (login e numeri chiamati); SRTP cifra l’audio delle conversazioni.');
 const sec=data.sec;
 if(sec===undefined)return head0+'<div class="callout">Un momento…</div>';
 if(sec.error)return head0+`<div class="callout red">${esc(sec.error)}</div><div class="btn-row">${btn('sec-refresh','Riprova','refresh','secondary')}</div>`;
 const cfg=data.state.security,p=data.ports||{sip:5060,tls:5061},active=cfg.transport!=='udp',mismatch=active&&!sec.listening,stale=!active&&sec.listening,c=sec.certificate;
 const valid=!!(c&&!c.error),left=valid?c.daysLeft:null;
 const tiles=[
  ['Segnalazione',cfg.transport==='udp'?'Solo UDP':cfg.transport==='tls'?'Solo TLS':'UDP + TLS',mismatch?'warn':'ok'],
  ['Voce',cfg.srtp==='off'?'Non cifrata':cfg.srtp==='required'?'SRTP obbligatorio':'SRTP facoltativo',cfg.srtp==='off'?'':'ok'],
  ['Certificato',!c?'Assente':c.error?'Non valido':left<0?'Scaduto':`${cfg.certSource==='npm'?'Automatico':'Manuale'} · ${left} giorni`,(!valid||left<30)?'warn':'ok'],
  ...extraTiles,
 ];
 const notices=[
  mismatch?`<div class="callout red">TLS è attivo nelle impostazioni ma Asterisk non ascolta sulla porta ${esc(p.tls)}. Applica le modifiche e poi riavvia Asterisk (<code>docker compose restart pbx</code>): porte e certificati vengono letti all’avvio.</div>`:'',
  stale?`<div class="callout">La porta TLS ${esc(p.tls)} è ancora aperta: riavvia Asterisk (<code>docker compose restart pbx</code>) per chiuderla.</div>`:'',
  active&&data.state.appliedRevision!==data.state.revision?`<div class="callout">Modifiche non ancora applicate: usa “Applica modifiche”, poi riavvia Asterisk se hai cambiato modalità o certificato.</div>`:'',
 ].join('');
 const statusRows=secRows([
  ['SIP · UDP',cfg.transport==='tls'?badge('Spento',''):badge('UDP '+p.sip,'green','check')],
  ['SIP · TLS',active?(sec.listening?badge('TLS '+p.tls+' in ascolto','green','lock'):badge('Non in ascolto','amber','info')):(sec.listening?badge('Ancora in ascolto','amber','info'):badge('Spento',''))],
  ['Voce · SRTP',cfg.srtp==='off'?badge('Non cifrata',''):badge(cfg.srtp==='required'?'Obbligatoria':'Facoltativa','green','shield')],
 ]);
 return head0+notices+secTiles(tiles)+`<div class="sec-grid">`+
  secBlock({form:'security-form',title:'Cifratura SIP e voce',help:'Procedi per gradi: prima “UDP + TLS”, sposta i telefoni uno alla volta, poi passa a “Solo TLS”.',body:
   selectField('Segnalazione SIP','transport',Object.entries(transportLabels),cfg.transport,'“Solo TLS” richiede la linea del provider disattivata: il provider usa UDP.')+
   selectField('Cifratura della voce (SRTP)','srtp',Object.entries(srtpLabels),cfg.srtp,'Richiede TLS: le chiavi SRTP (SDES) viaggiano nella segnalazione. Con “Obbligatoria” i telefoni su UDP non possono chiamare.')+
   `<p class="note-inline">Le chiamate verso il provider restano su UDP/RTP: il centralino decifra e inoltra l’audio. SRTP usa lo schema SDES, supportato dai telefoni da tavolo e dai softphone più comuni.</p><div class="form-footer"><button type="submit" class="btn btn-primary">${icon('save')} Salva cifratura</button></div>`})+
  `<div class="sec-stack">`+
  secBlock({title:'Stato dei servizi',action:btn('sec-refresh','Ricontrolla','refresh','secondary'),body:statusRows})+
  secBlock({title:'Sul telefono',help:'Impostazioni da inserire nell’interno:',body:`<ul class="plain-list"><li>Server: <strong>${esc(data.state.settings.pbxHost||'indirizzo del centralino')}</strong></li><li>Trasporto: <strong>TLS</strong>, porta <strong>${esc(p.tls)}</strong></li><li>Cifratura voce: <strong>SRTP (SDES)</strong></li><li>Certificato: installa quello scaricato o disattiva la verifica del server</li></ul><p class="note-inline">Apri le porte nel firewall: TCP ${esc(p.tls)} per TLS, oltre alle porte RTP già in uso.</p>`})+
  `</div>`+
  secBlock({wide:true,title:'Certificato del server',help:'Un solo certificato è in uso alla volta. Scegli chi lo gestisce: automaticamente da Nginx Proxy Manager, oppure a mano.',body:certificateBody(sec)})+
  `</div>`;
}
function protectionGrid(sec){
 const g=sec.guard,p=g.policy;
 const list=(items,empty,render)=>items.length?`<div class="sec-list">${items.map(render).join('')}</div>`:`<p class="help">${empty}</p>`;
 const banned=list(g.active,'Nessun indirizzo bloccato in questo momento.',b=>`<div class="sec-row"><div class="sec-info"><strong>${esc(b.ip)}</strong><p>${esc(b.reason)}${b.accounts.length?' · interni: '+esc(b.accounts.join(', ')):''}<br>${b.permanent?'Blocco permanente':'Fino al '+esc(fmtDateTime(b.expires))}${b.manual?' · manuale':''}</p></div>${btn('intrusion-unban','Sblocca','refresh','secondary',`data-id="${esc(b.id)}"`)}</div>`);
 const recent=list(g.recent.slice(0,12),'Nessun tentativo fallito di recente.',r=>`<div class="sec-row"><div class="sec-info"><strong>${esc(r.ip)}</strong><p>${esc(fmtDateTime(r.time))} · ${esc(r.kind)}${r.account?' · interno '+esc(r.account):''}</p></div></div>`);
 const history=list(g.history,'Nessun blocco precedente.',b=>`<div class="sec-row"><div class="sec-info"><strong>${esc(b.ip)}</strong><p>${esc(fmtDateTime(b.created))} · ${b.released?'sbloccato':'scaduto'}${b.releasedBy?' da '+esc(b.releasedBy):''}</p></div></div>`);
 const left=secBlock({title:'Protezione accessi',help:'Blocca gli indirizzi che ripetono tentativi di accesso falliti verso gli interni. Il blocco vale per la rete SIP: le chiamate da quell’indirizzo vengono rifiutate.',action:btn('intrusion-ban','Blocca un indirizzo','lock','secondary'),body:
  `<h3 class="sec-sub">Indirizzi bloccati</h3>${banned}<h3 class="sec-sub">Tentativi recenti</h3>${recent}<h3 class="sec-sub">Blocchi precedenti</h3>${history}`});
 const right=secBlock({form:'intrusion-form',title:'Regole di protezione',help:p.enabled?'La protezione è attiva.':'<strong>La protezione è disattivata.</strong>',body:
  selectField('Protezione','enabled',[['yes','Attiva'],['no','Disattivata']],p.enabled?'yes':'no')+
  field('Tentativi falliti consentiti','maxFailures',p.maxFailures,'number','min="3" max="100" required inputmode="numeric"','Dopo questo numero di errori dallo stesso indirizzo, il blocco scatta.')+
  field('Finestra di osservazione (minuti)','windowMinutes',p.windowMinutes,'number','min="1" max="1440" required inputmode="numeric"')+
  field('Durata del blocco (minuti)','banMinutes',p.banMinutes,'number','min="5" max="43200" required inputmode="numeric"','Chi viene bloccato di nuovo nei 30 giorni successivi resta bloccato il doppio, fino a 32 volte la durata.')+
  `<div class="field"><label for="f-allow">Indirizzi sempre consentiti</label><textarea id="f-allow" name="allow" rows="3" spellcheck="false" autocapitalize="none">${esc(p.allow.join('\n'))}</textarea><small>Uno per riga, oppure rete in notazione CIDR (per esempio 192.168.1.0/24). La rete locale e il loopback sono sempre consentiti.</small></div>`+
  `<div class="form-footer"><button type="submit" class="btn btn-primary">${icon('save')} Salva regole</button></div>`});
 return `<div class="sec-grid protection">${left}${right}</div>`;
}
function securityPage(){
 const guarded=!!(data.sec?.guard&&!data.sec.error), c=guarded?data.sec.guard.counts:null;
 return securityPageBase(guarded?[['Protezione',c.active?`${c.active} bloccati`:'Nessun blocco',c.active?'warn':'ok']]:[])+(guarded?protectionGrid(data.sec):'');
}
function banModal(){modal('Blocca un indirizzo','Le chiamate e le registrazioni da quell’indirizzo vengono rifiutate.',`${field('Indirizzo IPv4','ip','','text','required inputmode="decimal" autocomplete="off" autocapitalize="none" placeholder="203.0.113.5"')}${field('Durata (minuti)','minutes','60','number','min="0" max="43200" required inputmode="numeric"','Con 0 minuti il blocco non scade e va tolto a mano.')}`,cancelBtn+'<button class="btn btn-primary" type="submit">Blocca</button>','ban-form');}
function certGenModal(){modal('Genera un certificato','Autofirmato, valido 5 anni, chiave EC P-256.',`${field('Indirizzi del centralino','hosts',data.state.settings.pbxHost||'','text','required maxlength="300" autocapitalize="none" spellcheck="false" placeholder="centralino.example.com 192.168.1.10"','IP o nomi con cui i telefoni raggiungono il server, separati da spazio. Il primo è il nome principale.')}<p class="note-inline">Un nuovo certificato sostituisce quello attuale: i telefoni che si fidavano del vecchio dovranno fidarsi di questo.</p>`,cancelBtn+'<button class="btn btn-primary" type="submit">Genera</button>','cert-generate-form');}
function certUploadModal(){modal('Carica un certificato','Certificato (con eventuali intermedi) e chiave privata, in formato PEM.',`<div class="field"><label for="f-certificate">Certificato (PEM)</label><textarea id="f-certificate" name="certificate" rows="5" required spellcheck="false" autocapitalize="none" placeholder="-----BEGIN CERTIFICATE-----"></textarea><input type="file" class="file-fill" data-fill="f-certificate" accept=".pem,.crt,.cer,.txt" aria-label="Scegli il file del certificato"></div><div class="field"><label for="f-key">Chiave privata (PEM, senza password)</label><textarea id="f-key" name="key" rows="5" required spellcheck="false" autocapitalize="none" autocomplete="off" placeholder="-----BEGIN PRIVATE KEY-----"></textarea><input type="file" class="file-fill" data-fill="f-key" accept=".pem,.key,.txt" aria-label="Scegli il file della chiave"></div><p class="note-inline">La chiave resta sul server e non viene mai mostrata né inclusa nelle esportazioni.</p>`,cancelBtn+'<button class="btn btn-primary" type="submit">Installa</button>','cert-upload-form');}
function certRemoveModal(){modal('Rimuovere il certificato?','TLS è spento: il certificato non è in uso.','<p>Il certificato e la chiave verranno eliminati dal server.</p>',cancelBtn+'<button class="btn btn-danger" data-action="cert-remove-confirm">Rimuovi</button>');}
function usersPage(){
 if(data.users===undefined)return head('CHI PUÒ FARE COSA','Utenti e ruoli.','Caricamento in corso…')+'<div class="callout">Un momento…</div>';
 const rows=data.users.map(u=>{const self=u.id===data.me.id;return `<tr><td class="u-person"><div class="call-person"><div class="contact-avatar">${esc(initials(u.displayName))}</div><div><strong>${esc(u.displayName)}</strong><small>${esc(u.username)}${self?' · tu':''}</small></div></div></td><td class="u-role">${badge(roleLabels[u.role]||u.role,u.role==='admin'?'green':'')}</td><td class="u-status">${u.enabled?badge('Attivo','green'):badge('Disattivato','amber')}${u.mustChange?' '+badge('Password da cambiare','amber'):''}</td><td class="u-mfa">${u.mfa?badge('Attiva','green','shield'):badge('Non attiva')}</td><td class="call-time u-last">${u.lastLogin?fmtDate(u.lastLogin)+' · '+fmtTime(u.lastLogin):'Mai'}</td><td class="u-actions"><div class="row-actions"><button class="icon-btn" data-action="user-edit" data-id="${esc(u.id)}" aria-label="Modifica ${esc(u.username)}">${icon('edit')}</button>${self?'':`<button class="icon-btn" data-action="user-password" data-id="${esc(u.id)}" aria-label="Reimposta la password di ${esc(u.username)}">${icon('key')}</button>`}${self||!u.mfa?'':`<button class="icon-btn" data-action="user-mfa-reset" data-id="${esc(u.id)}" aria-label="Reimposta la 2FA di ${esc(u.username)}">${icon('shield')}</button>`}${self?'':`<button class="icon-btn" data-action="user-delete" data-id="${esc(u.id)}" aria-label="Elimina ${esc(u.username)}">${icon('trash')}</button>`}</div></td></tr>`;}).join('');
 return head('CHI PUÒ FARE COSA','Utenti e ruoli.','Amministratori e manager con accesso alla console.',btn('user-new','Nuovo utente','plus'))+`<section class="card full-table"><div class="table-scroll"><table class="data-table user-table"><thead><tr><th>UTENTE</th><th>RUOLO</th><th>STATO</th><th>2FA</th><th>ULTIMO ACCESSO</th><th><span class="screen-reader-only">Azioni</span></th></tr></thead><tbody>${rows}</tbody></table></div><div class="table-bottom"><span>${data.users.length} utenti</span><span>Fino a 50 utenti</span></div></section><div class="help-grid"><section class="card">${icon('shield')}<h3>Amministratore</h3><p>Accesso completo: utenti, interni, rubrica, flusso chiamate, linea SIP, impostazioni, chiamate dalla console ed esportazioni.</p></section><section class="card">${icon('users')}<h3>Manager</h3><p>Crea nuovi interni e li applica, vede panoramica, statistiche e registro chiamate, e consulta le credenziali degli interni. Non modifica né elimina interni esistenti e non accede a rubrica, linea SIP, impostazioni e utenti.</p></section></div>`;
}
function userModal(entry){
 modal(entry?'Modifica utente':'Nuovo utente',entry?entry.username:'Scegli nome utente, ruolo e password iniziale.',`<input type="hidden" name="entryId" value="${esc(entry?.id||'')}">${entry?`<div class="field"><label>Nome utente</label><input value="${esc(entry.username)}" disabled></div>`:field('Nome utente','username','','text','maxlength="32" required enterkeyhint="next" autocomplete="off" autocapitalize="none" spellcheck="false" pattern="[a-z0-9][a-z0-9._-]{2,31}"','Da 3 a 32 caratteri: lettere minuscole, numeri, punto, trattino, underscore.')}${field('Nome visualizzato','displayName',entry?.displayName||'','text','maxlength="60" required enterkeyhint="next" autocomplete="off"')}${selectField('Ruolo','role',[['manager','Manager'],['admin','Amministratore']],entry?.role||'manager','<strong>Manager</strong>: crea interni, vede statistiche e credenziali. <strong>Amministratore</strong>: accesso completo.')}${entry?toggle('Account attivo','Un account disattivato non può accedere e le sue sessioni vengono chiuse.','enabled',entry.enabled):field('Password iniziale','password','','password','autocomplete="new-password" maxlength="256" placeholder="Vuoto = genera una password sicura"','Almeno 14 caratteri. L’utente dovrà cambiarla al primo accesso.')}`,cancelBtn+(entry?submitBtn:'<button class="btn btn-primary" type="submit">Crea utente</button>'),'user-form');
}
function secretModal(title,subtitle,user,password,mfa){
 modal(title,subtitle,`<div class="secret-row"><strong>${esc(user.displayName)} · ${esc(user.username)}</strong>${password?`<p>Password iniziale</p><code>${esc(password)}</code><button type="button" class="btn btn-secondary" data-action="copy" data-value="${esc(password)}">${icon('copy')} Copia password</button>`:'<p>Password scelta da te.</p>'}</div>${mfa?`<div class="callout">Accesso da Internet: la 2FA è obbligatoria e è già assegnata. Consegna anche questi dati, mostrati una sola volta.</div><div class="secret-row"><strong>Segreto TOTP</strong><code>${esc(mfa.secret)}</code><button type="button" class="btn btn-secondary" data-action="copy" data-value="${esc(mfa.uri)}">${icon('copy')} Copia URI otpauth</button></div><div class="secret-row"><strong>Codici di recupero (monouso)</strong><code>${mfa.recovery.map(esc).join('  ')}</code></div>`:''}`,`<button class="btn btn-primary" data-action="close">Ho consegnato le credenziali</button>`);
}
function userConfirm(action,u){
 const kinds={'user-password':['Reimpostare la password?','Verrà generata una nuova password; le sessioni dell’utente saranno chiuse e dovrà cambiarla al prossimo accesso.','Reimposta','password'],'user-mfa-reset':['Reimpostare la verifica in due passaggi?','La 2FA dell’utente viene rimossa e le sue sessioni chiuse.','Reimposta','mfa'],'user-delete':['Eliminare l’utente?','L’account viene eliminato definitivamente. Il registro delle attività resta.','Elimina','delete']}[action];
 modal(kinds[0],u.username,`<p>${esc(kinds[1])}</p>`,cancelBtn+`<button class="btn ${action==='user-delete'?'btn-danger':'btn-primary'}" data-action="user-confirm" data-kind="${kinds[3]}" data-id="${esc(u.id)}">${kinds[2]}</button>`);
}
async function userAction(kind,id){
 const u=data.users.find(x=>x.id===id),path='users/'+encodeURIComponent(id);
 if(kind==='delete'){await api(path,'DELETE',{});await loadUsers(true);$('#modal').close();render();toast('Utente eliminato.');return;}
 if(kind==='password'){const r=await api(path+'/password','POST',{});await loadUsers(true);secretModal('Password reimpostata','Mostrata una sola volta. L’utente dovrà cambiarla al prossimo accesso.',u,r.password);return;}
 const r=await api(path+'/mfa-reset','POST',{});await loadUsers(true);if(r.mfa){secretModal('2FA riassegnata','Consegna i nuovi dati all’utente.',u,undefined,r.mfa);}else{$('#modal').close();render();toast('Verifica in due passaggi reimpostata.');}
}
function accountPage(){
 const me=data.me;
 return head('IL TUO ACCESSO','Il tuo account.',`${me.displayName} · ${roleLabels[me.role]||me.role}`)+`<div class="config-grid"><div><form id="password-form" class="card form-card"><h2>Cambia password</h2><p class="help">Almeno 14 caratteri. Le altre sessioni aperte verranno chiuse.</p><input type="text" name="username" value="${esc(me.username)}" autocomplete="username" hidden>${field('Password attuale','current','','password','autocomplete="current-password" required maxlength="256"')}${field('Nuova password','password','','password','autocomplete="new-password" required minlength="14" maxlength="256"')}${field('Ripeti la nuova password','confirm','','password','autocomplete="new-password" required minlength="14" maxlength="256"')}<div class="form-footer"><button type="submit" class="btn btn-primary">${icon('save')} Cambia password</button></div></form><section class="card form-card"><h2>Verifica in due passaggi</h2><p class="help">Un codice a 6 cifre dalla tua app di autenticazione, oltre alla password.</p><p>${me.mfa?badge('Attiva','green','shield'):badge('Non attiva')}</p><div class="form-footer">${me.mfa?btn('2fa-disable','Disattiva','shield','secondary'):btn('2fa-start','Attiva la 2FA','shield')}</div></section></div><aside class="config-side"><section class="card form-card"><h2>Il tuo ruolo</h2><p class="help"><strong>${esc(roleLabels[me.role]||me.role)}</strong></p><p class="note-inline">${me.role==='admin'?'Puoi gestire utenti, interni, rubrica, flusso chiamate, linea SIP e impostazioni.':'Puoi creare interni, vedere statistiche e registro chiamate e consultare le credenziali degli interni.'}</p></section></aside></div>`;
}
function mfaStartModal(){modal('Attiva la 2FA','Conferma la tua password per iniziare.',`<div class="field"><label for="f-password">Password</label><input id="f-password" name="password" type="password" autocomplete="current-password" required maxlength="256"></div>`,cancelBtn+'<button class="btn btn-primary" type="submit">Continua</button>','mfa-start-form');}
function mfaConfirmModal(r){modal('Aggiungi l’account all’app','Inserisci il segreto nella tua app TOTP (6 cifre, 30 secondi) e digita il codice mostrato.',`<div class="secret-row"><strong>Segreto</strong><code>${esc(r.secret)}</code><button type="button" class="btn btn-secondary" data-action="copy" data-value="${esc(r.uri)}">${icon('copy')} Copia URI otpauth</button></div><div class="field"><label for="f-otp">Codice a 6 cifre</label><input id="f-otp" name="otp" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}"></div>`,cancelBtn+'<button class="btn btn-primary" type="submit">Attiva</button>','mfa-confirm-form');}
function recoveryModal(codes){modal('2FA attiva','Conserva questi codici di recupero offline: sono monouso e non verranno più mostrati.',`<div class="secret-row"><code>${codes.map(esc).join('  ')}</code></div>`,'<button class="btn btn-primary" data-action="2fa-done">Li ho conservati</button>');}
function mfaDisableModal(){modal('Disattiva la 2FA','Servono la password e un codice valido.',`<div class="field"><label for="f-password">Password</label><input id="f-password" name="password" type="password" autocomplete="current-password" required maxlength="256"></div><div class="field"><label for="f-otp">Codice 2FA o di recupero</label><input id="f-otp" name="otp" autocomplete="one-time-code" required maxlength="19"></div>`,cancelBtn+'<button class="btn btn-danger" type="submit">Disattiva</button>','mfa-disable-form');}
function forcePasswordPage(me){
 setMenu(false,false);stateEpoch++;forcedUser=me;data=null;clearInterval(init.timer);$('#modal').close();
 $('#app').innerHTML=`<div class="login-page"><aside class="login-art"><a class="brand" href="/"><img src="/favicon.svg" alt="">centralino</a><div><h1>Scegli la tua<br>password.</h1><p>La password iniziale è stata scelta da un amministratore.<br>Per continuare, impostane una tua.</p></div><small>La tua console VoIP · v0.6.6</small></aside><main class="login-panel"><form id="password-form" class="login-form"><div class="eyebrow">PRIMO ACCESSO</div><h2>Cambia la password.</h2><p>Ciao ${esc(me.displayName)}: almeno 14 caratteri.</p><div class="error" role="alert"></div><input type="text" name="username" value="${esc(me.username)}" autocomplete="username" hidden>${field('Password attuale','current','','password','autocomplete="current-password" required maxlength="256"')}${field('Nuova password','password','','password','autocomplete="new-password" required minlength="14" maxlength="256"')}${field('Ripeti la nuova password','confirm','','password','autocomplete="new-password" required minlength="14" maxlength="256"')}<button type="submit" class="btn btn-primary">Continua ${icon('arrow')}</button><button type="button" class="btn btn-text" data-action="logout-forced">Esci</button></form></main></div>`;
}
function loginPage(message=''){setMenu(false,false);stateEpoch++;drafts.clear();formMessages.clear();clearInterval(init.timer);$('#modal').close();data=null;csrf='';$('#app').innerHTML=`<div class="login-page"><aside class="login-art"><a class="brand" href="/"><img src="/favicon.svg" alt="">centralino</a><div><h1>Il tuo ufficio,<br>connesso.</h1><p>Ogni persona, ogni chiamata.<br>Le tue comunicazioni trovano casa.</p></div><small>La tua console VoIP · v0.6.6</small></aside><main class="login-panel"><form id="login-form" class="login-form"><div class="eyebrow">BENTORNATO AL TUO CENTRALINO</div><h2>Una connessione sicura.</h2><p>Accedi per gestire le comunicazioni del tuo ufficio.</p><div class="error" role="alert">${esc(message)}</div>${field('Nome utente','username','','text','autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="64"')}${field('Password','password','','password','autocomplete="current-password" required maxlength="256"')}${field(mfaRequired?'Codice di autenticazione o recupero':'Codice 2FA (solo se attivo)','otp','','text','autocomplete="one-time-code" maxlength="19" autocapitalize="characters" spellcheck="false"'+(mfaRequired?' required':''),'Il codice TOTP cambia ogni 30 secondi. I codici di recupero sono monouso.')}<button type="submit" class="btn btn-primary">Accedi al centralino ${icon('arrow')}</button><p class="login-foot">Password dimenticata? Chiedi a un amministratore di reimpostarla (oppure usa <strong>npm run users</strong> sul server).</p></form></main></div>`;}
boot();
