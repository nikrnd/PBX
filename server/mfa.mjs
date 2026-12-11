import './dotenv-autoload.mjs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { totpCounter, newMfaSecret, newRecoveryCodes, formatRecovery, mfaRecord, otpauthUri, revokeSessions } from './auth.mjs';
import { prompter } from './cli.mjs';
import { migrateLegacyAdmin } from './users.mjs';

process.umask(0o077);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const store = openStore(process.env.CENTRALINO_DATA_DIR || join(root, '.data'));
let prompt;
try {
  const [action = 'status', username = 'admin'] = process.argv.slice(2);
  migrateLegacyAdmin(store);
  if (!store.users.count()) throw new Error('Esegui prima il setup amministratore.');
  if (action === 'status' && process.argv[3] === undefined) {
    for (const u of store.users.all()) console.log(`${u.username.padEnd(20)} ${u.role.padEnd(8)} 2FA ${u.mfa ? 'attiva' : 'non configurata'}${u.enabled ? '' : ' (account disattivato)'}`);
  } else {
    const user = store.users.byUsername(username);
    if (!user) throw new Error(`Utente non trovato: ${username}`);
    if (action === 'status') console.log(user.mfa ? '2FA attiva.' : '2FA non configurata.');
    else if (action === 'enable') {
      prompt = prompter();
      if (user.mfa) throw new Error('La 2FA è già attiva per questo utente. Disattivala prima per rigenerarla.');
      const secret = newMfaSecret();
      console.log(`Aggiungi l’account ${user.username} nella tua app di autenticazione TOTP (6 cifre, 30 secondi).\nConserva il segreto fuori dai log e dalle schermate condivise.`);
      console.log(`Segreto: ${secret}\nURI: ${otpauthUri(user.username, secret)}`);
      const code = (await prompt.secret('Codice di verifica: ')).trim();
      const counter = totpCounter(secret, code);
      if (counter === null) throw new Error('Codice non valido. Nessuna modifica. Verifica l’orologio del server.');
      const codes = newRecoveryCodes();
      store.users.tx(() => { store.users.setMfa(user.id, mfaRecord(secret, counter, codes)); revokeSessions(store, user.id); store.db.prepare("DELETE FROM attempts WHERE key LIKE 'failed-user:%' OR key LIKE 'mfa:%'").run(); store.log(`2FA configurata dalla console locale: ${user.username}`); });
      console.log('2FA attiva. Attendi il prossimo codice per accedere.\nCodici di recupero monouso: conservali offline, vengono mostrati solo adesso.');
      for (const c of codes) console.log(formatRecovery(c));
    } else if (action === 'disable') {
      prompt = prompter();
      const confirm = await prompt.ask(`Disattivare la 2FA di ${user.username}? Il profilo Internet non permetterà più il suo accesso. Digita DISATTIVA: `);
      if (confirm !== 'DISATTIVA') throw new Error('Operazione annullata.');
      store.users.tx(() => { store.users.setMfa(user.id, null); revokeSessions(store, user.id); store.log(`2FA disattivata dalla console locale: ${user.username}`); });
      console.log('2FA disattivata.');
    } else throw new Error('Uso: node server/mfa.mjs enable|disable|status [utente]');
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { prompt?.close(); store.db.close(); }
