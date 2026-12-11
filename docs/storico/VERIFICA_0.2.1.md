# Verifica 0.2.1 — proxy NPM esterno

Data: 3 novembre 2026. Ambiente Linux, Node 24.22.1, SQLite 3.53.4.

## Esito

**71 test superati, zero fallimenti e zero test saltati.** Esecuzione completa con `npm test`, uscita 0. Il comando usa due processi di test contemporanei per contenere l’uso di memoria. Output in test-results-0.2.1.txt. Controllo sintattico JavaScript/shell e `git diff --check` superati. Audit npm: zero vulnerabilità segnalate sulle dipendenze verificate; output in audit-npm-0.2.1.json. Le dipendenze di runtime restano soltanto i moduli integrati in Node.

Ai 59 test precedenti si aggiungono undici prove del proxy esterno e una prova del messaggio EADDRINUSE con indirizzo/porta. Le prove includono:

- Lista di proxy con IPv4 privati esatti; rifiuto di CIDR, hostname, IP pubblici, liste troppo lunghe e valori malformati.
- Bind 0.0.0.0 consentito nel profilo Internet solo con peer autorizzati, origine HTTPS e 2FA configurata.
- Identità del proxy verificata sul peer TCP effettivo, incluse rappresentazioni IPv4-mapped. Client non autorizzati rifiutati su HTML, API e login, anche con header falsificati o cookie autentico.
- Login tramite proxy autorizzato con password e TOTP, cookie Secure e salvataggio di un contatto con CSRF; rifiuto di Host errato, fattore mancante e scrittura senza CSRF.
- Header standard NPM: uso dell’ultimo IP aggiunto dal proxy. I prefissi X-Forwarded-For falsificati non cambiano il client sottoposto al limite di cinque fallimenti; un client differente resta indipendente.
- Rifiuto di header malformati o eccessivi; healthcheck locale funzionante anche con il nuovo vincolo sugli indirizzi.
- Profilo Compose che passa l’allowlist e usa il proxy esterno senza avviare un secondo servizio HTTPS.
- Un proxy HTTP di prova su socket reali inoltra una richiesta di login, aggiunge il vero indirizzo TCP del client e conserva la risposta del backend. Il limite usa l’indirizzo reale e ignora il prefisso contraffatto.
- Processo server reale su porta occupata: messaggio EADDRINUSE con bind/porta, uscita corretta e chiusura del database.

Restano coperti i salvataggi GUI, la persistenza SQLite, i conflitti concorrenti, il rollback configurazione, 2FA e recuperi monouso, AMI simulato, dialplan e protezioni HTTP della versione precedente. Il log pubblicato è quello della suite ordinaria completa; non è una misura aggiornata di copertura del codice.

Verificate integrità ZIP e assenza di .env reale, dati runtime, repository e dipendenze installate. La patch effettiva è stata estratta su una copia pulita del sorgente 0.2.0 con Compose personalizzato sulla porta 8070, .env e dati sentinella: questi file sono rimasti invariati. Sulla copia aggiornata sono stati ripetuti i 20 test di proxy, deployment e avvio, tutti superati; si tratta di una verifica di compatibilità aggiuntiva, non di 20 casi distinti dalla suite di 71.

## Limiti

I peer del proxy sono simulati mediante indirizzi loopback distinti e connessioni TCP reali. I test non raggiungono le macchine 192.168.1.250 e 192.168.2.3 dell’utente. Docker Engine, NPM, pfSense, gateway MP202 e provider non sono disponibili nell’ambiente: non sono stati eseguiti build/avvio Docker, collaudo TLS pubblico, verifiche firewall/routing o chiamate reali. Il collaudo sul server va completato con [NPM_0.2.1.md](NPM_0.2.1.md).

La patch preserva autenticazione e configurazione: non migra il database, non rigenera password o 2FA e non modifica il generatore del PBX. Il comando di aggiornamento ricrea soltanto il servizio web. Per proteggere anche il tratto di rete tra NPM e backend, usare reti fidate/VPN e consentire TCP 8070 soltanto dal proxy, anche nel firewall.
