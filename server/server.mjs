import './dotenv-autoload.mjs';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { existsSync, statSync, realpathSync, readFileSync, createReadStream } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { AppError, fail, publicState, validateExtension, validateContact, validateSection, dialTarget, securityOf, assertUniquePhone, addContactIfMissing } from './model.mjs';
import { exportContacts } from './contact-export.mjs';
import { checkCertificatePair, generateSelfSigned, parseHosts, removeCertificate, installedCertificate, installCertificate, tlsProbe } from './tls.mjs';
import { createGuard, parseNetwork } from './intrusion.mjs';
import { readImport, isNewer } from './cert-source.mjs';
import { checkPassword, passwordHashAsync, newSession, session, sessionCookie, secondFactor } from './auth.mjs';
import { can, authorize, requiredPermission, stateFor } from './permissions.mjs';
import { migrateLegacyAdmin, publicMe } from './users.mjs';
import { createAccountRoutes } from './accounts.mjs';
import { runtimeConfig, publicPorts } from './runtime.mjs';
import { VERSION } from './version.mjs';
import { deploymentGuard, clientAddress, consumeBudget, sipCidrs, privateAddress, trustedProxyIps, trustedProxyPeer } from './security.mjs';
import { AmiClient } from './ami.mjs';
import { applyConfig, configFingerprint } from './config.mjs';
import { ingestCdr, callFromCdrEvent } from './cdr.mjs';

const project = resolve(fileURLToPath(new URL('..', import.meta.url)));
const secure0 = origin => origin.protocol === 'https:';
const csp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.zip': 'application/zip', '.md': 'text/markdown; charset=utf-8' };
// The console is five small files: they stay in memory (plain and compressed) until they change on disk.
const pages = new Map(), CACHEABLE = new Set(['.html', '.js', '.css', '.svg']);
function page(file) {
  const type = extname(file), stat = statSync(file);
  if (!CACHEABLE.has(type) || stat.size > 1024 * 1024) return null;
  const key = `${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`, known = pages.get(file);
  if (known?.key === key) return known;
  const plain = readFileSync(file), entry = { key, plain, gzip: gzipSync(plain, { level: 9 }), etag: `W/"${createHash('sha256').update(plain).digest('hex').slice(0, 32)}"` };
  pages.set(file, entry); return entry;
}
const acceptsGzip = req => /(?:^|,)\s*gzip\s*(?:$|,|;\s*q=(?:1|0\.0*[1-9]))/i.test(req.headers['accept-encoding'] || '');
async function body(req, limit = 128 * 1024) {
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(req.headers['content-type'] || '')) fail('È richiesto un contenuto JSON.', 415);
  if (Number(req.headers['content-length']) > limit) fail('Richiesta troppo grande.', 413);
  let size = 0, chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > limit) fail('Richiesta troppo grande.', 413); chunks.push(chunk); }
  try { const value = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!value || typeof value !== 'object' || Array.isArray(value)) fail('JSON non valido.'); return value; } catch { fail('JSON non valido.'); }
}
export function createApplication({ directory = process.env.CENTRALINO_DATA_DIR || join(project, '.data'), origin = process.env.CENTRALINO_ORIGIN || 'http://127.0.0.1:8080', ami: suppliedAmi, internet = process.env.CENTRALINO_INTERNET === '1' || /^https:/i.test(origin), bind = process.env.BIND_ADDRESS || '127.0.0.1', trustProxy = internet, proxyIps = process.env.CENTRALINO_TRUSTED_PROXY_IPS || '', network } = {}) {
  const store = openStore(directory);
  let publicOrigin, proxyAddresses, net;
  try {
    migrateLegacyAdmin(store);
    if (!store.users.hasAdmin()) throw new Error('Esegui prima npm run setup: nessun amministratore attivo configurato.');
    net = network || runtimeConfig();
    publicOrigin = new URL(origin);
    if (!['http:', 'https:'].includes(publicOrigin.protocol) || publicOrigin.pathname !== '/' || publicOrigin.username || publicOrigin.password || publicOrigin.search || publicOrigin.hash) throw new Error('CENTRALINO_ORIGIN deve essere una origine HTTP o HTTPS, senza percorso.');
    proxyAddresses = trustedProxyIps(proxyIps);
    deploymentGuard({ internet, origin: publicOrigin, bind, mfa: store.users.adminHasMfa(), proxyIps: proxyAddresses });
    // A custom public HTTPS port must also appear in the browser-facing origin, or every Host check would fail.
    if (net.https !== null && secure0(publicOrigin) && Number(publicOrigin.port || 443) !== net.https) throw new Error(`CENTRALINO_ORIGIN deve indicare la porta HTTPS configurata (${net.https}), esempio https://pbx.example.com:${net.https}.`);
    sipCidrs();
    if (trustProxy && !internet) throw new Error('Il proxy fidato richiede il profilo Internet HTTPS con 2FA.');
    const state = store.get('state');
    if (state.appliedRevision > 0 && store.get('appliedFingerprint') !== configFingerprint(state)) {
      state.appliedRevision = 0; store.put('state', state); store.log('Configurazione da riapplicare dopo aggiornamento software o ACL SIP');
    }
  } catch(e) { store.db.close(); throw e; }
  const secure = publicOrigin.protocol === 'https:';
  const ports = publicPorts(net);
  const ami = suppliedAmi || new AmiClient({ ...store.get('ami'), port: net.ami });
  const guard = createGuard({ store, ami });
  const runtime = { connected: false, contacts: {}, channels: {}, trunkStatus: 'unknown', lastSync: null, snapshotReady: false, cdrAvailable:false, cdr:{status:'waiting',source:null,journalAvailable:false,lastRecordAt:null,lastImportedAt:null,invalidRows:0,lastError:null,pendingBytes:0} };
  const priorEvent=store.get('cdrEventStatus')||{};
  let eventImportAt=priorEvent.lastImportedAt||null,eventRecordAt=priorEvent.lastRecordAt||null,eventError=null;
  let applying = false, syncing = false, activeLogins = 0;
  const ids = () => store.peek('state').extensions.map(e => e.number);
  function event(f) {
    if(f.event==='Cdr'){
      try{
        const state=store.peek('state'),call=callFromCdrEvent(f,state);
        if(!call)eventError='Evento chiamata incompleto: aggiorna la configurazione del registro Asterisk.';
        else if(new Date(call.started).getTime()>=Date.now()-state.settings.retentionDays*86400000){store.addCall(call);eventImportAt=new Date().toISOString();eventRecordAt=!eventRecordAt||call.started>eventRecordAt?call.started:eventRecordAt;store.put('cdrEventStatus',{lastImportedAt:eventImportAt,lastRecordAt:eventRecordAt});eventError=null;}
      }catch{eventError='Impossibile conservare la chiamata. Verifica spazio e permessi del volume.';}
    }
    if (f.event === 'ContactStatus' || f.event === 'ContactList') {
      const number = f.endpoint || f.endpointname || f.aor || f.objectname?.split('/')[0].split(';')[0];
      if (number && ids().includes(number)) runtime.contacts[number] = /^(Reachable|Avail|Available)$/i.test(f.contactstatus || f.status || '') ? 'online' : 'offline';
    }
    if (['Newchannel', 'Newstate', 'CoreShowChannel', 'NewConnectedLine'].includes(f.event) && f.channel) {
      runtime.channels[f.channel] = { channel: f.channel, source: f.calleridnum || '', destination: f.connectedlinenum || f.exten || '', state: f.channelstatedesc || 'In corso', id: f.uniqueid || f.channel, linkedid: f.linkedid || f.uniqueid || f.channel };
    }
    if (f.event === 'Hangup') delete runtime.channels[f.channel];
    if (f.event === 'Registry' || f.event === 'OutboundRegistrationDetail') runtime.trunkStatus = f.status || f.registrationstatus || 'unknown';
  }
  async function sync() {
    if (syncing || !ami.connected) return;
    syncing = true;
    try {
      const [contacts, channels, registrations] = await Promise.all([
        ami.list('PJSIPShowContacts', 'ContactList', 'ContactListComplete'),
        ami.list('CoreShowChannels', 'CoreShowChannel', 'CoreShowChannelsComplete'),
        ami.list('PJSIPShowRegistrationsOutbound', 'OutboundRegistrationDetail', 'OutboundRegistrationDetailComplete'),
      ]);
      runtime.contacts = {}; runtime.channels = {};
      for (const f of [...contacts, ...channels]) event(f);
      runtime.trunkStatus = registrations[0]?.status || registrations[0]?.registrationstatus || 'unknown';
      runtime.lastSync = new Date().toISOString(); runtime.snapshotReady = true;
    } catch { runtime.snapshotReady = false; } finally { syncing = false; }
  }
  ami.on('event', event);
  ami.on('connected', () => { runtime.connected = true; sync(); });
  ami.on('disconnected', () => { runtime.connected = false; runtime.contacts = {}; runtime.channels = {}; runtime.trunkStatus = 'unknown'; runtime.snapshotReady = false; });
  ami.start();
  // Installs a newer certificate published by Nginx Proxy Manager (copied by the certsync service).
  // Asterisk reads certificates at start-up, so the console shows when a restart is needed.
  function autoImport() {
    try {
      if (securityOf(store.peek('state')).certSource !== 'npm') return;
      const imported = readImport(store);
      if (!imported.pair) return;
      const installed = installedCertificate(store);
      if (installed?.fingerprint === imported.info.fingerprint || !isNewer(imported.info, installed)) return;
      installCertificate(store, imported.pair, { label: 'Certificato importato da Nginx Proxy Manager', actor: 'importazione automatica' });
    } catch { /* keep the installed certificate */ }
  }
  const timer = setInterval(() => { store.prune(); sync(); autoImport(); }, 30000); timer.unref(); store.prune(); autoImport();
  function readCdr() {
    try {
      const result=ingestCdr(store);runtime.cdrAvailable=result.available;
      const lastError=result.lastError||(!result.lastRecordAt?eventError:null)||null;
      runtime.cdr={status:lastError?'error':result.lastRecordAt||eventRecordAt?'ready':'waiting',source:result.available?'journal':eventImportAt?'ami':null,journalAvailable:result.available,lastRecordAt:result.lastRecordAt&&(!eventRecordAt||result.lastRecordAt>eventRecordAt)?result.lastRecordAt:eventRecordAt||result.lastRecordAt||null,lastImportedAt:result.lastImportedAt&&(!eventImportAt||result.lastImportedAt>eventImportAt)?result.lastImportedAt:eventImportAt||result.lastImportedAt||null,invalidRows:result.invalidRows||0,lastError,pendingBytes:result.pendingBytes||0};
    } catch { runtime.cdrAvailable=false;runtime.cdr={...runtime.cdr,status:'error',journalAvailable:false,lastError:'Impossibile leggere il registro chiamate. Verifica spazio e permessi del volume.'}; }
  }
  const cdrTimer=setInterval(readCdr,5000);cdrTimer.unref();readCdr();
  const snapshot = me => {
    readCdr();
    // Live channels and the audit log are administrator data; managers get statistics only.
    return { me: publicMe(me), ports, stateVersion: `${me.role}-${store.stateVersion()}`, state: stateFor(me, store.peek('state')),
      runtime: { ...runtime, connected: ami.connected, channels: can(me.role, 'calls.control') ? runtime.channels : {} },
      callsVersion: store.callsVersion(), audit: can(me.role, 'audit.read') ? store.audit() : [] };
  };
  // The call register and the configuration are nearly the whole answer and rarely change. A console that
  // sends back the versions it already holds (?calls=...&state=...) receives the rest and keeps its copies.
  function sendSnapshot(res, me, { held = null, heldState = null, extra = {} } = {}) {
    const value = { ...snapshot(me), ...extra };
    if (heldState === value.stateVersion) delete value.state;
    const text = JSON.stringify(value);
    jsonText(res, 200, held === value.callsVersion ? text : `${text.slice(0, -1)},"calls":${store.callsJson()}}`);
  }
  const accounts = createAccountRoutes({ store, internet });
  function jsonText(res, status, text) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(text); }
  const json = (res, status, value) => jsonText(res, status, JSON.stringify(value));
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', csp); res.setHeader('X-Frame-Options', 'DENY'); res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (publicOrigin.protocol === 'https:') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    try {
      if (internet && !trustedProxyPeer(req, proxyAddresses)) fail('Connessione consentita soltanto dal proxy autorizzato.', 403);
      if (!secure && !privateAddress(req.socket.remoteAddress)) fail('Accesso HTTP consentito solo da rete privata o VPN. Usa HTTPS per Internet.', 403);
      if (req.headers.host !== publicOrigin.host) fail('Host non consentito. Usa l’indirizzo configurato del centralino.', 403);
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) fail('Percorso non consentito.', 400);
      const url = new URL(req.url, publicOrigin);
      if (!url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method)) fail('Metodo non consentito.', 405);
        let path;
        try { path = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname); } catch { fail('Percorso non valido.', 400); }
        const file = resolve(project, 'dist', '.' + path);
        if (!file.startsWith(join(project, 'dist') + '/') || !existsSync(file) || !statSync(file).isFile() || !realpathSync(file).startsWith(realpathSync(join(project, 'dist')) + '/')) fail('Risorsa non trovata.', 404);
        const headers = { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, cached = page(file);
        if (cached) {
          headers.ETag = cached.etag; headers.Vary = 'Accept-Encoding';
          if (req.headers['if-none-match']?.split(',').some(tag => tag.trim() === cached.etag)) { res.writeHead(304, headers); res.end(); return; }
          const content = acceptsGzip(req) ? cached.gzip : cached.plain;
          if (content === cached.gzip) headers['Content-Encoding'] = 'gzip';
          headers['Content-Length'] = content.length;
          res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : content); return;
        }
        res.writeHead(200, headers);
        if (req.method === 'HEAD') res.end(); else createReadStream(file).on('error', () => res.destroy()).pipe(res); return;
      }
      const write = !['GET', 'HEAD'].includes(req.method);
      if (write && req.headers.origin !== publicOrigin.origin) fail('Origine non consentita.', 403);
      if (req.headers['sec-fetch-site'] === 'cross-site') fail('Richiesta da un altro sito non consentita.', 403);
      if (req.method === 'GET' && url.pathname === '/api/mode') return json(res, 200, { mode: 'local', version: VERSION, mfaRequired: internet });
      if (req.method === 'POST' && url.pathname === '/api/login') {
        const address = clientAddress(req, trustProxy, proxyAddresses), key = 'failed:' + address;
        if (!consumeBudget(store, 'login:global', 60, 60000) || !consumeBudget(store, 'login:' + address, 20, 60000) || activeLogins >= 4) { res.setHeader('Retry-After', '60'); fail('Troppi tentativi. Riprova tra un minuto.', 429); }
        const attempt = store.db.prepare('SELECT * FROM attempts WHERE key=? AND reset>?').get(key, Date.now());
        if (attempt?.count >= 5) fail('Troppi tentativi. Riprova tra 15 minuti.', 429);
        activeLogins++;
        let valid = false, auth, candidate = null, mfaMissing = false;
        try {
          const v = await body(req, 8192);
          const username = typeof v.username === 'string' && v.username.length <= 64 ? v.username.trim().toLowerCase() : '';
          candidate = store.users.byUsername(username);
          // Per-account limit on top of the per-address one, so a botnet cannot guess one account slowly.
          const userKey = candidate ? 'failed-user:' + candidate.id : null;
          if (userKey && store.db.prepare('SELECT * FROM attempts WHERE key=? AND reset>?').get(userKey, Date.now())?.count >= 10) fail('Troppi tentativi. Riprova tra 15 minuti.', 429);
          // Unknown and disabled accounts still pay the full hashing cost: no timing oracle.
          const record = candidate?.enabled ? candidate.password : null;
          const passwordOk = await checkPassword(v.password, record);
          const upgraded = passwordOk && !record.kdf ? await passwordHashAsync(v.password) : null;
          if (upgraded) upgraded.version = record.version || record.hash;
          // A password reset or 2FA change in another session or in the CLI cannot race an in-flight login.
          store.db.exec('BEGIN IMMEDIATE');
          try {
            const current = passwordOk ? store.users.get(candidate.id) : null;
            const unchanged = !!current && current.enabled && (record.version || record.hash) === (current.password.version || current.password.hash);
            if (unchanged && internet && !current.mfa) mfaMissing = true;
            valid = unchanged && !mfaMissing && secondFactor(store, current, v.otp);
            if (valid) {
              if (upgraded) store.users.setPasswordRecord(current.id, upgraded);
              auth = newSession(store, current.id); store.users.touchLogin(current.id);
              store.db.prepare('DELETE FROM attempts WHERE key IN (?,?)').run(key, 'failed-user:' + current.id);
              store.log('Accesso eseguito', current.username);
            }
            store.db.exec('COMMIT');
          } catch(e) { store.db.exec('ROLLBACK'); throw e; }
        }
        finally { activeLogins--; }
        // Only someone who knows the password learns that 2FA is missing for the account.
        if (mfaMissing) fail('Accesso sospeso: questo account non ha la verifica in due passaggi. Chiedi a un amministratore di assegnarla.', 403, 'mfa_missing');
        if (!valid) {
          consumeBudget(store, key, 5, 900000);
          if (candidate) consumeBudget(store, 'failed-user:' + candidate.id, 10, 900000);
          store.log(candidate ? 'Accesso rifiutato' : 'Accesso rifiutato (utente sconosciuto)', candidate?.username ?? null);
          fail('Credenziali non valide.', 401);
        }
        res.setHeader('Set-Cookie', sessionCookie(auth.token, secure));
        return json(res, 200, { csrf: auth.csrf });
      }
      const auth = session(store, req, secure, Date.now(), write);
      if (!auth) fail('Accedi per continuare.', 401);
      if (write && req.headers['x-csrf-token'] !== auth.csrf) fail('Sessione non valida. Accedi di nuovo.', 403);
      const me = auth.user, route = url.pathname;
      // An administrator-issued password must be replaced before anything else is reachable.
      if (me.mustChange && !['/api/session', '/api/me', '/api/logout', '/api/activity', '/api/account/password'].includes(route)) fail('Devi cambiare la password prima di continuare.', 403, 'password_change_required');
      const needed = requiredPermission(req.method, route);
      if (needed === undefined) fail('Risorsa non trovata.', 404);
      if (needed) authorize(me, needed);
      if (req.method === 'GET' && route === '/api/session') return json(res, 200, { csrf: auth.csrf, me: publicMe(me) });
      if (req.method === 'POST' && route === '/api/activity') return json(res, 200, { ok: true });
      if (req.method === 'POST' && route === '/api/logout') {
        store.db.prepare('DELETE FROM sessions WHERE id=?').run(auth.id);
        res.setHeader('Set-Cookie', sessionCookie('', secure, 0)); return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && route === '/api/state') return sendSnapshot(res, me, { held: url.searchParams.get('calls'), heldState: url.searchParams.get('state') });
      if (req.method === 'GET' && route === '/api/provision') {
        if (Date.now() - auth.created > 5 * 60000) fail('Per vedere le credenziali, esci e accedi di nuovo (accesso recente richiesto).', 403, 'recent_login_required');
        const state = store.get('state'); store.log('Visualizzazione credenziali telefoniche', me.username);
        return json(res, 200, { pbxHost: state.settings.pbxHost, sipPort: net.sip, tlsPort: net.tls, security: { transport: securityOf(state).transport, srtp: securityOf(state).srtp }, extensions: state.extensions.filter(e=>e.enabled).map(e=>({ number:e.number, name:e.name, username:e.number, password:e.secret })), mailbox: state.routing.mailbox, pin: state.routing.pin });
      }
      if (req.method === 'GET' && route === '/api/backup') {
        const backup = { format: 'centralino-redacted-v1', created: new Date().toISOString(), state: publicState(store.get('state')), calls: store.calls() };
        // Export intentionally omits SIP, AMI, voicemail, user and 2FA secrets.
        store.log('Esportazione dati senza credenziali', me.username);
        res.setHeader('Content-Disposition', 'attachment; filename="centralino-dati.json"'); return json(res, 200, backup);
      }
      if (req.method === 'GET' && route === '/api/contacts/export') {
        const file = exportContacts(store.get('state').contacts, url.searchParams.get('format') || 'vcard');
        res.writeHead(200, { 'Content-Type': file.type, 'Content-Disposition': `attachment; filename="${file.name}"`, 'Cache-Control': 'no-store' });
        res.end(file.body);
        return;
      }
      if (req.method === 'GET' && route === '/api/security') {
        const state = store.peek('state'), certificate = installedCertificate(store);
        if (certificate) delete certificate.pem;
        const probe = await tlsProbe(net.sipBind === '0.0.0.0' ? '127.0.0.1' : net.sipBind, net.tls);
        const imported = readImport(store);
        const importInfo = imported.pair ? { ...imported.info, matches: certificate?.fingerprint === imported.info.fingerprint, newer: isNewer(imported.info, certificate) } : null;
        // "Presented" is the certificate the TLS port really answers with: a difference means Asterisk needs a restart.
        const restartNeeded = !!(probe.listening && certificate?.fingerprint && probe.fingerprint && probe.fingerprint !== certificate.fingerprint);
        return json(res, 200, { port: net.tls, bind: net.sipBind, certificate, listening: probe.listening, presentedFingerprint: probe.fingerprint, restartNeeded, applied: state.appliedRevision === state.revision,
          intrusion: guard.counts(), import: { enabled: imported.running, checkedAt: imported.checkedAt, error: imported.error, info: importInfo, stale: !imported.checkedAt || Date.now() - new Date(imported.checkedAt).getTime() > 2 * 3600000 }, source: securityOf(state).certSource });
      }
      if (req.method === 'GET' && route === '/api/intrusion') return json(res, 200, guard.status());
      if (req.method === 'GET' && route === '/api/import') {
        const imported = readImport(store);
        return json(res, 200, { enabled: imported.running, checkedAt: imported.checkedAt, error: imported.error, info: imported.info });
      }
      if (req.method === 'GET' && route === '/api/security/certificate') {
        const certificate = installedCertificate(store); if (!certificate?.pem) fail('Nessun certificato installato.', 404);
        store.log('Download certificato TLS', me.username); return json(res, 200, { pem: certificate.pem, fingerprint: certificate.fingerprint });
      }
      if (!write) {
        if (route === '/api/me' || (route === '/api/users' && req.method === 'GET')) { const handled = await accounts(req.method, route, {}, auth); if (handled) return json(res, handled[0], handled[1]); }
        fail('Risorsa non trovata.', 404);
      }
      const v = await body(req);
      if (route === '/api/users' || route.startsWith('/api/users/') || route.startsWith('/api/account/')) {
        const handled = await accounts(req.method, route, v, auth);
        if (handled) return json(res, handled[0], handled[1]);
        fail('Risorsa non trovata.', 404);
      }
      if (route === '/api/apply' && req.method === 'POST') {
        if (applying) fail('Applicazione già in corso.', 409);
        const state = store.get('state');
        if (v.revision !== state.revision) fail('Configurazione cambiata. Aggiorna la pagina.', 409);
        applying = true;
        try {
          await applyConfig(state, join(store.dir, 'asterisk'), ami, net);
          state.appliedRevision = state.revision;
          store.db.exec('BEGIN IMMEDIATE');
          try { store.put('state', state); store.put('appliedFingerprint', configFingerprint(state, net)); store.log(`Configurazione revisione ${state.revision} ricaricata`, me.username); store.db.exec('COMMIT'); }
          catch(e) { store.db.exec('ROLLBACK'); throw e; }
          await sync();
        } finally { applying = false; }
        return sendSnapshot(res, me);
      }
      if (route === '/api/call' && req.method === 'POST') {
        if (applying) fail('Configurazione in corso. Attendi.', 409);
        const state = store.get('state');
        if (state.appliedRevision !== state.revision) fail('Applica prima le modifiche alla configurazione.', 409);
        if (!ami.connected || !runtime.snapshotReady) fail('Asterisk non è pronto per le chiamate.', 503);
        const source = state.extensions.find(e => e.number === v.source && e.enabled);
        if (!source || runtime.contacts[source.number] !== 'online') fail('L’interno di origine non è registrato.', 409);
        const target = dialTarget(v.target, state);
        if (target === source.number) fail('Scegli una destinazione diversa dall’interno di origine.');
        if (Object.keys(runtime.channels).length >= 16 || !consumeBudget(store, 'call:global', 6, 60000)) fail('Limite di chiamate raggiunto. Attendi un minuto.', 429);
        await ami.action({ Action: 'Originate', Channel: `PJSIP/${source.number}`, Context: 'from-internal', Exten: target, Priority: '1', Timeout: '30000', CallerID: source.number, Async: 'true' });
        store.log(`Richiesta chiamata da ${source.number} a ${target}`, me.username); return json(res, 202, { ok: true, message: 'Richiesta inviata. Rispondi al tuo telefono per avviare la chiamata.' });
      }
      if (route === '/api/hangup' && req.method === 'POST') {
        if (!ami.connected || !runtime.channels[v.channel]) fail('Questa chiamata non è più attiva.', 409);
        await ami.action({ Action: 'Hangup', Channel: v.channel, Cause: '16' }); store.log('Richiesta chiusura chiamata', me.username); return json(res, 200, { ok: true });
      }
      if (applying) fail('Configurazione in applicazione. Riprova tra qualche secondo.', 409);
      if (route.startsWith('/api/intrusion')) {
        if (route === '/api/intrusion/policy' && req.method === 'PUT') {
          guard.savePolicy(v, me.username);
          return json(res, 200, guard.status());
        }
        if (route === '/api/intrusion/bans' && req.method === 'POST') {
          const minutes = v.permanent === true ? 0 : Number(v.minutes);
          guard.ban(parseNetwork(v.ip, 32).text, { minutes: v.permanent === true ? 0 : minutes, manual: true, reason: 'bloccato dall’amministratore', actor: me.username });
          return json(res, 201, guard.status());
        }
        const unban = /^\/api\/intrusion\/bans\/([0-9a-f-]{36})\/unban$/.exec(route);
        if (unban && req.method === 'POST') { guard.unban(unban[1], me.username); return json(res, 200, guard.status()); }
        fail('Risorsa non trovata.', 404);
      }
      if (route === '/api/import/install' && req.method === 'POST') {
        if (securityOf(store.get('state')).certSource !== 'npm') fail('Per installare il certificato di Nginx Proxy Manager scegli l’origine Automatica.', 409, 'cert_source_manual');
        const imported = readImport(store), installed = installedCertificate(store);
        if (!imported.pair) fail(imported.error || 'Nessun certificato da importare: verifica CENTRALINO_CERT_LIVE e il servizio certsync.', 409);
        if (imported.info.fingerprint === installed?.fingerprint) fail('Questo certificato è già installato.', 409);
        if (!isNewer(imported.info, installed)) fail('Il certificato disponibile non è più recente di quello installato.', 409);
        installCertificate(store, imported.pair, { label: 'Certificato importato da Nginx Proxy Manager', actor: me.username, revision: v.revision });
        return sendSnapshot(res, me);
      }
      if (route.startsWith('/api/security')) {
        const current = () => securityOf(store.get('state'));
        const install = (pair, label) => installCertificate(store, pair, { label, actor: me.username, revision: v.revision });
        if (route === '/api/security' && req.method === 'PUT') {
          // Only transport and voice encryption change the generated configuration; the certificate source does not.
          const before = securityOf(store.get('state'));
          const sourceOnly = v.transport === before.transport && v.srtp === before.srtp;
          store.mutate(v.revision, st => { st.security = validateSection('security', v, st); }, sourceOnly ? 'Origine del certificato: ' + (v.certSource === 'npm' ? 'automatica (Nginx Proxy Manager)' : 'manuale') : 'Cifratura aggiornata', !sourceOnly, me.username);
        } else if (/^\/api\/security\/certificate(\/generate)?$/.test(route) && req.method !== 'GET' && current().certSource === 'npm') {
          fail('Il certificato segue Nginx Proxy Manager: passa all’origine Manuale per caricarne o generarne uno.', 409, 'cert_source_auto');
        } else if (route === '/api/security/certificate' && req.method === 'POST') {
          install(checkCertificatePair(v.certificate, v.key), 'Certificato TLS caricato');
        } else if (route === '/api/security/certificate/generate' && req.method === 'POST') {
          const hosts = parseHosts(v.hosts || store.get('state').settings.pbxHost);
          const made = generateSelfSigned(hosts);
          install(checkCertificatePair(made.certificate, made.privateKey), 'Certificato TLS autofirmato generato');
        } else if (route === '/api/security/certificate' && req.method === 'DELETE') {
          store.mutate(v.revision, st => {
            if (securityOf(st).transport !== 'udp') fail('Disattiva prima TLS (modalità "Solo UDP") per rimuovere il certificato.', 409);
            st.security = { ...securityOf(st), certificate: '' };
          }, 'Certificato TLS rimosso', false, me.username);
          removeCertificate(store);
        } else fail('Risorsa non trovata.', 404);
        return sendSnapshot(res, me);
      }
      // Import and export come before the generic collection routes, which would read "import" as an id.
      if (route === '/api/contacts/import' && req.method === 'POST') {
        const { result } = store.mutate(v.revision, s => {
          if (v.extensions !== undefined && (!Array.isArray(v.extensions) || v.extensions.length > 32 || v.extensions.some(n => typeof n !== 'string'))) fail('Selezione interni non valida.');
          const numbers = v.extensions === undefined ? s.extensions.map(e => e.number) : [...new Set(v.extensions)];
          let added = 0, skipped = 0;
          for (const number of numbers) {
            const extension = s.extensions.find(e => e.number === number);
            if (!extension) fail(`Interno non trovato: ${number}.`, 400);
            if (addContactIfMissing(s, { name: extension.name, phone: extension.number })) added++; else skipped++;
          }
          return { added, skipped };
        }, 'Importazione interni in rubrica', false, me.username);
        return sendSnapshot(res, me, { extra: { importResult: result } });
      }
      const match = /^\/api\/(extensions|contacts)(?:\/([a-zA-Z0-9-]+))?$/.exec(route);
      if (match) {
        const [, collection, id] = match;
        if (!['POST', 'PUT', 'DELETE'].includes(req.method)) fail('Metodo non consentito.', 405);
        if ((req.method === 'POST') === !!id) fail('Percorso non valido.');
        store.mutate(v.revision, s => {
          const previous = id && s[collection].find(e=>e.id===id);
          if (id && !previous) fail('Elemento non trovato.', 404);
          if (req.method === 'DELETE') {
            if (collection === 'extensions' && (s.routing.members.includes(previous.number) || s.routing.mailbox === previous.number)) fail('Rimuovi prima questo interno dal gruppo e dalla segreteria.', 409);
            s[collection] = s[collection].filter(e=>e.id!==id); return;
          }
          if (v.addContact !== undefined && typeof v.addContact !== 'boolean') fail('Aggiungi a contatti: valore non valido.');
          const entry = collection === 'extensions' ? validateExtension(v, s, previous) : validateContact(v, previous);
          if (collection === 'contacts') assertUniquePhone(s, entry);
          if (collection === 'extensions' && previous && (previous.number !== entry.number || !entry.enabled)) {
            if (s.routing.members.includes(previous.number) || s.routing.mailbox === previous.number) fail('Rimuovi prima questo interno dal gruppo e dalla segreteria.', 409);
          }
          if (previous) s[collection] = s[collection].map(e=>e.id===id ? entry : e); else { if (s[collection].length >= (collection === 'extensions' ? 32 : 2000)) fail('Limite elementi raggiunto.'); s[collection].push(entry); if (collection === 'extensions' && v.addContact === true) addContactIfMissing(s, { name: entry.name, phone: entry.number }); }
        }, collection === 'extensions' ? 'Modifica interni' : 'Modifica rubrica', collection === 'extensions', me.username);
        return sendSnapshot(res, me);
      }
      const section = /^\/api\/(routing|trunk|settings)$/.exec(route)?.[1];
      if (section && req.method === 'PUT') {
        store.mutate(v.revision, s => { s[section] = validateSection(section, v, s); }, `Modifica ${section}`, ['routing','trunk'].includes(section), me.username); return sendSnapshot(res, me);
      }
      fail('Risorsa non trovata.', 404);
    } catch(e) {
      const status = e instanceof AppError || Number.isInteger(e.status) ? e.status : 500;
      if (status === 500) console.error('Errore interno:', e.name); // No request bodies, credentials or raw AMI frames.
      if (!res.headersSent) json(res, status, { error: status === 500 ? 'Errore interno. Controlla il servizio locale.' : e.message, ...(e.code && typeof e.code === 'string' && /^[a-z_]+$/.test(e.code) ? { code: e.code } : {}) }); else res.end();
    }
  });
  server.requestTimeout = 15000; server.headersTimeout = 10000; server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 50; server.maxConnections = 128; server.maxRequestsPerSocket = 100;
  server.setTimeout(15000, socket => socket.destroy());
  let closing;
  const close = () => closing ||= new Promise(resolve => {
    clearInterval(timer); clearInterval(cdrTimer); guard.close();
    server.close(() => { ami.stop(); store.db.close(); resolve(); });
  });
  return { server, store, ami, runtime, guard, close };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.env.TZ = 'Europe/Rome'; process.umask(0o077);
  try {
    const app = createApplication();
    const port = runtimeConfig().web, bind = process.env.BIND_ADDRESS || '127.0.0.1';
    app.server.on('error', e => { console.error(`Avvio HTTP fallito: ${e.code || 'errore'} (${bind}:${port})`); app.close(); process.exitCode = 1; });
    app.server.listen(port, bind, () => console.log(`Centralino ${VERSION} · ${process.env.CENTRALINO_ORIGIN || 'http://127.0.0.1:8080'} · backend HTTP ${bind}:${port}`));
    for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => {
      const deadline = setTimeout(() => app.server.closeAllConnections(), 10000); deadline.unref();
      await app.close(); clearTimeout(deadline); process.exit(0);
    });
  } catch(e) { console.error(e.message); process.exitCode = 1; }
}
