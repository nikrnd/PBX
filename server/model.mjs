import { randomBytes, randomUUID } from 'node:crypto';
import { isIP } from 'node:net';

export class AppError extends Error {
  constructor(message, status = 400, code) { super(message); this.status = status; if (code) this.code = code; }
}
export const fail = (message, status, code) => { throw new AppError(message, status, code); };
export const secret = () => randomBytes(24).toString('hex');
// Encryption: transport = which SIP sockets exist (UDP only, UDP + TLS, TLS only);
// srtp = voice encryption (SDES) on extension calls; certificate = SHA-256 of the installed leaf.
export const TRANSPORTS = Object.freeze(['udp', 'both', 'tls']);
export const SRTP_MODES = Object.freeze(['off', 'optional', 'required']);
// certSource: 'npm' = certificate follows Nginx Proxy Manager (certsync); 'manual' = uploaded or generated here.
export const CERT_SOURCES = Object.freeze(['npm', 'manual']);
export const SECURITY_DEFAULT = Object.freeze({ transport: 'udp', srtp: 'off', certificate: '', certSource: 'manual' });
export const securityOf = state => ({ ...SECURITY_DEFAULT, ...(state.security || {}) });
export const initialState = () => ({
  schemaVersion: 2,
  revision: 1, appliedRevision: 0,
  extensions: [
    { id: randomUUID(), number: '201', name: 'Reception', enabled: true, secret: secret() },
    { id: randomUUID(), number: '202', name: 'Ufficio', enabled: true, secret: secret() },
  ],
  contacts: [],
  routing: { members: ['201', '202'], timeout: 25, schedule: false, days: ['mon', 'tue', 'wed', 'thu', 'fri'], open: '09:00', close: '18:00', timezone: 'Europe/Rome', voicemail: true, mailbox: '201', pin: randomBytes(4).readUInt32BE().toString().padStart(8, '0').slice(0, 8) },
  trunk: { enabled: false, host: '', username: '', password: '', number: '', international: false },
  settings: { company: 'Il mio ufficio', retentionDays: 90, pbxHost: '' },
  security: { ...SECURITY_DEFAULT },
});

export function upgradeState(state) {
  if ((state.schemaVersion || 1) >= 2) return state;
  const { gateway, ...rest } = state;
  const revision = state.revision + 1;
  return {
    ...rest, schemaVersion: 2, revision,
    appliedRevision: state.appliedRevision === state.revision ? revision : state.appliedRevision,
    extensions: state.extensions.map(({ kind, port, ...extension }) => extension),
    settings: { ...state.settings, pbxHost: state.settings.pbxHost ?? gateway?.pbxHost ?? '' },
  };
}

function text(value, label, max = 80, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim()) || value.length > max || /[\x00-\x1f\x7f]/.test(value)) fail(`${label}: valore non valido.`);
  return value.trim();
}
function bool(value, label) { if (typeof value !== 'boolean') fail(`${label}: valore non valido.`); return value; }
export function hostname(value, label, optional = false) {
  const host = text(value, label, 253, optional);
  if (!host && optional) return '';
  // Configuration values never contain URI delimiters, newlines or Asterisk expressions.
  if (isIP(host) === 4) return host;
  if (!host || /^[\d.]+$/.test(host) || host.length > 253 || !host.split('.').every(x => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(x))) fail(`${label}: usa un IPv4 o un nome host, senza protocollo o porta.`);
  return host;
}
export function phone(value) {
  const v = text(value, 'Numero', 30).replace(/[\s().-]/g, '');
  if (!/^\+?\d{2,15}$/.test(v)) fail('Inserisci un numero valido, da 2 a 15 cifre.');
  return v;
}
export function validateExtension(value, state, previous) {
  const number = text(value.number, 'Interno', 4);
  if (!/^[2-8]\d{2,3}$/.test(number)) fail('L’interno deve avere 3 o 4 cifre e iniziare da 2 a 8.');
  if (state.extensions.some(e => e.number === number && e.id !== previous?.id)) fail('Questo numero interno esiste già.', 409);
  return { id: previous?.id || randomUUID(), number, name: text(value.name, 'Nome'), enabled: bool(value.enabled ?? true, 'Abilitato'), secret: previous?.secret || secret() };
}
export function validateContact(v, previous) {
  return { id: previous?.id || randomUUID(), name: text(v.name, 'Nome'), company: text(v.company || '', 'Azienda', 80, true), phone: phone(v.phone), email: text(v.email || '', 'Email', 120, true) };
}
// The same number in two contacts is a duplicate, whatever the prefix used to write it (+39, 0039 or nothing).
export const phoneKey = value => String(value ?? '').replace(/[\s().-]/g, '').replace(/^00/, '').replace(/^\+/, '');
export function assertUniquePhone(state, contact) {
  if (state.contacts.some(c => c.id !== contact.id && phoneKey(c.phone) === phoneKey(contact.phone))) fail('Esiste già un contatto con questo numero.', 409, 'duplicate_contact');
}
// Adds a contact for an extension unless the number is already in the address book. Returns true when added.
export function addContactIfMissing(state, { name, phone }) {
  const key = phoneKey(phone);
  if (state.contacts.some(c => phoneKey(c.phone) === key)) return false;
  if (state.contacts.length >= 2000) fail('Limite elementi raggiunto.');
  state.contacts.push({ id: randomUUID(), name, company: '', phone, email: '' });
  return true;
}
export function validateSection(section, v, state) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('Dati non validi.');
  if (section === 'settings') {
    if (![30, 90, 180, 365].includes(Number(v.retentionDays))) fail('Conservazione non valida.');
    return { company: text(v.company, 'Nome azienda'), retentionDays: Number(v.retentionDays), pbxHost: hostname(v.pbxHost ?? state.settings.pbxHost ?? '', 'Indirizzo del centralino', true) };
  }
  if (section === 'trunk') {
    const enabled = bool(v.enabled, 'Linea attiva');
    const host = hostname(v.host || '', 'Server SIP', !enabled);
    const username = text(v.username || '', 'Utente SIP', 80, !enabled);
    if (username && !/^[A-Za-z0-9_.+-]+$/.test(username)) fail('L’utente SIP contiene caratteri non supportati.');
    if (enabled && securityOf(state).transport === 'tls') fail('Con SIP solo TLS la linea del provider non può essere attiva: scegli "UDP + TLS" nella scheda Sicurezza.', 409);
    const password = v.password === '' || v.password === undefined ? state.trunk.password : text(v.password, 'Password SIP', 128);
    if (password && !/^[A-Za-z0-9!@#%&*_.+?=~-]{8,128}$/.test(password)) fail('Password SIP: 8–128 caratteri, senza spazi, virgole, parentesi o punto e virgola.');
    if (enabled && !password) fail('Inserisci la password del provider.');
    const number = v.number ? phone(v.number) : '';
    if (enabled && !number) fail('Inserisci il numero della linea.');
    return { enabled, host, username, password, number, international: bool(v.international ?? false, 'Chiamate internazionali') };
  }
  if (section === 'routing') {
    if (!Array.isArray(v.members) || v.members.length > 32) fail('Gruppo di squillo non valido.');
    const members = [...new Set(v.members)];
    if (!members.length || members.some(n => !state.extensions.some(e => e.number === n && e.enabled))) fail('Seleziona almeno un interno abilitato.');
    const timeout = Number(v.timeout);
    if (!Number.isInteger(timeout) || timeout < 10 || timeout > 90) fail('Il tempo di squillo deve essere tra 10 e 90 secondi.');
    const time = x => typeof x === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);
    if (!time(v.open) || !time(v.close) || v.open >= v.close) fail('L’orario di chiusura deve seguire quello di apertura.');
    if (!Array.isArray(v.days) || !v.days.length || v.days.some(x => !['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(x))) fail('Seleziona almeno un giorno valido.');
    const mailbox = String(v.mailbox);
    if (!state.extensions.some(e => e.number === mailbox && e.enabled)) fail('Seleziona un interno abilitato per la segreteria.');
    return { members, timeout, schedule: bool(v.schedule, 'Orari'), days: [...new Set(v.days)], open: v.open, close: v.close, timezone: 'Europe/Rome', voicemail: bool(v.voicemail, 'Segreteria'), mailbox, pin: state.routing.pin };
  }
  if (section === 'security') {
    const current = securityOf(state);
    if (!TRANSPORTS.includes(v.transport)) fail('Modalità SIP non valida.');
    if (!SRTP_MODES.includes(v.srtp)) fail('Modalità di cifratura della voce non valida.');
    if (v.certSource !== undefined && !CERT_SOURCES.includes(v.certSource)) fail('Origine del certificato non valida.');
    if (v.transport !== 'udp' && !current.certificate) fail('Installa un certificato prima di attivare TLS.', 409, 'certificate_missing');
    if (v.srtp !== 'off' && v.transport === 'udp') fail('La cifratura della voce richiede TLS: le chiavi viaggerebbero in chiaro su UDP.', 409);
    if (v.transport === 'tls' && state.trunk.enabled) fail('Con SIP solo TLS la linea del provider deve essere disattivata (il provider usa UDP): scegli "UDP + TLS" oppure disattivala in Impostazioni.', 409);
    return { transport: v.transport, srtp: v.srtp, certificate: current.certificate, certSource: v.certSource ?? current.certSource };
  }
  fail('Sezione non supportata.', 404);
}
export function publicState(s) {
  return { ...s, security: securityOf(s), extensions: s.extensions.map(({secret, ...e}) => e), trunk: { ...s.trunk, password: undefined, hasPassword: !!s.trunk.password }, routing: { ...s.routing, pin: undefined } };
}
export function dialTarget(value, state) {
  let target = phone(value);
  if (target.startsWith('+')) target = '00' + target.slice(1);
  if (target.startsWith('0039')) target = target.slice(4);
  if (state.extensions.some(e => e.number === target && e.enabled)) return target;
  if (!state.trunk.enabled) fail('Configura e applica una linea SIP prima di chiamare numeri esterni.', 409);
  if (target === '112') return target;
  if (/^(?:0[1-9]\d{4,13}|3\d{5,14})$/.test(target)) return target;
  if (state.trunk.international && /^00[1-9]\d{5,14}$/.test(target)) return target;
  fail('Destinazione non consentita dal piano di chiamata.');
}
