# Verifica della versione 0.2.2

Data: 3 novembre 2026. Ambiente: Linux, Node.js 24.22.1. Destinazione: nuova installazione Docker, GUI LAN `192.168.2.3:8070` oppure HTTPS attraverso due reverse proxy.

## Risultati eseguiti

**80 test superati, zero fallimenti, zero test saltati nella suite Node.** Comando: `npm run test:coverage`, uscita 0. Log e tabella di copertura: test-results-0.2.2.txt. Questo conteggio riguarda la suite Node; le verifiche Docker e fisiche sotto indicate non sono comprese tra i test eseguiti.

| Area | Verifiche eseguite | Esito |
|---|---|---|
| Moduli GUI | Crea/modifica contatti e interni; gateway, flusso, preferenze e linea SIP; tipi dei dati; conflitti; doppi invii; login e TOTP | Superato, DOM jsdom con API HTTP e SQLite reali |
| Bozze | Polling dopo perdita del focus e risposte tardive; preferenze e linea SIP modificate insieme; password linea preservata in memoria e svuotata dopo salvataggio; errore di rete; testo digitato durante un invio | Superato |
| Due proxy | Due server HTTP intermedi su socket reali; HTML/JS/CSS, login, cookie Secure, CSRF, salvataggi, riavvio backend, limiti distinti per visitatore; header falsificati e Host errato | Superato |
| API e sessioni | Autenticazione, CSRF, origine/Host, revoca e scadenze, limiti di accesso, secondo fattore e recuperi monouso, concorrenza | Superato |
| Motore e dati | AMI simulato, parser frammentato, stati, originate/hangup, configurazione/dialplan e ACL, rollback reload, journal CDR e ripresa, esclusione segreti | Superato con simulazioni e filesystem/SQLite reali |
| Avvio | Processo server reale, porta occupata, configurazione invalida, SIGTERM e healthcheck web | Superato |
| Dipendenze | `npm audit --json` | Zero vulnerabilità npm segnalate; non è una scansione delle immagini Docker |

Sintassi JavaScript e shell verificata con `npm run check`; nessun errore da `git diff --check`. Il Digest del probe SIP isolato è verificato contro il vettore di riferimento RFC 2617.

Quattro regressioni GUI sono state riprodotte prima della correzione: valore cancellato dal polling, bozza linea cancellata dal salvataggio preferenze, testo perso per una risposta tardiva e assenza di un errore persistente accanto al pulsante. La 0.2.2 conserva le bozze per modulo, mostra esito e attesa, consente un ricaricamento esplicito dopo conflitto e scarta le risposte obsolete. Mantiene la precedente correzione dei controlli HTML che nascondono `form.id`.

Lo ZIP è creato da una lista esplicita di sorgenti. Sono esclusi `.env` reale, database, password, dati runtime, dipendenze installate, repository e metadati della pubblicazione. Sono inclusi template ambiente, guida da zero, profilo per due proxy e suite. Integrità ZIP e corrispondenza con il sorgente verificate nel confezionamento; checksum in `dist/downloads/SHA256SUMS.txt` accanto all'archivio.

## Verifiche non eseguibili qui

**Docker Engine e Asterisk non sono installati.** `sh tools/verify-docker.sh` ha riportato `NON ESEGUITO: Docker non è disponibile.`, uscita 77. Non è dichiarato un esito positivo di build/avvio container per questa release. Il Dockerfile Asterisk mantiene la correzione XML/Stasis e la prova di avvio durante il build.

Il servizio di anteprima browser non è disponibile (`sites-previewd mailbox is unavailable`). I moduli sono stati esercitati nel DOM jsdom con il backend reale; manca la verifica visuale in browser per questa release.

MP202, telefoni, provider, pfSense e i proxy effettivi non sono raggiungibili qui. I test a due hop verificano HTTP e header, non certificati o terminazione TLS sui tuoi proxy. Audio, DTMF, trasferimenti, segreteria, routing reale, firewall, certificati, rinnovo e backup/restauro restano nel [piano di collaudo](../COLLAUDO.md).

## Continuare sul server

```bash
sh tools/verify-docker.sh
```

Il comando costruisce il target `verification` con la suite e le immagini web/PBX. Avvia poi processi reali in un namespace Docker senza rete esterna o porte pubblicate e con volume temporaneo. Il probe verifica AMI, challenge Digest SIP, rifiuto password errata, registrazione 201/202, login/logout, salvataggi, conflitti e reload reale. Elimina soltanto le risorse temporanee create dal test. Il probe non genera chiamate e non verifica RTP/audio. Il codice del probe è incluso; la sua esecuzione completa richiede Docker sul server.

Completare `INSTALLAZIONE.md`, `DUE_PROXY.md` e `COLLAUDO.md` e annotare gli esiti sull'impianto.

## Riferimenti verificati

Le versioni già fissate nei Dockerfile sono state mantenute dopo verifica delle pagine ufficiali: [Node 24.22.2](https://nodejs.org/en/download/archive/v24.22.2), [Asterisk 22.11.0](https://www.asterisk.org/downloads/), [Nginx 1.30.6](https://nginx.org/en/download.html). Il runtime disponibile qui è Node 24.22.1; le immagini effettive vanno costruite sul server.
