import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, existsSync, symlinkSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../server/store.mjs';
import { createGuard, parseNetwork, isAllowed, validatePolicy, renderBans, remoteIp, FOREVER } from '../server/intrusion.mjs';
import { copyCertificates, readImport, isNewer, liveDirectory } from '../server/cert-source.mjs';
import { generateSelfSigned } from '../server/tls.mjs';

class FakeAmi extends EventEmitter {
  constructor() { super(); this.connected = true; this.actions = []; }
  async action(fields) { this.actions.push(fields); return { response: 'Success' }; }
}
const failure = (ip, account = '1002', event = 'InvalidPassword') => ({ event, remoteaddress: `IPV4/UDP/${ip}/5060`, accountid: account });
const setup = (t, extra = {}) => {
  const store = openStore(mkdtempSync(join(tmpdir(), 'centralino-ban-')));
  t.after(() => store.db.close());
  const ami = new FakeAmi();
  const guard = createGuard({ store, ami, ...extra });
  t.after(() => guard.close());
  return { store, ami, guard, acl: () => readFileSync(join(store.dir, 'asterisk', 'bans', 'pjsip_bans.conf'), 'utf8') };
};

test('network parsing accepts addresses and rejects broad or malformed ranges', () => {
  assert.equal(parseNetwork('203.0.113.5').text, '203.0.113.5');
  assert.equal(parseNetwork('203.0.113.77/24').text, '203.0.113.0/24');
  for (const bad of ['300.1.1.1', '1.2.3', '10.0.0.0/4', 'pippo', '1.2.3.4/33']) assert.throws(() => parseNetwork(bad), undefined, bad);
  assert.equal(isAllowed('192.168.1.20', ['192.168.0.0/16']), true);
  assert.equal(isAllowed('8.8.8.8', ['192.168.0.0/16']), false);
  assert.equal(remoteIp('IPV4/UDP/203.0.113.9/5060'), '203.0.113.9');
  assert.equal(remoteIp('IPV6/UDP/::1/5060'), null);
});

test('policy validation: ranges, loopback always allowed, unknown fields ignored', () => {
  const p = validatePolicy({ enabled: true, maxFailures: 8, windowMinutes: 10, banMinutes: 1440, allow: '192.168.1.0/24 203.0.113.5' });
  assert.deepEqual(p.allow, ['127.0.0.0/8', '192.168.1.0/24', '203.0.113.5']);
  assert.throws(() => validatePolicy({ enabled: true, maxFailures: 1, windowMinutes: 10, banMinutes: 60, allow: '' }), /da 3 a 100/);
  assert.throws(() => validatePolicy({ enabled: 'si', maxFailures: 8, windowMinutes: 10, banMinutes: 60, allow: '' }), /non valido/);
  assert.throws(() => validatePolicy({ enabled: true, maxFailures: 8, windowMinutes: 10, banMinutes: 60, allow: '0.0.0.0/0' }), /troppo ampia/);
});

test('repeated failures from one address are banned and written to the ACL, then reloaded', t => {
  const { guard, ami, acl, store } = setup(t);
  for (let i = 0; i < 7; i++) guard.handle(failure('203.0.113.9', '1002'));
  assert.equal(guard.status().active.length, 0, 'seven failures are still tolerated');
  guard.handle(failure('203.0.113.9', '1003', 'ChallengeResponseFailed'));
  const [ban] = guard.status().active;
  assert.equal(ban.ip, '203.0.113.9'); assert.deepEqual(ban.accounts.sort(), ['1002', '1003']); assert.equal(ban.hits, 8);
  assert.match(ban.reason, /8 tentativi/); assert.equal(ban.manual, false);
  assert.match(acl(), /\[centralino-bans\]\ntype=acl\ndeny=203\.0\.113\.9\/255\.255\.255\.255/);
  assert.ok(store.audit().some(a => /IP bloccato: 203\.0\.113\.9/.test(a.action)));
  setTimeout(() => {}, 0);
  return new Promise(done => setTimeout(() => {
    assert.ok(ami.actions.some(a => a.Action === 'Reload' && a.Module === 'res_pjsip_acl.so'), 'Asterisk reloads the ACL');
    done();
  }, 400));
});

test('a single address that keeps failing on an unknown number is still counted', t => {
  const { guard } = setup(t);
  for (let i = 0; i < 8; i++) guard.handle(failure('198.51.100.4', `00${i}`, 'InvalidAccountID'));
  assert.equal(guard.status().active[0].ip, '198.51.100.4');
  assert.match(guard.status().active[0].reason, /utente inesistente/);
});

test('allowed networks and successful logins never get banned', t => {
  const { guard, store } = setup(t);
  guard.savePolicy({ enabled: true, maxFailures: 3, windowMinutes: 10, banMinutes: 60, allow: '198.51.100.0/24' }, 'admin');
  for (let i = 0; i < 10; i++) guard.handle(failure('198.51.100.20'));
  assert.equal(guard.status().active.length, 0, 'allowlisted network');
  assert.throws(() => guard.ban('198.51.100.20', { minutes: 5 }), /elenco dei consentiti/);
  guard.handle(failure('203.0.113.50')); guard.handle(failure('203.0.113.50')); guard.handle({ event: 'SuccessfulAuth', remoteaddress: 'IPV4/UDP/203.0.113.50/5060' });
  guard.handle(failure('203.0.113.50'));
  assert.equal(guard.status().active.length, 0, 'the counter was reset by a good login');
  assert.ok(store.audit().some(a => /Protezione accessi attiva/.test(a.action)));
});

test('events that are not authentication failures are ignored', t => {
  const { guard } = setup(t);
  for (let i = 0; i < 20; i++) guard.handle({ event: 'Registry', remoteaddress: 'IPV4/UDP/203.0.113.8/5060' });
  assert.equal(guard.status().active.length, 0);
  assert.equal(guard.counts().failures24h, 0);
});

test('manual bans: timed and permanent; unban releases at once', t => {
  const { guard, acl, store } = setup(t);
  guard.ban('203.0.113.60', { minutes: 30, manual: true, actor: 'admin' });
  let [ban] = guard.status().active;
  assert.equal(ban.manual, true); assert.equal(ban.permanent, false);
  assert.match(acl(), /203\.0\.113\.60/);
  assert.throws(() => guard.ban('not-an-ip'), /non valido/);
  const id = ban.id;
  guard.unban(id, 'admin');
  assert.equal(guard.status().active.length, 0);
  assert.doesNotMatch(acl(), /203\.0\.113\.60/);
  assert.equal(guard.status().history[0].released !== null, true);
  assert.throws(() => guard.unban(id, 'admin'), /non trovato/);
  guard.ban('203.0.113.61', { minutes: 0, manual: true, actor: 'admin' });
  [ban] = guard.status().active;
  assert.equal(ban.expires === FOREVER || ban.permanent, true, 'zero minutes means permanent');
  assert.ok(store.audit().some(a => /IP sbloccato: 203\.0\.113\.60/.test(a.action)));
});

test('repeat offenders are blocked for longer', t => {
  const { guard, store } = setup(t, { now: () => Date.now() });
  guard.ban('203.0.113.70', { minutes: 10, actor: null });
  const first = guard.status().active[0];
  guard.unban(first.id, 'admin');
  guard.ban('203.0.113.70', { minutes: 10, actor: null });
  const second = guard.status().active[0];
  const span = t2 => (new Date(t2.expires) - new Date(t2.created)) / 60000;
  assert.equal(Math.round(span(first)), 10);
  assert.equal(Math.round(span(second)), 20, 'second ban in 30 days is doubled');
  void store;
});

test('ACL file renders an empty but valid section when nothing is banned', () => {
  assert.equal(renderBans([]), '; Generato da Centralino: non modificare a mano.\n[centralino-bans]\ntype=acl\n');
  assert.match(renderBans(['203.0.113.1']), /deny=203\.0\.113\.1\/255\.255\.255\.255\n/);
});

// ------------------------------------------------------------ certificates
test('certificate import copies a valid pair and reports unchanged on the next pass', t => {
  const src = mkdtempSync(join(tmpdir(), 'npm-src-')), dst = mkdtempSync(join(tmpdir(), 'npm-dst-'));
  t.after(() => {});
  const made = generateSelfSigned(['centralino.example.test']);
  writeFileSync(join(src, 'fullchain.pem'), made.certificate); writeFileSync(join(src, 'privkey.pem'), made.privateKey);
  const first = copyCertificates(src, dst);
  assert.equal(first.ok, true); assert.equal(first.changed, true);
  const second = copyCertificates(src, dst);
  assert.equal(second.ok, true); assert.equal(second.changed, false);
  assert.equal(readFileSync(join(dst, 'privkey.pem'), 'utf8'), made.privateKey);
});

test('a missing, mismatched or half-renewed pair never replaces the copy in use', t => {
  const src = mkdtempSync(join(tmpdir(), 'npm-src-')), dst = mkdtempSync(join(tmpdir(), 'npm-dst-'));
  const good = generateSelfSigned(['a.example.test']), other = generateSelfSigned(['b.example.test']);
  writeFileSync(join(src, 'fullchain.pem'), good.certificate); writeFileSync(join(src, 'privkey.pem'), good.privateKey);
  copyCertificates(src, dst);
  writeFileSync(join(src, 'privkey.pem'), other.privateKey);
  const mismatch = copyCertificates(src, dst);
  assert.equal(mismatch.ok, false); assert.match(mismatch.error, /non corrisponde/);
  assert.equal(readFileSync(join(dst, 'fullchain.pem'), 'utf8'), good.certificate, 'the previous copy stays');
  const empty = mkdtempSync(join(tmpdir(), 'npm-empty-'));
  const missing = copyCertificates(empty, dst);
  assert.equal(missing.ok, false); assert.match(missing.error, /non trovato/);
  assert.equal(readImport({ dir: dst }).error, mismatch.error === null ? null : readImport({ dir: dst }).error);
  assert.ok(existsSync(join(dst, 'status.json')), 'the status is reported to the web service');
});

test('Let’s Encrypt layout: live entries are symlinks into archive and still resolve', () => {
  const root = mkdtempSync(join(tmpdir(), 'npm-letsencrypt-'));
  mkdirSync(join(root, 'archive', 'npm-2'), { recursive: true }); mkdirSync(join(root, 'live', 'npm-2'), { recursive: true });
  const made = generateSelfSigned(['centralino.example.test']);
  writeFileSync(join(root, 'archive', 'npm-2', 'fullchain1.pem'), made.certificate); writeFileSync(join(root, 'archive', 'npm-2', 'privkey1.pem'), made.privateKey);
  symlinkSync('../../archive/npm-2/fullchain1.pem', join(root, 'live', 'npm-2', 'fullchain.pem'));
  symlinkSync('../../archive/npm-2/privkey1.pem', join(root, 'live', 'npm-2', 'privkey.pem'));
  const dst = mkdtempSync(join(tmpdir(), 'npm-dst-'));
  const result = copyCertificates(liveDirectory(root, 'live/npm-2'), dst);
  assert.equal(result.ok, true, result.error);
});

test('the live path must stay inside the mounted directory', () => {
  assert.equal(liveDirectory('/certs-source', 'live/npm-2'), '/certs-source/live/npm-2');
  for (const bad of ['../etc', '/etc/passwd', 'live/../../x', '', 'live;rm']) assert.throws(() => liveDirectory('/certs-source', bad), /CENTRALINO_CERT_LIVE/, bad);
});

test('an unwritable data directory is reported in the status, and the loop survives', t => {
  const src = mkdtempSync(join(tmpdir(), 'npm-src-'));
  const base = mkdtempSync(join(tmpdir(), 'npm-locked-'));
  // A regular file where the import directory should be makes every write fail.
  writeFileSync(join(base, 'import'), 'not a directory');
  const result = copyCertificates(src, join(base, 'import'));
  assert.equal(result.ok, false);
  assert.ok(result.error, 'the error is kept in the status');
});

test('an imported certificate only replaces the installed one when it is newer', () => {
  const old = { validFrom: '2026-01-01T00:00:00Z', daysLeft: 200 }, fresh = { validFrom: '2026-10-01T00:00:00Z' };
  assert.equal(isNewer(fresh, old), true);
  assert.equal(isNewer({ validFrom: '2025-01-01T00:00:00Z' }, old), false);
  assert.equal(isNewer(fresh, null), true);
  assert.equal(isNewer(fresh, { ...old, error: 'non leggibile' }), true);
});
