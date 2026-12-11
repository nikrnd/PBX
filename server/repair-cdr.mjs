import './dotenv-autoload.mjs';
import { resolve,join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.mjs';
import { repairReporting } from './config.mjs';

process.umask(0o077);
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const store=openStore(process.env.CENTRALINO_DATA_DIR||join(root,'.data'));
try{
 if(!store.get('admin'))throw new Error('Nessuna installazione configurata. Esegui prima il setup iniziale.');
 repairReporting(store);
 console.log('Configurazione CDR aggiornata. Riavvia pbx e web per attivarla.\nInterni, credenziali, rubrica, chiamate e configurazione telefonica conservati.');
}catch(error){console.error(error.message);process.exitCode=1;}finally{store.db.close();}
