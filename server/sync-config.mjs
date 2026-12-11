import './dotenv-autoload.mjs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { syncRuntime } from './config.mjs';
import { runtimeConfig } from './runtime.mjs';

// Aligns the generated Asterisk files with the ports in .env. Run it before
// every PBX start (Compose and systemd do this automatically).
process.umask(0o077);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
let store;
try {
  const net = runtimeConfig();
  store = openStore(process.env.CENTRALINO_DATA_DIR || join(root, '.data'));
  const changed = syncRuntime(store, net);
  console.log(`Porte da .env: web ${net.web} · SIP UDP ${net.sip} · SIP TLS ${net.tls} (se attivo) · AMI ${net.ami} (solo locale) · audio RTP UDP ${net.rtpStart}-${net.rtpEnd}`);
  console.log(changed.length ? `File aggiornati: ${changed.join(', ')}. Riavvia Asterisk perché le nuove porte siano attive.` : 'Nessuna modifica necessaria.');
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { store?.db.close(); }
