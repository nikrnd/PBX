import { AppError } from './model.mjs';

// Address book export in three common formats. Free text is never read as a formula by spreadsheets;
// phone numbers are kept as written, because a leading "+" is part of the number.
export const EXPORT_FORMATS = Object.freeze(['vcard', 'excel', 'google']);

const byName = contacts => [...contacts].sort((a, b) => a.name.localeCompare(b.name, 'it'));
const safeText = value => { const text = String(value ?? ''); return /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text; };
const csvCell = (value, raw) => `"${(raw ? String(value ?? '') : safeText(value)).replace(/"/g, '""')}"`;
const vcardText = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

function vcard(contacts) {
  if (!contacts.length) return '';
  return byName(contacts).map(c => [
    'BEGIN:VCARD', 'VERSION:3.0',
    `N:;${vcardText(c.name)};;;`,
    `FN:${vcardText(c.name)}`,
    ...(c.company ? [`ORG:${vcardText(c.company)}`] : []),
    `TEL;TYPE=CELL:${c.phone}`,
    ...(c.email ? [`EMAIL:${vcardText(c.email)}`] : []),
    'END:VCARD',
  ].join('\r\n')).join('\r\n') + '\r\n';
}

// columns: [title, value, isPhone]. Phone numbers are written raw.
function table(contacts, separator, columns) {
  const header = columns.map(([title]) => csvCell(title, true)).join(separator);
  const rows = byName(contacts).map(c => columns.map(([, get, raw]) => csvCell(get(c), raw)).join(separator));
  return '\uFEFF' + [header, ...rows].join('\r\n') + '\r\n';
}

export function exportContacts(contacts, format = 'vcard') {
  if (format === 'vcard') return { name: 'centralino-rubrica.vcf', type: 'text/vcard; charset=utf-8', body: vcard(contacts) };
  if (format === 'excel') return {
    name: 'centralino-rubrica-excel.csv', type: 'text/csv; charset=utf-8',
    body: table(contacts, ';', [['Nome', c => c.name], ['Azienda', c => c.company], ['Telefono', c => c.phone, true], ['Email', c => c.email]]),
  };
  if (format === 'google') return {
    name: 'centralino-rubrica-google.csv', type: 'text/csv; charset=utf-8',
    body: table(contacts, ',', [['Name', c => c.name], ['Given Name', c => c.name], ['Organization 1 - Name', c => c.company], ['Phone 1 - Type', () => 'Other', true], ['Phone 1 - Value', c => c.phone, true], ['E-mail 1 - Value', c => c.email]]),
  };
  throw new AppError('Formato di esportazione non supportato.', 400, 'bad_format');
}
