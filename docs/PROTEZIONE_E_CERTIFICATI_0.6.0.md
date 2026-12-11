# Protezione accessi e certificato da Nginx Proxy Manager (0.6.0)

## Protezione automatica degli accessi
Centralino conta i tentativi di accesso falliti verso gli interni (password errate, utenti inesistenti, richieste malformate). Quando un indirizzo supera la soglia, viene bloccato.

- **Regole (Sicurezza → Regole):** tentativi consentiti (predefinito 8), finestra di osservazione (10 minuti), durata del blocco (1440 minuti). Chi viene bloccato di nuovo entro 30 giorni resta bloccato il doppio, fino a 32 volte la durata.
- **Indirizzi sempre consentiti:** rete locale e loopback sono sempre esclusi; puoi aggiungere altre reti in notazione CIDR.
- **Sblocco:** dalla scheda Sicurezza, pulsante *Sblocca*. Puoi anche bloccare a mano un indirizzo, con durata o senza scadenza.
- **Registro:** tentativi recenti, blocchi attivi e blocchi precedenti con chi li ha tolti.
- **Come agisce:** il blocco scrive un elenco di indirizzi negato (ACL PJSIP) e ricarica PJSIP. Vale per gli interni; un numero inesistente viene rifiutato prima di qualunque verifica della password.
- **Limite:** il blocco protegge gli interni esistenti. Una raffica di richieste verso numeri inesistenti resta comunque respinta, ma continua a comparire nel registro di Asterisk.

## Certificato da Nginx Proxy Manager
Nginx Proxy Manager rinnova da solo il certificato Let's Encrypt. Con il servizio `certsync` Centralino lo prende da lì, senza ricaricarlo a mano.

1. Nel `.env` del server:
   ```
   CENTRALINO_NPM_LETSENCRYPT=/opt/nginx-proxy-manager/letsencrypt
   CENTRALINO_CERT_LIVE=live/npm-2
   COMPOSE_PROFILES=certs
   ```
2. Avvio: `docker compose up -d --no-build`.
3. In Sicurezza compare la scheda *Certificato da Nginx Proxy Manager*. Quando il certificato è più recente di quello installato, premi *Installa questo certificato*.
4. Dopo ogni rinnovo il centralino installa il nuovo certificato da solo. Asterisk lo legge all'avvio: quando la scheda mostra *Riavvia Asterisk*, esegui `docker compose restart pbx`.

**Perché si monta tutta la cartella `letsencrypt` e non solo `live/npm-2`:** in `live/` i file sono collegamenti simbolici verso `archive/`. Montando solo `npm-2` i collegamenti si spezzano. La montatura è in sola lettura e il servizio non ha rete.

**Privilegi:** il servizio `certsync` gira come root, perché certbot scrive la chiave privata leggibile solo da root. Ha `cap_drop: ALL` con soli `CHOWN` e `DAC_READ_SEARCH`, nessuna rete, filesystem di root in sola lettura. Le copie vengono riassegnate all'utente del centralino.

**Sicurezza delle copie:** il servizio controlla che certificato e chiave corrispondano prima di copiare. Se il file in NPM è a metà rinnovo o non corrisponde, la copia in uso non viene toccata e la scheda mostra l'errore.

## Aggiornamento dalla 0.5.1
Ricostruire l'immagine web (`centralino-web:0.6.0`). La configurazione generata cambia: gli interni ricevono la riga `acl=centralino-bans`. Dopo l'aggiornamento applica le modifiche e riavvia `pbx` una volta.
