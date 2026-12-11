import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { fixture, addUser } from './helpers.mjs';

const html = readFileSync('dist/index.html', 'utf8'), script = readFileSync('dist/app.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
async function until(fn) { const end = Date.now() + 6000; while (!fn()) { if (Date.now() > end) throw new Error('UI condition timed out'); await tick(); } }
async function ui(t, f, page, credentials) {
  const auth = credentials === false ? {} : await f.login(credentials || {});
  const dom = new JSDOM(html, { url: `http://127.0.0.1:8080/#${page}`, runScripts: 'outside-only', pretendToBeVisual: true });
  t.after(() => dom.window.close()); const w = dom.window;
  w.structuredClone = structuredClone; w.AbortSignal = AbortSignal; w.scrollTo = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; this.dispatchEvent(new w.Event('close')); };
  w.fetch = async (path, options = {}) => {
    const r = await f.request(path.slice('/api/'.length), { method: options.method, headers: { ...(auth.Cookie ? { Cookie: auth.Cookie } : {}), ...options.headers }, ...(options.body ? { value: JSON.parse(options.body) } : {}) });
    const cookie = r.headers.get('set-cookie'); if (cookie) auth.Cookie = cookie.split(';')[0]; return r;
  };
  w.eval(script);
  await until(() => w.document.querySelector(credentials === false ? '#login-form' : '.sidebar'));
  const set = (form, name, value) => { const input = form.querySelector(`[name="${name}"]`); assert.ok(input, name); input.value = value; };
  const submit = form => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { w, set, submit, $: s => w.document.querySelector(s), $$: s => [...w.document.querySelectorAll(s)], nav: () => [...w.document.querySelectorAll('.nav a')].map(a => a.textContent.replace(/\d+$/, '').trim()) };
}


test('security card: manager has no entry; admin generates a certificate and enables TLS + SRTP from the UI', async t => {
  const f = await fixture(t), { credentials } = await addUser(f), m = await ui(t, f, 'overview', credentials);
  assert.equal(m.nav().includes('Sicurezza'), false);
  m.w.location.hash = '#security'; await tick(); assert.notEqual(m.$('#page-title').textContent, 'Sicurezza');
  const u = await ui(t, f, 'security');
  assert.ok(u.nav().includes('Sicurezza'));
  await until(() => u.$('#security-form'));
  u.$('[data-action="cert-generate"]').click(); const gen = u.$('#cert-generate-form');
  u.set(gen, 'hosts', 'pbx.example.test 192.168.1.10'); u.submit(gen);
  await until(() => f.app.store.get('state').security.certificate);
  await until(() => u.$('.cert-summary'));
  assert.match(u.$('.cert-summary').textContent, /pbx\.example\.test/); assert.match(u.$('.cert-summary').textContent, /Autofirmato|EC prime256v1/);
  await until(() => !u.$('#modal').open);
  const form = u.$('#security-form'); u.set(form, 'transport', 'both'); u.set(form, 'srtp', 'optional'); u.submit(form);
  await until(() => f.app.store.get('state').security.transport === 'both');
  assert.equal(f.app.store.get('state').security.srtp, 'optional');
  await until(() => u.$('#security-form [name="transport"]').value === 'both');
  assert.equal(u.$$('#security-form textarea').length, 0);
  u.$('[data-action="cert-upload"]').click(); assert.equal(u.$$('#cert-upload-form textarea').length, 2);
  assert.equal(u.$('#cert-upload-form textarea[name="key"]').getAttribute('autocomplete'), 'off');
});

test('user dialog is built for small screens: short role labels, explained below, no oversized options', async t => {
  const f = await fixture(t), u = await ui(t, f, 'users');
  await until(() => u.$('[data-action="user-new"]')); u.$('[data-action="user-new"]').click();
  const options = u.$$('#user-form select[name="role"] option').map(o => o.textContent);
  assert.deepEqual(options, ['Manager', 'Amministratore']);
  assert.ok(u.$('#user-form button[type="submit"]').textContent.includes('Crea utente'));
  assert.ok(u.$$('.user-table td.u-person').length >= 1);
  const css = readFileSync('dist/styles.css', 'utf8'); assert.match(css, /dialog>form\{min-width:0/); assert.match(css, /\.user-table tr\{display:flex/);
});

test('protection card: lists blocks, unblocks from the console, and offers the Nginx Proxy Manager certificate', async t => {
  const f = await fixture(t), u = await ui(t, f, 'security');
  f.app.guard.ban('203.0.113.99', { minutes: 60, manual: true, actor: 'admin' });
  await until(() => u.$('#intrusion-form'));
  assert.match(u.$('.protection').textContent, /203\.0\.113\.99/);
  assert.match(u.$('#intrusion-form').textContent, /Protezione/);
  const unlock = u.$('[data-action="intrusion-unban"]'); assert.ok(unlock);
  unlock.click();
  await until(() => f.app.guard.status().active.length === 0);
  assert.doesNotMatch(readFileSync(join(f.directory, 'asterisk', 'bans', 'pjsip_bans.conf'), 'utf8'), /203\.0\.113\.99/);
  u.$('[data-action="intrusion-ban"]').click();
  const ban = u.$('#ban-form'); assert.ok(ban);
  u.set(ban, 'ip', '198.51.100.8'); u.set(ban, 'minutes', '30'); u.submit(ban);
  await until(() => f.app.guard.status().active.some(b => b.ip === '198.51.100.8'));
  await until(() => !u.$('#modal').open);
  // Without the Nginx Proxy Manager copy the card explains how to enable it.
  // The certificate section explains the certsync toggle, and the automatic source is disabled until certsync runs.
  const certificate = u.$$('.sec').find(s => s.textContent.includes('Certificato del server'));
  assert.match(certificate.textContent, /certsync/);
  assert.ok(certificate.querySelector('[data-value="npm"][disabled]'));
});
