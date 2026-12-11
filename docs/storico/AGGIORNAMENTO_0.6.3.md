# Centralino 0.6.3

## Correzioni
- **certsync invisibile alla web app:** la cartella `import/` veniva creata di proprietà di root con modalità 0700, quindi il servizio web non poteva leggere lo stato. Ora la cartella appartiene allo stesso utente dei file. Dopo l'aggiornamento, la scheda Sicurezza mostra l'opzione automatica appena certsync ha scritto lo stato.
- **Stato non leggibile segnalato:** se lo stato esiste ma non è leggibile, la scheda mostra l'errore con i permessi da controllare, invece di dire che certsync non è attivo.

## Aggiornamento
Ricostruisci `centralino-web:0.6.3` e riavvia il servizio web. Il PBX non va ricostruito.
