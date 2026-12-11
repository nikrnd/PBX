import tlsLib from 'node:tls';
import { X509Certificate, createPrivateKey, generateKeyPairSync, sign, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, renameSync, symlinkSync, readlinkSync, readFileSync, readdirSync, rmSync, existsSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { isIP } from 'node:net';
import { AppError, fail, hostname, securityOf } from './model.mjs';

// Certificates live outside the versioned PJSIP configuration: tls/<id>/server.{crt,key}
// and an atomically switched tls/current symlink, so a pair is never half-written.
export const tlsRoot = store => join(store.dir, 'asterisk', 'tls');
const MAX_PEM = 64 * 1024;
const CERT_BLOCK = /-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+?-----END CERTIFICATE-----/g;

const hexFingerprint = cert => cert.fingerprint256.replaceAll(':', '').toLowerCase();

export function describeCertificate(cert) {
  const key = cert.publicKey, details = key.asymmetricKeyDetails || {};
  const names = (cert.subjectAltName || '').split(',').map(x => x.trim()).filter(Boolean).map(x => x.replace(/^IP Address:/, 'IP:'));
  const from = new Date(cert.validFrom), to = new Date(cert.validTo);
  let selfSigned = false; try { selfSigned = cert.subject === cert.issuer && cert.verify(key); } catch {}
  return {
    fingerprint: hexFingerprint(cert),
    subject: (/CN=([^\n,]+)/.exec(cert.subject) || [])[1] || cert.subject.replace(/\n/g, ', '),
    issuer: (/CN=([^\n,]+)/.exec(cert.issuer) || [])[1] || cert.issuer.replace(/\n/g, ', '),
    names, selfSigned,
    validFrom: from.toISOString(), validTo: to.toISOString(),
    daysLeft: Math.floor((to.getTime() - Date.now()) / 86400000),
    keyType: key.asymmetricKeyType === 'rsa' ? `RSA ${details.modulusLength}` : key.asymmetricKeyType === 'ec' ? `EC ${details.namedCurve}` : key.asymmetricKeyType,
  };
}

// Validates an uploaded pair and returns normalized PEM text for both files.
export function checkCertificatePair(certificate, privateKey) {
  if (typeof certificate !== 'string' || typeof privateKey !== 'string') fail('Incolla certificato e chiave privata in formato PEM.');
  if (certificate.length > MAX_PEM || privateKey.length > MAX_PEM) fail('File troppo grande.', 413);
  const blocks = certificate.match(CERT_BLOCK) || [];
  if (!blocks.length || blocks.length > 5) fail('Il certificato deve essere in formato PEM (da 1 a 5 certificati: prima quello del server, poi gli intermedi).');
  let certs;
  try { certs = blocks.map(b => new X509Certificate(b)); } catch { fail('Certificato non leggibile: usa il formato PEM (-----BEGIN CERTIFICATE-----).'); }
  if (/ENCRYPTED/.test(privateKey)) fail('La chiave privata è protetta da password: rimuovila prima di caricarla (openssl pkey -in chiave.pem -out chiave-senza-password.pem).');
  let key;
  try { key = createPrivateKey(privateKey); } catch { fail('Chiave privata non leggibile: usa il formato PEM senza password.'); }
  const type = key.asymmetricKeyType, details = key.asymmetricKeyDetails || {};
  if (type === 'rsa' ? details.modulusLength < 2048 : type !== 'ec' || !['prime256v1', 'secp384r1'].includes(details.namedCurve)) fail('Chiave non supportata: usa RSA da almeno 2048 bit oppure EC P-256/P-384.');
  const [leaf] = certs;
  if (!leaf.checkPrivateKey(key)) fail('La chiave privata non corrisponde al primo certificato. Il certificato del server deve essere il primo del file.');
  const now = Date.now();
  if (new Date(leaf.validTo).getTime() < now) fail('Il certificato è scaduto.');
  if (new Date(leaf.validFrom).getTime() > now + 86400000) fail('Il certificato non è ancora valido: controlla la data del server.');
  return { certPem: certs.map(c => c.toString().trim()).join('\n') + '\n', keyPem: key.export({ type: 'pkcs8', format: 'pem' }), info: describeCertificate(leaf) };
}

// ------------------------------------------------------------ self-signed (DER)
const len = n => n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]);
const der = (tag, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(body.length), body]); };
const oid = text => {
  const p = text.split('.').map(Number), out = [p[0] * 40 + p[1]];
  for (const n of p.slice(2)) { const stack = [n & 127]; for (let v = n >> 7; v; v >>= 7) stack.unshift((v & 127) | 128); out.push(...stack); }
  return der(0x06, Buffer.from(out));
};
const utc = date => der(0x17, Buffer.from(date.toISOString().replace(/^\d\d(\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d).*$/, '$1$2$3$4$5$6Z')));
const extension = (id, critical, value) => der(0x30, oid(id), ...(critical ? [der(0x01, Buffer.from([0xff]))] : []), der(0x04, value));

export function parseHosts(input) {
  const list = (Array.isArray(input) ? input : String(input ?? '').split(/[\s,;]+/)).map(x => String(x).trim()).filter(Boolean);
  if (!list.length) fail('Indica l’indirizzo (IP o nome) con cui i telefoni raggiungono il centralino.');
  if (list.length > 5) fail('Al massimo 5 indirizzi.');
  return [...new Set(list.map(h => hostname(h, 'Indirizzo del centralino')))];
}

export function generateSelfSigned(hosts, days = 1825) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const serial = randomBytes(16); serial[0] &= 0x7f; serial[0] |= 0x01;
  const name = der(0x30, der(0x31, der(0x30, oid('2.5.4.3'), der(0x0c, Buffer.from(hosts[0])))), der(0x31, der(0x30, oid('2.5.4.10'), der(0x0c, Buffer.from('Centralino')))));
  const san = der(0x30, ...hosts.map(h => isIP(h) === 4 ? der(0x87, Buffer.from(h.split('.').map(Number))) : der(0x82, Buffer.from(h))));
  const algorithm = der(0x30, oid('1.2.840.10045.4.3.2'));
  const start = new Date(Date.now() - 86400000), end = new Date(Date.now() + days * 86400000);
  const tbs = der(0x30,
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), algorithm, name,
    der(0x30, utc(start), utc(end)), name, publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, der(0x30,
      // Self-signed and marked as CA: Android only installs a certificate as trusted authority when cA is TRUE.
      extension('2.5.29.19', true, der(0x30, der(0x01, Buffer.from([0xff])))),
      extension('2.5.29.15', true, Buffer.from([0x03, 0x02, 0x02, 0x84])),
      extension('2.5.29.37', false, der(0x30, oid('1.3.6.1.5.5.7.3.1'), oid('1.3.6.1.5.5.7.3.2'))),
      extension('2.5.29.17', false, san))));
  const signature = sign('sha256', tbs, { key: privateKey, dsaEncoding: 'der' });
  const certificate = der(0x30, tbs, algorithm, der(0x03, Buffer.from([0]), signature));
  const b64 = certificate.toString('base64').match(/.{1,64}/g).join('\n');
  return { certificate: `-----BEGIN CERTIFICATE-----\n${b64}\n-----END CERTIFICATE-----\n`, privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

// ------------------------------------------------------------------- storage
export function stageCertificate(store, { certPem, keyPem, info }) {
  const root = tlsRoot(store), id = info.fingerprint.slice(0, 16) + '-' + randomBytes(3).toString('hex');
  mkdirSync(join(root, id), { recursive: true, mode: 0o700 });
  writeFileSync(join(root, id, 'server.key'), keyPem, { mode: 0o600 });
  writeFileSync(join(root, id, 'server.crt'), certPem, { mode: 0o600 });
  return { root, id };
}
export const discardStaged = staged => rmSync(join(staged.root, staged.id), { recursive: true, force: true });
function prune(root, keep) {
  for (const entry of readdirSync(root)) if (entry !== 'current' && entry !== keep) rmSync(join(root, entry), { recursive: true, force: true });
}
export function activateCertificate(staged) {
  const link = join(staged.root, 'current'), temp = join(staged.root, `.current-${randomBytes(4).toString('hex')}`);
  symlinkSync(staged.id, temp); renameSync(temp, link); prune(staged.root, staged.id);
}
export function removeCertificate(store) {
  rmSync(tlsRoot(store), { recursive: true, force: true });
}
export const certificateFile = store => join(tlsRoot(store), 'current', 'server.crt');
export function installedCertificate(store) {
  const file = certificateFile(store);
  if (!existsSync(file)) return null;
  try {
    const cert = new X509Certificate(readFileSync(file, 'utf8'));
    const key = createPrivateKey(readFileSync(join(tlsRoot(store), 'current', 'server.key'), 'utf8'));
    return { ...describeCertificate(cert), keyMatches: cert.checkPrivateKey(key), pem: cert.toString() };
  } catch { return { error: 'Certificato installato non leggibile: caricane uno nuovo.' }; }
}
export { AppError };

// ---------------------------------------------------------- install + probing
// Stages the pair, records its fingerprint in the state (one revision) and switches `current`.
// Replacing a certificate never changes the generated PJSIP files, so it never leaves changes pending.
export function installCertificate(store, pair, { label, actor = null, revision = null } = {}) {
  const staged = stageCertificate(store, pair);
  try {
    store.mutate(revision ?? store.get('state').revision, st => { st.security = { ...securityOf(st), certificate: pair.info.fingerprint }; }, label, false, actor);
  } catch (error) { discardStaged(staged); throw error; }
  activateCertificate(staged);
}
// Asks the TLS port which certificate it really presents (it may still be the one loaded at startup).
export const tlsProbe = (host, port, timeout = 1500) => new Promise(done => {
  let finished = false;
  const finish = value => { if (!finished) { finished = true; try { socket.destroy(); } catch {} done(value); } };
  const socket = tlsLib.connect({ host, port, rejectUnauthorized: false, minVersion: 'TLSv1.2', servername: /^\d+\.\d+\.\d+\.\d+$/.test(host) ? undefined : host, timeout });
  socket.once('secureConnect', () => finish({ listening: true, fingerprint: (socket.getPeerCertificate()?.fingerprint256 || '').replaceAll(':', '').toLowerCase() || null }));
  socket.once('error', error => finish({ listening: false, fingerprint: null, error: error.code || 'errore' }));
  socket.once('timeout', () => finish({ listening: false, fingerprint: null, error: 'timeout' }));
});
