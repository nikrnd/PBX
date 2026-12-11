# Correzione 0.2.1 — Nginx Proxy Manager su un altro server

Topologia: centralino `192.168.2.3`, NPM `192.168.1.250`, dominio `centralino.example.com`.

La versione 0.2.0 richiedeva un proxy sullo stesso host e limitava il backend a `127.0.0.1`. NPM sull’altra macchina non poteva raggiungerlo, producendo 502 anche con un proxy host corretto. Cambiare soltanto BIND_ADDRESS non bastava: la guardia HTTPS rifiutava l’avvio. La 0.2.1 introduce un profilo esplicito per questo caso, con allowlist del vero indirizzo TCP del proxy.

## Aggiornare l’installazione esistente

Il pacchetto `centralino-npm-fix-0.2.1.zip` è per un’installazione 0.2.0 già configurata. Contiene percorsi relativi alla cartella `centralino`. Non sovrascrive `.env`, `compose.yaml` o dati persistenti. Usa il database e la 2FA già configurati. Il motore PBX continua a usare la propria immagine.

Conservare un backup del codice/configurazione secondo la propria procedura; il pacchetto completo dei dati si esegue a servizi fermi come descritto in `AGGIORNAMENTO_0.2.md`. Copiare lo ZIP, per esempio in `/home/debian/centralino-npm-fix-0.2.1.zip`, e dalla cartella esistente:

```bash
cd /home/debian/centralino
unzip -o ../centralino-npm-fix-0.2.1.zip -d .
```

Nel proprio `.env` impostare queste quattro variabili e conservare gli altri parametri già configurati:

```dotenv
CENTRALINO_ORIGIN=https://centralino.example.com
CENTRALINO_PORT=8070
BIND_ADDRESS=0.0.0.0
CENTRALINO_TRUSTED_PROXY_IPS=192.168.1.250
```

L’esempio completo è in `docs/examples/env.proxy-npm.example`. Le reti SIP vanno adattate alle proprie rotte reali. Per questo profilo non serve CENTRALINO_TLS_DIR: il certificato HTTPS è gestito da NPM.

Ricostruire e ricreare soltanto il servizio web, usando entrambi i file:

```bash
docker compose -f compose.yaml -f compose.proxy.yaml config --quiet
docker compose -f compose.yaml -f compose.proxy.yaml up -d --no-deps --build --wait --wait-timeout 180 web
docker compose -f compose.yaml -f compose.proxy.yaml logs --tail=40 web
```

Per questo impianto usare questi file anche negli avvii successivi. `compose.proxy.yaml` passa la nuova variabile al container anche se si conserva il vecchio Compose personalizzato. Il profilo locale `compose.internet.yaml` è un’alternativa destinata al proxy HTTPS incluso sullo stesso host: non aggiungerlo a questi comandi. Se quel servizio incluso fosse stato avviato in precedenza, controllare i container e fermare il solo `centralino-https-1` quando non serve più.

Il log deve riportare `Centralino 0.2.1` e `backend HTTP 0.0.0.0:8070`. Se compare EADDRINUSE, il log ora mostra anche indirizzo e porta: identificare il processo che occupa la 8070. L’aggiornamento non libera porte occupate da altri servizi.

## Proxy Host in NPM

| Campo | Valore |
|---|---|
| Domain Names | centralino.example.com |
| Scheme | **http** |
| Forward Hostname / IP | **192.168.2.3** |
| Forward Port | **8070** |
| SSL Certificate | Certificato valido per centralino.example.com |
| Force SSL | Abilitato |

NPM termina HTTPS; la connessione sulla LAN verso il backend è HTTP. Il dominio pubblico rimane HTTPS nella configurazione del centralino, quindi cookie Secure, HSTS, 2FA, Host, Origin e CSRF restano attivi.

La configurazione standard di NPM inoltra Host e aggiunge l’indirizzo del proprio client a destra di X-Forwarded-For. Il centralino si fida di questo header soltanto da un peer TCP autorizzato e usa l’ultimo indirizzo, evitando che un prefisso inserito dal visitatore aggiri i limiti di accesso. Non servono regole Advanced aggiuntive per la configurazione standard. Eventuali CDN o proxy ulteriori richiedono una revisione separata: qui viene riconosciuto il client connesso direttamente a NPM.

## Rete e controllo finale

Sul firewall del server/provider e su pfSense consentire TCP 8070 verso `192.168.2.3` dalla sola sorgente `192.168.1.250`, prima delle regole generali pertinenti. Nessun inoltro WAN della 8070. Il controllo applicativo rifiuta gli altri peer con HTTP 403 anche se possono raggiungere la porta. Loopback rimane ammesso per healthcheck e diagnosi locali. Usare reti fidate o VPN per il tratto HTTP tra le due macchine.

Sul server del centralino provare tramite loopback, con l’Host corretto:

```bash
curl --noproxy '*' --fail --max-time 5 -H 'Host: centralino.example.com' http://127.0.0.1:8070/api/mode
```

Sulla macchina NPM `192.168.1.250`, provare invece:

```bash
curl --noproxy '*' --fail --max-time 5 -H 'Host: centralino.example.com' http://192.168.2.3:8070/api/mode
```

Entrambi devono restituire mode local, versione 0.2.1 e mfaRequired true. Da un altro dispositivo l’accesso diretto a IP:8070 riceve 403: usare il dominio tramite NPM per la GUI.

Infine aprire `https://centralino.example.com` dal browser e accedere con password e codice 2FA. Senza login, `https://centralino.example.com/api/state` deve restituire 401. Verificare certificato e cookie Secure senza disattivare le verifiche TLS.

Se il test da NPM riceve 403, controllare l’indirizzo sorgente effettivo sul server: una regola NAT intermedia potrebbe averlo riscritto. Correggere routing/NAT per preservare l’identità del proxy; non allargare la allowlist a tutta la rete o al router senza valutarne gli altri client.

## Risultati e limiti

La correzione è verificata con richieste HTTP e un proxy su socket reali, inclusi login 2FA, cookie Secure, salvataggi con CSRF, rifiuto di client non autorizzati e tentativi con X-Forwarded-For falsificato. Consultare `VERIFICA_0.2.1.md` e il relativo log. L’ambiente di sviluppo non può collegarsi alle vostre reti 192.168.1.0/24 e 192.168.2.0/24 e non dispone di Docker Engine: NPM, firewall e instradamento effettivi richiedono il controllo finale sopra.

Riferimenti primari: [configurazione NPM](https://github.com/NginxProxyManager/nginx-proxy-manager/blob/develop/docker/rootfs/etc/nginx/conf.d/include/proxy.conf), [variabili Nginx proxy](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#var_proxy_add_x_forwarded_for).
