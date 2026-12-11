# Verifica 0.2.3 — registro chiamate e grafici

Data: 3 novembre 2026. Linux, Node.js 24.22.1. **96 test superati, zero fallimenti, zero test saltati.** Log completo e copertura in `test-results-0.2.3.txt`; audit npm in `audit-npm-0.2.3.json`, senza vulnerabilità npm segnalate. Sintassi JavaScript/shell e `git diff --check` verificati.

## Difetti riprodotti e correzioni

Sul sorgente 0.2.2 sono state prima eseguite prove che hanno riprodotto l'esclusione delle interne e delle ore fuori ufficio dal grafico, il blocco del polling per una bozza su un'altra pagina, la lettura non aggiornata del journal al successivo refresh e la perdita di righe dopo troncamento/ricrescita del file. La rilettura dopo aggiornamento del parser recupera ora record prima scartati e ancora leggibili. Sono state aggiunte anche la raccolta AMI con deduplicazione e la diagnosi degli errori di importazione.

| Area | Verifica eseguita |
|---|---|
| Grafico | Interne e chiamate delle 23, barre e contatori coerenti; 24 ore Europe/Rome |
| Percorso completo | Journal scritto dopo l'apertura GUI → SQLite → HTTP → contatori, tabella e barra al prossimo polling |
| Polling | Bozza su un'altra pagina conservata mentre crescono i contatori; precedenti prove dei salvataggi ancora superate |
| AMI | Evento Cdr frammentato su una connessione TCP reale di prova → client AMI → database → API; Hangup da solo non crea una chiamata |
| Deduplicazione | Stesso uniqueid/sequence da AMI e file, da cartelle legacy/canonica e dopo riavvio: un solo record |
| Recupero | Cursori separati per file, inode sostituito, copy-truncate con ricrescita oltre il vecchio offset, rilettura del parser dopo upgrade |
| Formati | CSV a 9 e 19 campi con sequenza, virgole/virgolette/a capo, unicode, scritture parziali, epoca e date locali di Roma in estate/inverno |
| Errori | Riga non leggibile segnalata; errore di lettura con dati precedenti ancora disponibili; rollback di righe e cursore dopo errore, seguito da recupero completo |
| Configurazione | Riparazione limitata ai file CDR: stato, credenziali AMI/SIP, generazione telefonica e cronologia conservati |
| Regressioni | Accessi, 2FA, proxy a due hop, CSRF, salvataggi, concorrenza, generazione/reload/rollback, persistenza e avvio server |

La suite usa richieste HTTP, connessioni TCP e SQLite reali. La GUI è esercitata con jsdom; il server AMI è simulato. Il motore Asterisk non è presente qui. Per la copertura è stata usata una cartella temporanea nel workspace perché `/tmp` non è disponibile nell'ambiente; la suite è stata rieseguita con successo dopo questa correzione dell'ambiente di test.

## Limiti e continuazione sull'impianto

`sh tools/verify-docker.sh` è stato avviato e ha restituito **77, Docker non disponibile**. Build/avvio dei container, generazione del CDR sul motore Asterisk reale, chiamate MP202, audio, provider e percorso HTTPS pubblico **non sono dichiarati superati**. La verifica visuale browser non è disponibile; sono superate le verifiche DOM/API indicate sopra.

Il test Docker è stato esteso: nel proprio volume e namespace isolati genera ora una chiamata Local interna di circa un secondo e richiede sia il file CDR scritto da Asterisk sia il record nell'API. Non chiama telefoni o provider e non usa porte/volumi dell'installazione. La presenza dei moduli CDR è inoltre verificata nel build PBX. Il probe va eseguito sul server con Docker; il suo nuovo ramo di chiamata reale non è stato eseguito qui.

Seguire `CDR_0.2.3.md` per applicare la patch e aggiornare i soli file CDR nel volume, poi completare una chiamata controllata 201 → 202. Il riavvio del PBX richiede che le chiamate in corso siano terminate. Le chiamate storiche mai scritte non sono ricostruibili; quelle leggibili ancora nel journal e nel periodo di conservazione vengono recuperate senza duplicare i record già presenti.

Il pacchetto è verificato contro i sorgenti e contiene solo codice, GUI, test e documentazione. Sono esclusi `.env` reale, Compose dell'operatore, database, messaggi vocali, password, dipendenze e metadati del repository. L'estrazione della patch è verificata su una copia della 0.2.2 per preservare configurazione e dati sentinella.
