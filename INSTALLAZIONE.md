# Centralino — installazione da zero

Requisiti: Linux, Docker Engine e plugin Docker Compose v2. Eseguire i comandi dalla cartella `centralino` estratta dallo ZIP. Il kit contiene tutti i sorgenti, la GUI, Dockerfile, configurazioni e test. Il primo build scarica le immagini e compila Asterisk: richiede accesso Internet e diversi minuti. Non include password predefinite o dati di un impianto.

Per un'installazione davvero nuova usare una cartella e un volume nuovi. Il nome progetto Compose `centralino` riutilizza un volume `centralino_centralino-data` eventualmente esistente: estrarre lo ZIP non lo azzera. Per tenere il vecchio impianto, usare un nome progetto diverso con `docker compose -p centralino-nuovo ...` in **tutti** i comandi; fermare il vecchio impianto prima di avviare i nuovi servizi sulle stesse porte. Non eseguire `down -v` sul vecchio progetto per aggiornare il software.

## 1. Scegliere il tipo di accesso

**LAN (esempio: server 192.168.2.3, porta 8070):**

```bash
cp docs/examples/env.lan.example .env
```

La GUI sarà http://192.168.2.3:8070. Questo profilo serve per la rete privata. Le due subnet devono avere le rotte di andata e ritorno corrette su pfSense e sui dispositivi.

**Internet tramite i due reverse proxy esistenti:**

```bash
cp .env.proxy.example .env
nano .env
```

Impostare `CENTRALINO_ORIGIN` sul dominio HTTPS pubblico effettivo e `CENTRALINO_TRUSTED_PROXY_IPS` sugli indirizzi privati esatti di entrambi i proxy. Il file imposta anche `COMPOSE_FILE`: i normali comandi `docker compose` caricano automaticamente il profilo proxy corretto. Non cambiare `PORT` nel Compose: la variabile per l'host è `CENTRALINO_PORT=8070`.

## 2. Costruire e creare l'accesso

```bash
docker compose config --quiet
docker compose build
docker compose --profile tools run --rm setup
```

Il setup chiede e conferma la password amministratore, almeno 14 caratteri. Utente: `admin`. Per il profilo Internet, **prima di avviare i servizi**, attivare il secondo fattore:

```bash
docker compose --profile tools run --rm setup node server/mfa.mjs enable
```

Aggiungere il segreto all'app TOTP, confermare il codice e conservare offline i codici di recupero mostrati. Attendere il codice TOTP successivo per il primo login. Il server deve avere l'ora sincronizzata. Nel profilo LAN il comando è facoltativo.

## 3. Avviare

```bash
docker compose up -d --wait --wait-timeout 180
docker compose ps
docker compose logs --tail=50 web pbx
```

Entrambi i servizi devono risultare `healthy`. Con la rete host la colonna `PORTS` rimane vuota: il servizio web ascolta direttamente sulla 8070 del server. Per il profilo Internet completare [DUE_PROXY.md](docs/DUE_PROXY.md) e aprire il dominio HTTPS, senza `:8070`. Il backend rifiuta l'accesso diretto dai client che non sono proxy autorizzati.

## 3 bis. Porte e utenti

Le porte si scelgono nel file `.env` (`CENTRALINO_PORT`, `CENTRALINO_SIP_PORT`, `CENTRALINO_RTP_START`/`END`, `CENTRALINO_AMI_PORT`, `CENTRALINO_HTTPS_PORT`). Dopo ogni modifica: `docker compose up -d --wait`; il servizio `init` riallinea i file di Asterisk e il PBX viene ricreato. Aprire nel firewall la porta SIP UDP e l'intervallo RTP UDP scelti.

Il setup crea l'utente `admin`. Dalla console, sezione **Utenti**, l'amministratore crea altri amministratori e manager: la password iniziale è generata (o scelta) e mostrata una sola volta, e va cambiata al primo accesso. Dettagli in [RUOLI_E_PORTE.md](docs/RUOLI_E_PORTE.md).

## 4. Collegare gli interni

Accedere alla console. In **Impostazioni**, inserire l'indirizzo del centralino raggiungibile dagli interni, quindi salvare. In **Interni → Credenziali**, recuperare le password del 201 e del 202 oppure creare altri interni con numero e nome.

Su ciascun dispositivo o applicazione impostare l'indirizzo del server come proxy/registrar, porta **SIP UDP** (5060 salvo `CENTRALINO_SIP_PORT` in `.env`), utente uguale al numero dell'interno e la sua password. Per più dispositivi contemporaneamente usare interni distinti: ogni interno ammette un contatto registrato. Su una nuova installazione le password sono nuove e vanno inserite nei client.

**Salva** conserva i dati sul server. **Applica modifiche** attiva le modifiche telefoniche su Asterisk. Rubrica, nome ufficio e indirizzo guida del centralino non richiedono reload telefonico. Le bozze restano nei moduli durante l'aggiornamento automatico; si perdono chiudendo la pagina o uscendo.

Per dispositivi con IP pubblico variabile, il kit supporta `CENTRALINO_SIP_ALLOWED_CIDRS=0.0.0.0/0` mantenendo le credenziali obbligatorie: vedere [SIP_DINAMICO.md](docs/SIP_DINAMICO.md).

## 5. Verificare

Per eseguire i test isolati Docker sul server senza avviare servizi sulle porte dell'impianto:

```bash
sh tools/verify-docker.sh
```

Lo script costruisce le immagini, esegue la suite e avvia PBX e web in un namespace di rete isolato con un volume temporaneo. Prova autenticazione HTTP, salvataggio persistente, applicazione della configurazione e registrazione SIP reale di due client simulati. Non avvia chiamate esterne e non tocca i dati installati. Audio, DTMF, trasferimenti, messaggi vocali, provider e accesso HTTPS reale vanno poi provati secondo [COLLAUDO.md](docs/COLLAUDO.md). Il rapporto delle verifiche già eseguite è in [VERIFICA_0.3.0.md](docs/storico/VERIFICA_0.3.0.md).

Porte dell'impianto: TCP 8070 dal proxy o dalla LAN autorizzata; UDP 5060 e 10000–10199 tra Asterisk e dispositivi/provider autorizzati; TCP 5038 solo loopback. Il pubblico raggiunge HTTPS 443 sul primo reverse proxy. Il reverse proxy della GUI non trasporta l'audio SIP/RTP.
