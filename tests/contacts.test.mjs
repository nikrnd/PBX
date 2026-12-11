import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.mjs';
import { exportContacts } from '../server/contact-export.mjs';
import { phoneKey } from '../server/model.mjs';

const rev = f => f.app.store.get('state').revision;
const contacts = f => f.app.store.get('state').contacts;

test('contacts: a number is stored once, whatever the prefix', () => {
  assert.equal(phoneKey('+39 02 1234'), phoneKey('0039021234'));
  assert.equal(phoneKey('201'), '201');
});

test('API: import adds every internal by default, never duplicates, and refuses unknown numbers', async t => {
  const f = await fixture(t), admin = await f.login();
  const numbers = f.app.store.get('state').extensions.map(e => e.number);
  let r = await f.request('contacts/import', { method: 'POST', headers: admin, value: { revision: rev(f) } });
  assert.equal(r.status, 200, await r.text());
  let body = await r.json();
  assert.deepEqual(body.importResult, { added: numbers.length, skipped: 0 });
  assert.equal(contacts(f).length, numbers.length);
  // A second import does not duplicate anything.
  r = await f.request('contacts/import', { method: 'POST', headers: admin, value: { revision: rev(f) } });
  body = await r.json();
  assert.deepEqual(body.importResult, { added: 0, skipped: numbers.length });
  assert.equal(contacts(f).length, numbers.length);
  r = await f.request('contacts/import', { method: 'POST', headers: admin, value: { revision: rev(f), extensions: ['999'] } });
  assert.equal(r.status, 400);
  r = await f.request('contacts/import', { method: 'POST', headers: admin, value: { revision: rev(f), extensions: 'tutti' } });
  assert.equal(r.status, 400);
});

test('API: a new extension with "Aggiungi a contatti" is added to the address book once', async t => {
  const f = await fixture(t), admin = await f.login();
  let r = await f.request('extensions', { method: 'POST', headers: admin, value: { revision: rev(f), number: '240', name: 'Magazzino', enabled: true, addContact: true } });
  assert.equal(r.status, 200, await r.text());
  assert.equal(contacts(f).filter(c => c.phone === '240').length, 1);
  // Without the flag nothing is added.
  r = await f.request('extensions', { method: 'POST', headers: admin, value: { revision: rev(f), number: '241', name: 'Cucina', enabled: true, addContact: false } });
  assert.equal(r.status, 200);
  assert.equal(contacts(f).filter(c => c.phone === '241').length, 0);
  r = await f.request('extensions', { method: 'POST', headers: admin, value: { revision: rev(f), number: '242', name: 'Ufficio', enabled: true, addContact: 'si' } });
  assert.equal(r.status, 400);
});

test('API: a second contact with the same number is refused, editing the same contact is allowed', async t => {
  const f = await fixture(t), admin = await f.login();
  const value = { revision: rev(f), name: 'Mario', phone: '+39 02 555', company: '', email: '' };
  let r = await f.request('contacts', { method: 'POST', headers: admin, value });
  assert.equal(r.status, 200, await r.text());
  r = await f.request('contacts', { method: 'POST', headers: admin, value: { ...value, revision: rev(f), name: 'Mario bis', phone: '0039 02 555' } });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).code, 'duplicate_contact');
  const id = contacts(f).find(c => c.name === 'Mario').id;
  r = await f.request(`contacts/${id}`, { method: 'PUT', headers: admin, value: { ...value, revision: rev(f), name: 'Mario Rossi' } });
  assert.equal(r.status, 200, await r.text());
});

test('API: export returns the three formats, the vCard is escaped and the spreadsheet files are protected', async t => {
  const f = await fixture(t), admin = await f.login();
  await f.request('contacts', { method: 'POST', headers: admin, value: { revision: rev(f), name: '=HYPERLINK("x")', phone: '+390212345', company: 'ACME; srl', email: 'a@b.it' } });
  let r = await f.request('contacts/export?format=vcard', { headers: admin });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /centralino-rubrica\.vcf/);
  const vcf = await r.text();
  assert.match(vcf, /BEGIN:VCARD\r\nVERSION:3\.0/);
  assert.match(vcf, /ORG:ACME\; srl/);
  assert.match(vcf, /TEL;TYPE=CELL:\+390212345/);
  for (const format of ['excel', 'google']) {
    r = await f.request(`contacts/export?format=${format}`, { headers: admin });
    assert.equal(r.status, 200, format);
    const csv = await r.text();
    assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM for Excel');
    assert.match(csv, /"'=HYPERLINK/, `${format}: formula neutralised`);
    assert.match(csv, /\+390212345/, `${format}: phone kept as written`);
  }
  r = await f.request('contacts/export?format=pdf', { headers: admin });
  assert.equal(r.status, 400);
});

test('API: export and import stay with administrators', async t => {
  const f = await fixture(t), admin = await f.login();
  const { addUser } = await import('./helpers.mjs');
  const { credentials } = await addUser(f), manager = await f.login(credentials);
  let r = await f.request('contacts/export?format=vcard', { headers: manager });
  assert.equal(r.status, 403);
  r = await f.request('contacts/import', { method: 'POST', headers: manager, value: { revision: rev(f) } });
  assert.equal(r.status, 403);
});

test('exports are sorted and empty address books still produce valid files', () => {
  const list = [{ name: 'Zeta', company: '', phone: '202', email: '' }, { name: 'Alfa', company: '', phone: '201', email: '' }];
  const vcf = exportContacts(list, 'vcard').body;
  assert.ok(vcf.indexOf('FN:Alfa') < vcf.indexOf('FN:Zeta'));
  assert.equal(exportContacts([], 'vcard').body, '');
  assert.equal(exportContacts([], 'excel').body, '\uFEFF"Nome";"Azienda";"Telefono";"Email"\r\n');
});
