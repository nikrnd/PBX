# Ruoli, utenti e porte · v0.4.0

## Ruoli

| Operazione | Amministratore | Manager |
|---|:--:|:--:|
| Panoramica, statistiche, registro chiamate, esportazione CSV | sì | sì |
| Vedere l'elenco degli interni | sì | sì |
| **Creare** un nuovo interno | sì | sì |
| Vedere le credenziali SIP e il PIN segreteria | sì | sì |
| Applicare la configurazione ad Asterisk | sì | sì |
| Modificare, rinumerare, disabilitare, eliminare interni | sì | no |
| Rubrica, flusso chiamate, linea SIP, impostazioni | sì | no |
| Chiamare dal pannello, chiudere chiamate, canali attivi | sì | no |
| Esportazione JSON, registro attività | sì | no |
| Gestire utenti e ruoli | sì | no |

I permessi sono nella tabella unica `server/permissions.mjs` e sono verificati **dal server a ogni richiesta**: nascondere un pulsante nell'interfaccia non è una protezione. Ruolo e stato dell'account sono letti dal database a ogni richiesta, quindi una retrocessione o una disattivazione hanno effetto immediato sulle sessioni già aperte. Per cambiare ciò che può fare il manager basta modificare l'insieme `MANAGER` in quel file (ad esempio togliere `config.apply`).

Al manager il server non invia rubrica, dati della linea SIP, flusso chiamate, canali attivi e registro attività.

## Utenti

- **Console → Utenti** (solo amministratore): crea, modifica, disattiva, elimina, reimposta password e 2FA.
- La password iniziale è generata (4 gruppi da 5 caratteri) o scelta dall'amministratore; è mostrata **una sola volta** e l'utente deve cambiarla al primo accesso, prima di poter usare qualsiasi altra funzione.
- Password: da 14 a 256 caratteri, non contiene il nome utente, non troppo ripetitiva. Hash scrypt per utente.
- Nome utente: 3–32 caratteri `a-z 0-9 . _ -`, univoco senza distinzione di maiuscole.
- Protezioni: non si può eliminare, retrocedere o disattivare il proprio account, né l'ultimo amministratore attivo. Disattivare, eliminare, reimpostare la password o la 2FA chiude le sessioni dell'utente.
- Tentativi di accesso: 5 errori / 15 minuti per indirizzo, 10 / 15 minuti per account, 60 / minuto in totale. Sblocco immediato: `npm run users -- unlock`.
- **Account** (ogni utente): cambio password (chiude le altre sessioni) e 2FA TOTP.
- Il registro attività indica chi ha eseguito ogni operazione.

### 2FA
- Facoltativa in LAN, attivabile da ciascun utente in **Account** (password + codice, poi 8 codici di recupero monouso).
- **Obbligatoria con accesso Internet** (HTTPS): chi non ha la 2FA non può entrare. Quando un amministratore crea un utente o ne reimposta la 2FA, il server assegna subito un segreto TOTP e codici di recupero, mostrati una sola volta insieme alla password. La 2FA non può essere disattivata dal proprio account in questo profilo.
- Console locale: `docker compose --profile tools run --rm setup node server/mfa.mjs enable|disable|status [utente]`.

### Riga di comando (recupero e automazione)
```bash
npm run users -- list
npm run users -- add anna manager          # password chiesta; vuota = generata
npm run users -- passwd anna
npm run users -- role anna admin
npm run users -- disable anna | enable anna | delete anna
npm run users -- unlock
# Docker: docker compose --profile tools run --rm setup node server/users-cli.mjs list
```
`npm run setup` reimposta la password dell'utente `admin`, lo riattiva e lo riporta amministratore: è la procedura di emergenza se si perdono tutte le password amministrative.

## Porte (file `.env`)

| Variabile | Predefinito | Significato |
|---|---|---|
| `CENTRALINO_PORT` | 8080 | porta HTTP della console (backend) |
| `CENTRALINO_HTTPS_PORT` | 443 | porta HTTPS pubblica del profilo Internet; se diversa da 443 l'origine deve includerla (`https://pbx.example.com:8443`) |
| `CENTRALINO_SIP_PORT` | 5060 | SIP UDP per telefoni e softphone (1024–65535) |
| `CENTRALINO_SIP_BIND` | 0.0.0.0 | indirizzo IPv4 su cui ascolta il SIP |
| `CENTRALINO_RTP_START` / `_END` | 10000 / 10199 | porte UDP dell'audio; almeno 64, al massimo 10000 |
| `CENTRALINO_AMI_PORT` | 5038 | controllo interno di Asterisk, solo su 127.0.0.1 |

Regole controllate all'avvio (un valore errato blocca l'avvio con un messaggio chiaro): numeri interi, SIP/RTP/AMI ≥ 1024, porta web/SIP/AMI diverse tra loro, nessuna porta dentro l'intervallo RTP, `RTP_START < RTP_END`.

**Come si applicano**
- Docker: modificare `.env` e lanciare `docker compose up -d --wait`. Il servizio `init` riallinea `manager.conf`, `rtp.conf` e la porta del trasporto SIP nella configurazione attiva (senza attivare modifiche non ancora applicate), poi il PBX viene ricreato. L'healthcheck del PBX verifica che la porta SIP UDP sia davvero in ascolto.
- Senza Docker: il file `.env` nella cartella del progetto è letto direttamente (le variabili d'ambiente reali hanno la precedenza; il file non deve essere scrivibile da altri). Eseguire `npm run sync` e riavviare Asterisk e la console; l'unità systemd del PBX lo fa già in `ExecStartPre`.
- Ricordare di aprire nel firewall **SIP UDP** e l'**intervallo RTP UDP** scelti, e di aggiornare telefoni e provider con la nuova porta SIP. In **Impostazioni** la console mostra le porte in uso.
