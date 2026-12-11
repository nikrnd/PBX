import { isIP } from 'node:net';
import { fail } from './model.mjs';

export const DEFAULT_SIP_CIDRS = '127.0.0.1/32,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16';
const normalizedAddress = address => (address || '').replace(/^::ffff:/i, '');
export function privateAddress(address) {
  const value = (address || '').replace(/^::ffff:/i, '').split('%')[0];
  if (isIP(value) === 4) { const [a,b] = value.split('.').map(Number); return a === 127 || a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31 || a === 169 && b === 254 || a === 100 && b >= 64 && b <= 127; }
  return isIP(value) === 6 && (value === '::1' || /^f[cd]/i.test(value) || /^fe[89ab]/i.test(value));
}
export function sipCidrs(value = process.env.CENTRALINO_SIP_ALLOWED_CIDRS || DEFAULT_SIP_CIDRS) {
  const entries = value.split(',').map(x => x.trim());
  // Explicit opt-in for roaming SIP clients. Endpoint authentication remains
  // mandatory in renderConfig; the default source restrictions stay unchanged.
  if (!entries.length || entries.length > 32 || entries.some(x => { if (x === '0.0.0.0/0') return false; const [ip, mask, extra] = x.split('/'); return extra !== undefined || isIP(ip) !== 4 || !/^(?:[89]|[12]\d|3[0-2])$/.test(mask || ''); })) throw new Error('CENTRALINO_SIP_ALLOWED_CIDRS: usa da 1 a 32 reti IPv4 CIDR, con prefissi da /8 a /32, oppure 0.0.0.0/0 per qualsiasi IPv4 con autenticazione SIP.');
  return [...new Set(entries)];
}
export function trustedProxyIps(value = '') {
  if (typeof value !== 'string' || value.length > 512) throw new Error('CENTRALINO_TRUSTED_PROXY_IPS: usa una lista di IPv4 privati esatti.');
  if (!value.trim()) return [];
  const addresses = value.split(',').map(x => x.trim());
  if (addresses.length > 16 || addresses.some(x => isIP(x) !== 4 || !privateAddress(x))) throw new Error('CENTRALINO_TRUSTED_PROXY_IPS: usa al massimo 16 IPv4 privati esatti, senza reti CIDR o nomi host.');
  return [...new Set(addresses)];
}
export function trustedProxyPeer(req, proxyIps = []) {
  const peer = normalizedAddress(req.socket.remoteAddress);
  return ['127.0.0.1', '::1'].includes(peer) || proxyIps.includes(peer);
}
export function deploymentGuard({ internet, origin, bind, mfa, proxyIps = [] }) {
  if (!internet) {
    if (proxyIps.length) throw new Error('I proxy espliciti richiedono il profilo Internet HTTPS con 2FA.');
    return;
  }
  if (origin.protocol !== 'https:') throw new Error('Profilo Internet: CENTRALINO_ORIGIN deve usare HTTPS.');
  if (bind !== '127.0.0.1' && !(bind === '0.0.0.0' && proxyIps.length)) throw new Error('Profilo Internet: usa BIND_ADDRESS=127.0.0.1 per il proxy locale, oppure 0.0.0.0 con CENTRALINO_TRUSTED_PROXY_IPS per il proxy esterno.');
  if (!mfa) throw new Error('Profilo Internet: configura prima 2FA con il comando mfa del servizio setup.');
}
export function clientAddress(req, trustProxy, proxyIps = []) {
  const peer = normalizedAddress(req.socket.remoteAddress) || 'unknown';
  if (!trustProxy || !trustedProxyPeer(req, proxyIps)) return peer;
  // Traverse from the actual TCP peer toward the visitor, skipping only
  // explicitly trusted proxies. Stop at the first untrusted address: any
  // prefix to its left may have been supplied by that client.
  const header = req.headers['x-forwarded-for'];
  if (typeof header !== 'string' || header.length > 1024) fail('Proxy non valido.', 400);
  const chain = header.split(',').map(x => x.trim());
  if (!chain.length || chain.length > 16 || chain.some(x => !isIP(x))) fail('Proxy non valido.', 400);
  for (const address of chain.reverse()) {
    const normalized = normalizedAddress(address);
    if (!['127.0.0.1', '::1'].includes(normalized) && !proxyIps.includes(normalized)) return normalized;
  }
  fail('Proxy non valido: manca un indirizzo client verificabile.', 400);
}
export function consumeBudget(store, key, limit, duration, now = Date.now()) {
  store.db.prepare('DELETE FROM attempts WHERE reset<=?').run(now);
  const entry = store.db.prepare('SELECT * FROM attempts WHERE key=?').get(key);
  if (entry?.count >= limit) return false;
  // Bound disk use even with a large number of source addresses.
  if (!entry && store.db.prepare('SELECT count(*) AS n FROM attempts').get().n >= 2048) return false;
  store.db.prepare('INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(key, now + duration);
  return true;
}
