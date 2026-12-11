> Con Nginx Proxy Manager su un altro server seguire [NPM_0.2.1.md](NPM_0.2.1.md): il profilo locale descritto qui presuppone un proxy sullo stesso host.

# Aggiornamento 0.2 — installazione esistente

Il pacchetto `centralino-update-0.2.zip` contiene percorsi relativi alla cartella del progetto. Non contiene `.env`, `compose.yaml` o dati del volume; conserva quindi le personalizzazioni della porta 8070 e le credenziali già impostate. Il kit completo `centralino-kit.zip` serve invece per nuove installazioni.

## Backup e aggiornamento nella LAN

Eseguire in una finestra senza chiamate. Copiare lo ZIP sul server, ad esempio in `/home/debian/centralino-update-0.2.zip`. Con i servizi attuali ancora disponibili, aprire un terminale nella cartella esistente:

```bash
cd /home/debian/centralino
umask 077
docker compose stop
docker compose run --rm --no-deps --entrypoint tar setup -C /var/lib/centralino -czf - . > ../centralino-dati-prima-0.2.tgz
tar -tzf ../centralino-dati-prima-0.2.tgz >/dev/null
tar --exclude=./.data --exclude=./node_modules --exclude=./.git -czf ../centralino-codice-prima-0.2.tgz .
unzip -o ../centralino-update-0.2.zip -d .
sh tools/verify-docker.sh
docker compose up -d --wait --wait-timeout 180
docker compose ps -a
docker compose logs --tail=80 web pbx
```

Usare nomi diversi se i due backup esistono già. I backup contengono password e messaggi vocali: conservarli con permessi privati, cifrati fuori dal server. Se un comando fallisce, controllare l’errore prima di procedere. Lo script di verifica costruisce immagini ed esegue test isolati; non avvia i servizi e non accede al volume dei dati reali. Il build PBX esegue anche la prova di avvio Asterisk già inclusa nel Dockerfile.

Aprire `http://192.168.2.3:8070` dalla LAN. Le sessioni della versione precedente vengono revocate durante la migrazione: accedere nuovamente. Password amministratore, SIP, PIN, rubrica e chiamate rimangono nel volume esistente. Non eseguire nuovamente il setup amministratore per aggiornare e non usare `docker compose down -v`.

Provare un salvataggio di contatto e nome interno. Verificare i valori dopo un aggiornamento della pagina. Il cambio di nome preserva la password dell’interno. Premere **Applica modifiche** senza chiamate in corso: dopo l’aggiornamento la configurazione precedente viene segnata da riapplicare per attivare anche le nuove ACL SIP. Verificare quindi registrazioni e chiamate secondo `COLLAUDO.md`.

Il salvataggio scrive i dati nel database; Applica li carica nel motore telefonico. Rubrica, nome ufficio e indirizzi della guida non richiedono un reload telefonico.

Il pacchetto non modifica la tua porta già configurata. Nel nuovo Compose la porta è parametrica: per adottare il Compose di esempio in `docs/examples/compose.v0.2.yaml`, confrontarlo con il proprio prima di sostituirlo e impostare:

```dotenv
CENTRALINO_ORIGIN=http://192.168.2.3:8070
BIND_ADDRESS=0.0.0.0
CENTRALINO_PORT=8070
```

Questo profilo HTTP è per la LAN/VPN fidata. L’applicazione rifiuta connessioni HTTP dirette con indirizzo sorgente pubblico. Questa protezione non sostituisce il firewall quando router o proxy riscrivono l’indirizzo sorgente.

## Attivare 2FA prima della pubblicazione

L’immagine aggiornata include il comando interattivo:

```bash
docker compose run --rm --no-deps setup node server/mfa.mjs enable
```

Inserire il segreto nell’app di autenticazione TOTP, verificare il codice a sei cifre e conservare offline gli otto codici di recupero monouso. Ogni codice TOTP si usa una sola volta; dopo l’attivazione attendere il codice successivo prima del primo accesso. Le sessioni precedenti vengono revocate. Non pubblicare la schermata con il segreto o i codici.

```bash
docker compose run --rm --no-deps setup node server/mfa.mjs status
```

Un reset della password mediante il setup conserva 2FA. Per recuperare l’accesso quando mancano sia autenticatore sia codici, dalla console locale del server eseguire `node server/mfa.mjs disable` attraverso il servizio `setup`, quindi ripetere `enable`. Il profilo Internet blocca gli accessi senza 2FA e rifiuta il successivo avvio finché non viene configurata di nuovo.

## Pubblicazione privata via HTTPS

Per ridurre l’esposizione, preferire l’accesso alla console e ai telefoni attraverso VPN. Se la console deve rispondere direttamente da Internet, usare il profilo seguente. SIP degli interni e AMI restano privati in entrambi i casi.

1. Configurare DNS e un certificato TLS valido per il proprio dominio, con rinnovo gestito sul server. La cartella del certificato deve contenere i file reali `fullchain.pem` e `privkey.pem`, non symlink che puntano fuori dalla cartella montata. Il progetto non richiede né conserva credenziali del provider DNS.
2. Copiare `docs/examples/env.internet.example` in `.env.internet` e adattare dominio, reti VPN instradate e cartella TLS. Nel kit completo l’esempio si chiama `.env.internet.example`. La porta interna resta 8070; il browser usa `https://tuo-dominio` sulla 443. Non copiare un dominio di esempio in produzione.
3. Configurare il firewall dell’host e quello del provider come descritto in `SICUREZZA.md`, anche su IPv6. Verificare che il dominio e il nuovo server siano raggiungibili dai telefoni attraverso la VPN.
4. Da questa fase usare sempre gli stessi file Compose e lo stesso file ambiente, anche per aggiornare o riavviare:

```bash
docker compose --env-file .env.internet -f compose.yaml -f compose.internet.yaml config --quiet
docker compose --env-file .env.internet -f compose.yaml -f compose.internet.yaml up -d --build --wait --wait-timeout 180
docker compose --env-file .env.internet -f compose.yaml -f compose.internet.yaml exec https nginx -t
curl --noproxy '*' --fail https://tuo-dominio/api/mode
```

Sostituire `tuo-dominio` con quello configurato. Il controllo HTTPS va eseguito anche da una connessione esterna, senza disattivare la verifica del certificato. Il risultato atteso dell’API è `mode: local` e `mfaRequired: true`; l’API `/api/state` senza login deve rispondere 401.

Il profilo non apre la porta 80: il certificato va ottenuto e rinnovato, ad esempio mediante DNS-01 o un sistema TLS già gestito. Se esiste già un reverse proxy sulla 443, integrare la configurazione nel proxy esistente invece di avviare il servizio `https` su una porta occupata. Il backend accetta un solo proxy locale che **sostituisce** `X-Forwarded-For` con il vero indirizzo remoto; non aggiungere CDN o altri proxy senza rivedere questo punto.

Dopo il rinnovo del certificato, aggiornare i file nella cartella montata e ricaricare Nginx:

```bash
docker compose --env-file .env.internet -f compose.yaml -f compose.internet.yaml exec https nginx -t
docker compose --env-file .env.internet -f compose.yaml -f compose.internet.yaml exec https nginx -s reload
```

Con rete host Docker può mostrare la colonna PORTS vuota: è normale. Usare `ss -lntp` sull’host per verificare 443 e `127.0.0.1:8070`. L’override forza loopback anche se il vecchio `.env` usava `0.0.0.0`.

## Ripristino

In caso di aggiornamento non riuscito, fermare i servizi, conservare una copia dello stato successivo al tentativo, ripristinare il codice dal backup in una cartella vuota e rimontare il volume con lo stesso nome di progetto `centralino`. Per ripristinare anche i dati, farlo a servizi fermi in un volume vuoto usando il backup completo; non sovrapporre database vecchi a WAL recenti. Verificare UID 10001 e permessi, ricostruire le immagini precedenti e completare il collaudo in rete isolata prima di tornare online. Le modifiche effettuate dopo il backup non saranno presenti nel ripristino.

Il backup JSON scaricato dalla GUI è privo di segreti e non costituisce un backup completo ripristinabile del centralino.
