# Interni SIP con IP variabile

Gli interni possono registrarsi sul server Asterisk pubblico con le proprie credenziali anche quando cambia l'IP pubblico della sede o della rete mobile. Questa funzione è inclusa in Centralino 0.3.0.

## Configurazione

Nel tuo `.env` imposta:

```dotenv
CENTRALINO_SIP_ALLOWED_CIDRS=0.0.0.0/0
```

Ricrea il servizio web usando gli stessi file/profili Compose della tua installazione:

```bash
docker compose up -d --no-deps --force-recreate web
```

A chiamate terminate premi **Applica modifiche** nella console per aggiornare le ACL SIP già generate. Se stai aggiornando una versione precedente, applica prima il pacchetto e i comandi di [GUI_0.3.0.md](storico/GUI_0.3.0.md).

## Rete e telefoni

Il firewall del server e quello del fornitore devono consentire il traffico
IPv4 verso **5060/UDP** per SIP e **10000–10199/UDP** per l'audio RTP anche
dagli indirizzi variabili dei telefoni. Un filtro IP del firewall continua
ad avere effetto indipendentemente dalla configurazione dell'applicazione.
Con `network_mode: host` queste porte sono direttamente sul server Linux.

Nei tuoi client usa l'**IP pubblico statico o il nome DNS del server
Asterisk** come proxy/registrar, **UDP 5060**, e le credenziali SIP del proprio
interno. I proxy HTTPS della GUI non inoltrano SIP o RTP. La GUI mantiene
la propria configurazione HTTPS e 2FA.

Per più dispositivi contemporaneamente assegna interni diversi, per esempio
201 a un telefono e 203 al cellulare. Il kit mantiene un solo
contatto registrato per interno: una seconda registrazione dello stesso
interno sostituisce la prima.

Il server pubblico deve annunciare un indirizzo raggiungibile per l'audio.
Il kit mantiene `direct_media=no`, `force_rport=yes`, `rewrite_contact=yes`
e `rtp_symmetric=yes` per i telefoni dietro NAT. Se anche il server fosse
dietro NAT servirebbe configurare separatamente gli indirizzi esterni SIP/RTP;
questa patch riguarda il filtro degli IP sorgente degli interni.

## Autenticazione e ambito

`0.0.0.0/0` consente qualsiasi sorgente IPv4 negli endpoint degli interni.
La configurazione conserva `auth=auth-<interno>` e `auth_type=userpass`, con
la password SIP già generata per ciascun interno. Nessun endpoint anonimo
viene aggiunto. Il trunk del provider mantiene identificazione separata;
AMI resta in ascolto solo su `127.0.0.1:5038`.

Il comportamento predefinito rimane limitato alle reti private/loopback.
Per ripristinarlo, sostituisci il valore con gli IP/reti desiderati e ripeti
ricreazione di `web` e **Applica modifiche**. Il listener attuale è IPv4:
`::/0` non è supportato.

Usa password SIP lunghe e uniche. L'autenticazione consente di verificare le
credenziali; SIP/RTP via UDP in questa versione non cifra le chiamate.

## Verifica

```bash
npm test
npm run check
```

I nuovi test verificano il valore esplicito, il rifiuto di valori malformati,
le credenziali e le opzioni NAT negli endpoint generati, l'applicazione dopo
il riavvio e il ritorno alle ACL ristrette senza cambiare le password.
L'applicazione e i reload sono provati con AMI simulato: il collaudo reale
di registrazioni, audio e firewall va eseguito sul server con i propri dispositivi o applicazioni.

Riferimento: [Asterisk PJSIP: auth, deny, permit e opzioni NAT](https://docs.asterisk.org/Asterisk_22_Documentation/API_Documentation/Module_Configuration/res_pjsip/).
