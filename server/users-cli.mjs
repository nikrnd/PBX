import './dotenv-autoload.mjs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { prompter } from './cli.mjs';
import { ROLES, ROLE_LABELS } from './permissions.mjs';
import { migrateLegacyAdmin, createUser, updateUser, resetPassword, removeUser, validatePassword } from './users.mjs';

// Recovery and scripting tool for user accounts. Day-to-day administration
// happens in the console (section Utenti).
process.umask(0o077);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const usage = `Uso: npm run users -- <comando> [argomenti]
  list                         elenca gli utenti
  add <utente> <admin|manager> crea un utente (password chiesta, vuota = generata)
  passwd <utente>              reimposta la password (l’utente dovrà cambiarla)
  role <utente> <ruolo>        cambia ruolo
  enable <utente>              riattiva un account
  disable <utente>             disattiva un account e chiude le sue sessioni
  delete <utente>              elimina un account
  unlock                       azzera i blocchi di accesso per troppi tentativi`;
const store = openStore(process.env.CENTRALINO_DATA_DIR || join(root, '.data'));
let prompt;
const find = name => store.users.byUsername(name) ?? (() => { throw new Error(`Utente non trovato: ${name}`); })();
async function chosenPassword(username) {
  prompt ??= prompter();
  const first = await prompt.secret('Password (almeno 14 caratteri, vuoto = genera): ');
  if (!first) return undefined;
  validatePassword(first, username);
  if (first !== await prompt.secret('Ripeti la password: ')) throw new Error('Le password non coincidono.');
  return first;
}
try {
  const [command, a, b] = process.argv.slice(2);
  migrateLegacyAdmin(store);
  if (command === 'list') {
    for (const u of store.users.all()) console.log(`${u.username.padEnd(20)} ${ROLE_LABELS[u.role].padEnd(15)} ${u.enabled ? 'attivo    ' : 'DISATTIVO '} 2FA ${u.mfa ? 'sì' : 'no'}  ultimo accesso: ${u.lastLogin ?? 'mai'}`);
  } else if (command === 'add') {
    if (!a || !ROLES.includes(b)) throw new Error(usage);
    const { user, password } = await createUser(store, { username: a, displayName: a, role: b, password: await chosenPassword(a), actor: 'console locale' });
    console.log(`Utente ${user.username} creato (${ROLE_LABELS[user.role]}). Al primo accesso dovrà cambiare la password.`);
    if (password) console.log(`Password generata, mostrata solo ora: ${password}`);
  } else if (command === 'passwd') {
    const user = find(a), { password } = await resetPassword(store, user.id, { password: await chosenPassword(user.username) });
    console.log(`Password di ${user.username} reimpostata; sessioni chiuse. Dovrà cambiarla al prossimo accesso.`);
    if (password) console.log(`Password generata, mostrata solo ora: ${password}`);
  } else if (command === 'role') {
    if (!ROLES.includes(b)) throw new Error(usage);
    const user = find(a); updateUser(store, user.id, { role: b }); console.log('Ruolo aggiornato.');
  } else if (command === 'enable' || command === 'disable') {
    const user = find(a); updateUser(store, user.id, { enabled: command === 'enable' }); console.log(command === 'enable' ? 'Account riattivato.' : 'Account disattivato; sessioni chiuse.');
  } else if (command === 'delete') {
    const user = find(a); prompt ??= prompter();
    if ((await prompt.ask(`Eliminare ${user.username}? Digita il nome utente per confermare: `)).trim() !== user.username) throw new Error('Operazione annullata.');
    removeUser(store, user.id); console.log('Utente eliminato.');
  } else if (command === 'unlock') {
    store.db.prepare("DELETE FROM attempts WHERE key LIKE 'failed:%' OR key LIKE 'failed-user:%' OR key LIKE 'login:%'").run(); store.log('Blocchi di accesso azzerati dalla console locale'); console.log('Blocchi di accesso azzerati.');
  } else throw new Error(usage);
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { prompt?.close(); store.db.close(); }
