# Console HTTPS attraverso due reverse proxy

Percorso: browser HTTPS → proxy 1 → proxy 2 → `192.168.2.3:8070`.

La console funziona sul dominio alla radice `/`, per esempio `https://centralino.example.com`. GUI e API devono passare entrambe attraverso la stessa catena; non pubblicare soltanto `/` lasciando fuori `/api/`. Non è supportato un prefisso come `/centralino/`.

## Parametri del centralino

Usare `.env.proxy.example` come descritto in `INSTALLAZIONE.md`. Impostare il dominio effettivo e i due IP privati esatti. Il proxy immediatamente precedente al server deve raggiungere TCP 8070 attraverso pfSense, con una rotta di ritorno valida. Con NAT conta l'indirizzo effettivamente visto dal server sulla connessione TCP, non l'indirizzo scritto in un header.

`CENTRALINO_ORIGIN` resta il dominio HTTPS pubblico anche se gli ultimi tratti usano HTTP. Il cookie viene emesso Secure/HttpOnly/SameSite=Strict; Host, Origin, CSRF e 2FA restano verificati. Non occorrono CORS, wildcard o eccezioni per il dominio interno.

Il backend riconosce il visitatore percorrendo `X-Forwarded-For` da destra a sinistra e saltando soltanto gli indirizzi dichiarati fidati. Inserire entrambi i proxy nella lista consente limiti di login distinti per visitatore. Al primo indirizzo non fidato si ferma: i prefissi eventualmente falsificati a sinistra non vengono usati.

## Impostazioni sui due proxy

| Impostazione | Proxy 1, esposto su Internet | Proxy 2, davanti al centralino |
|---|---|---|
| Destinazione | IP/porta del proxy 2 | `http://192.168.2.3:8070` |
| Host inoltrato | Dominio pubblico esatto | Lo stesso dominio pubblico |
| X-Forwarded-For | Sostituire l'header del visitatore con il suo IP TCP | Conservare la catena e aggiungere l'IP TCP del proxy 1 |
| X-Forwarded-Proto | `https` | Conservare `https` dal proxy 1 autorizzato |
| Origin | Conservare quello del browser | Conservare quello del browser |
| Cookie e CSRF | Inoltrare senza riscritture | Inoltrare senza riscritture |
| Cache | Disattivata per HTML e API | Disattivata per HTML e API |
| Accesso in ingresso | HTTPS con certificato valido | Solo proxy 1 |

Nginx Proxy Manager: sul secondo Proxy Host usare scheme **http**, Forward Hostname/IP **192.168.2.3**, Forward Port **8070**, Domain Names uguale al dominio pubblico. Sul primo usare l'indirizzo del secondo come destinazione e attivare il certificato valido e Force SSL. Verificare gli header generati da ciascun proxy; con NPM l'header X-Forwarded-For standard viene esteso automaticamente. Una CDN conta come ulteriore proxy e richiede un adattamento esplicito alla sua documentazione.

Esempi per Nginx standard in `docs/examples/proxy-1.nginx.example` e `proxy-2.nginx.example`. Sono blocchi `location` da inserire nei virtual host già configurati: sostituire dominio, IP e porta. Non incollarli come un secondo `location /` nel campo Advanced di NPM; in NPM usare i Proxy Host e verificare la configurazione generata.

Sul firewall del server consentire la 8070 soltanto dal proxy 2 e dalla rete amministrativa se necessaria. Nel profilo proxy l'applicazione accetta HTML/API soltanto dai peer fidati e dal loopback. Non inoltrare 8070 direttamente dalla WAN. Applicare lo stesso criterio a IPv6 se è instradato; il backend ascolta solo IPv4.

## Collaudo sul percorso pubblico

1. Sul server: `docker compose ps`, poi `ss -lntp '( sport = :8070 )'`. Il backend deve essere `healthy` e in ascolto su `0.0.0.0:8070`.
2. Dalla macchina del proxy 2: `curl -i -H 'Host: centralino.example.com' http://192.168.2.3:8070/api/mode` sostituendo il dominio. Deve rispondere 200. Dal client diretto, 403 è previsto in questo profilo.
3. Da rete esterna: `curl -i https://centralino.example.com/api/mode` deve rispondere 200 e `mfaRequired:true`; `/api/state` senza login deve rispondere 401. Non usare `curl -k` per mascherare errori di certificato.
4. Nel browser accedere con password e TOTP. Salvare un contatto, un nome interno, dati gateway, flusso, preferenze e linea SIP. Ricaricare la pagina, quindi riavviare soltanto web e verificare i dati. Due moduli modificati sulla stessa pagina devono conservare le rispettive bozze.
5. Verificare nei Developer Tools che cookie, POST e PUT passino dallo stesso dominio HTTPS, senza redirect verso IP LAN o HTTP. Provare logout e un codice TOTP già usato. Non inoltrare le porte telefoniche nei proxy HTTP.

Diagnosi: **502** indica generalmente che un proxy non raggiunge il proprio backend; **403 Host** richiede di preservare il dominio pubblico; **403 Origine** richiede URL HTTPS e `CENTRALINO_ORIGIN` coincidenti; **403 proxy** richiede di autorizzare il vero peer TCP; **409** su Salva segnala una modifica concorrente e conserva la bozza. Se i dati restano salvati ma il comportamento telefonico non cambia, usare **Applica modifiche** e controllare i log Asterisk.

Riferimenti: [Nginx, proxy_set_header](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header), [MDN, X-Forwarded-For](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Forwarded-For).
