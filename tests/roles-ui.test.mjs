import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('manager sees only the sections and buttons the server allows', async t => {
  const f = await fixture(t), { credentials } = await addUser(f), u = await ui(t, f, 'extensions', credentials);
  assert.deepEqual(u.nav(), ['Panoramica', 'Chiamate', 'Interni', 'Account', 'Guida rapida']);
  assert.match(u.$('.profile').textContent, /mario/); assert.match(u.$('.profile').textContent, /Manager/);
  assert.ok(u.$('[data-action="extension-new"]')); assert.ok(u.$('[data-action="provision"]'));
  for (const action of ['extension-edit', 'extension-delete', 'dial', 'contact-new', 'search']) assert.equal(u.$(`[data-action="${action}"]`), null, action);
  u.w.location.hash = '#users'; await until(() => u.$('#page-title')?.textContent !== 'Utenti' && u.$('#page-title'));
  assert.notEqual(u.$('#page-title').textContent, 'Utenti'); u.w.location.hash = '#settings'; await tick(); assert.notEqual(u.$('#page-title').textContent, 'Impostazioni');
});

test('manager creates an extension and reads credentials through the interface', async t => {
  const f = await fixture(t), { credentials } = await addUser(f), u = await ui(t, f, 'extensions', credentials);
  u.$('[data-action="extension-new"]').click(); const form = u.$('#extension-form');
  u.set(form, 'number', '210'); u.set(form, 'name', 'Magazzino'); u.submit(form);
  await until(() => f.app.store.get('state').extensions.some(e => e.number === '210'));
  await until(() => !u.$('#modal').open);
  u.$('[data-action="provision"]').click(); await until(() => u.$('#modal').textContent.includes('Magazzino'));
  assert.ok(u.$('#modal').textContent.includes(f.app.store.get('state').extensions.find(e => e.number === '210').secret));
});

test('administrator manages users from the console and the password is shown once', async t => {
  const f = await fixture(t), u = await ui(t, f, 'users');
  assert.ok(u.nav().includes('Utenti')); await until(() => u.$('.user-table'));
  assert.match(u.$('.user-table').textContent, /admin/);
  u.$('[data-action="user-new"]').click(); const form = u.$('#user-form');
  u.set(form, 'username', 'giulia'); u.set(form, 'displayName', 'Giulia Verdi'); u.set(form, 'role', 'manager'); u.submit(form);
  await until(() => u.$('#modal .secret-row code')); const password = u.$('#modal .secret-row code').textContent;
  assert.match(password, /^[A-Za-z0-9]{5}(-[A-Za-z0-9]{5}){3}$/);
  const created = f.app.store.users.byUsername('giulia'); assert.equal(created.role, 'manager');
  u.$('#modal [data-action="close"]').click(); await until(() => u.$$('.user-table tbody tr').length === 2);
  assert.ok(!u.$('#app').textContent.includes(password));
  // The administrator cannot delete or reset themselves from the table.
  const own = u.$$('.user-table tbody tr').find(r => r.textContent.includes('tu')); assert.equal(own.querySelector('[data-action="user-delete"]'), null);
  u.$(`[data-action="user-delete"][data-id="${created.id}"]`).click(); await until(() => u.$('[data-action="user-confirm"]'));
  u.$('[data-action="user-confirm"]').click(); await until(() => !f.app.store.users.byUsername('giulia'));
});

test('an account with an administrator-issued password is asked to choose its own before entering', async t => {
  const f = await fixture(t), { credentials } = await addUser(f, { mustChange: true }), u = await ui(t, f, 'overview', false);
  const form = u.$('#login-form'); u.set(form, 'username', 'mario'); u.set(form, 'password', credentials.password); u.submit(form);
  await until(() => u.$('#password-form')); assert.equal(u.$('.sidebar'), null);
  const pw = u.$('#password-form'); u.set(pw, 'current', credentials.password); u.set(pw, 'password', 'my-own-long-password-1'); u.set(pw, 'confirm', 'different-long-password-2'); u.submit(pw);
  await until(() => pw.querySelector('.error').textContent.includes('non coincidono'));
  u.set(pw, 'confirm', 'my-own-long-password-1'); u.submit(pw);
  await until(() => u.$('.sidebar')); assert.equal(f.app.store.users.byUsername('mario').mustChange, false);
});

test('account page lets a user change their password', async t => {
  const f = await fixture(t), { credentials } = await addUser(f), u = await ui(t, f, 'account', credentials);
  const form = u.$('#password-form'); u.set(form, 'current', credentials.password); u.set(form, 'password', 'a-new-long-password-5'); u.set(form, 'confirm', 'a-new-long-password-5'); u.submit(form);
  await until(() => u.$('#toast').textContent.includes('Password aggiornata'));
  assert.equal((await f.request('login', { method: 'POST', value: { username: 'mario', password: 'a-new-long-password-5' } })).status, 200);
});
