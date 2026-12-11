import './dotenv-autoload.mjs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { openStore } from './store.mjs';
import { passwordHashAsync, revokeSessions } from './auth.mjs';
import { bootstrapAsterisk } from './config.mjs';
import { prompter } from './cli.mjs';
import { runtimeConfig } from './runtime.mjs';
import { migrateLegacyAdmin, validatePassword } from './users.mjs';

process.umask(0o077);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
let store, prompt;
try {
  const net = runtimeConfig();
  prompt = prompter();
  store = openStore(process.env.CENTRALINO_DATA_DIR || join(root, '.data'));
  migrateLegacyAdmin(store);
  const existing = store.users.byUsername('admin');
  console.log(existing ? 'Reimposta la password dell’utente admin, lo riattiva e ne invalida le sessioni.' : 'Configurazione iniziale di Centralino');
  const password = await prompt.secret('Nuova password admin (almeno 14 caratteri): ');
  validatePassword(password, 'admin');
  const confirmation = await prompt.secret('Ripeti la password: ');
  if (password !== confirmation) throw new Error('Le password non coincidono.');
  const record = await passwordHashAsync(password);
  store.users.tx(() => {
    if (existing) {
      store.users.setPassword(existing.id, record, false);
      store.users.patch(existing.id, { role: 'admin', enabled: true });
      revokeSessions(store, existing.id);
    } else {
      store.users.insert({ id: randomUUID(), username: 'admin', displayName: 'Amministratore', role: 'admin', password: record, mfa: null, enabled: true, mustChange: false, created: new Date().toISOString(), createdBy: null });
    }
    store.db.exec('DELETE FROM attempts');
    store.log('Configurazione accesso amministratore');
  });
  const pbx = bootstrapAsterisk(store, { moduleDir: process.env.AST_MODULE_DIR, soundsDir: process.env.AST_SOUNDS_DIR, net });
  const ports = `Porte: web ${net.web} · SIP UDP ${net.sip} · audio RTP UDP ${net.rtpStart}-${net.rtpEnd} (da .env)`;
  if (process.env.CENTRALINO_DOCKER === '1') {
    console.log(`Pronto. Utente: admin\n${ports}\nAvvia i servizi con: docker compose up -d --wait --wait-timeout 180\nApri ${process.env.CENTRALINO_ORIGIN || 'http://127.0.0.1:8080'}.\nAltri utenti (manager o amministratori): dalla console, sezione Utenti.\nCon origine HTTPS configura prima 2FA: docker compose --profile tools run --rm setup node server/mfa.mjs enable admin\nApplica la configurazione dalla console dopo aver collegato Asterisk.`);
  } else {
    console.log(`Pronto. Utente: admin\n${ports}\nAvvia Asterisk con TZ=Europe/Rome e il file: ${join(pbx, 'asterisk.conf')}\nAvvia la console con: npm start\nAltri utenti: dalla console, sezione Utenti, oppure npm run users.\nApplica la configurazione dalla console dopo aver collegato Asterisk.`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { prompt?.close(); store?.db.close(); }
