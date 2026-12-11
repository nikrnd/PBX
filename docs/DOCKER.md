> Versione 0.2: per aggiornare un impianto esistente e attivare HTTPS/2FA seguire [AGGIORNAMENTO_0.2.md](storico/AGGIORNAMENTO_0.2.md). Le istruzioni seguenti descrivono la base LAN. Nel nuovo Compose la porta si imposta con `CENTRALINO_PORT`.

# Avvio con Docker Compose

Due servizi separati: `web` (Node.js 24 con SQLite) e `pbx` (Asterisk 22). Il servizio manuale `setup` prepara accesso e configurazione nel volume condiviso. Non occorre installare Node.js o Asterisk sul server host.

Questa configurazione è pensata per **Docker Engine su Linux**, con interni che raggiungono il server tramite rete privata, VPN o Internet configurato. Richiede Docker Compose v2.20 o successivo, accesso a Internet durante il build e porte 5060 UDP, 10000–10199 UDP, 5038 TCP su loopback e 8080 TCP libere. Non avviare insieme il vecchio servizio nativo e i container sulle stesse porte.

## Primo avvio

Estrarre `centralino-kit.zip` e aprire un terminale nella cartella `centralino`:

```bash
docker compose version
docker compose config --quiet
docker compose build
docker compose --profile tools run --rm setup
docker compose up -d --wait --wait-timeout 120
```

Il primo build compila Asterisk 22.11.0 dal sorgente ufficiale e può richiedere diversi minuti. Il download viene verificato con il manifest SHA-256 ufficiale. Node usa l’immagine ufficiale `24.22.2-bookworm-slim`. Le dipendenze Debian e i tag base non sono fissati a uno snapshot/digest: per un rilascio riproducibile archiviare le immagini costruite e i loro digest; aggiornare ricostruendo e collaudando.

Durante il setup scegliere una password admin di almeno 14 caratteri: viene chiesta nel terminale senza essere mostrata. Non passarla negli argomenti o nel file `.env`. L’utente di accesso è `admin`. Il setup non parte con un input non interattivo: non usare `-T` e non eseguirlo da un pannello privo di terminale.

Aprire **http://127.0.0.1:8080** sul server, oppure dal computer collegato tramite tunnel SSH descritto sotto. Usare esattamente `127.0.0.1`, non `localhost`, per rispettare Host e Origin. Accedere, verificare “Asterisk collegato” e premere **Applica modifiche**.

In **Impostazioni** indicare l’indirizzo del centralino raggiungibile dagli interni. In **Interni → Credenziali** recuperare utente e password. Configurare ogni dispositivo con l’indirizzo del server, UDP 5060 e le credenziali del proprio interno. Completare il piano `COLLAUDO.md` prima dell’uso operativo.

## Rete e accesso

`web` e `pbx` usano `network_mode: host`: condividono la rete dell’host Linux. Asterisk pubblica SIP/RTP direttamente sull’IP del server; AMI ascolta su **127.0.0.1:5038**. Non sono definiti mapping `ports`, perché non si applicano alla rete host. I processi restano senza privilegi root, senza capability aggiuntive e con filesystem immagine in sola lettura; il volume dei dati rimane scrivibile.

Con host networking non esiste isolamento di rete tra il container e i servizi locali del server. Le regole firewall devono limitare SIP/RTP ai dispositivi e alle reti/provider previsti. Il web è inizialmente su loopback, non su tutte le interfacce.

Da un altro computer, senza cambiare la configurazione web:

```bash
ssh -L 8080:127.0.0.1:8080 nomeutente@IP_DEL_SERVER
```

Tenere aperto il tunnel e aprire **http://127.0.0.1:8080** nel browser. Il tunnel serve alla console; gli interni usano direttamente l’indirizzo raggiungibile del server per SIP e RTP.

Per un accesso diretto da una LAN fidata si può creare `.env` da `.env.example` e impostare, sostituendo l’indirizzo:

```dotenv
CENTRALINO_ORIGIN=http://192.168.1.10:8080
BIND_ADDRESS=0.0.0.0
```

Poi eseguire `docker compose up -d --wait`. Aprire esattamente l’origine impostata. HTTP non cifra l’accesso: per uso stabile scegliere VPN/tunnel o un reverse proxy HTTPS sul server. Con proxy sullo stesso host mantenere `BIND_ADDRESS=127.0.0.1` e impostare `CENTRALINO_ORIGIN=https://nome-del-centralino`; il proxy deve preservare `Host`. Il controllo di salute continua a funzionare collegandosi localmente con l’Host configurato.

La rete host evita il NAT aggiuntivo del bridge Docker; non risolve il NAT del router verso il provider. I parametri NAT di Asterisk e i requisiti del provider restano da verificare come indicato nel README.

### Windows, macOS, WSL e NAS

Docker Desktop supporta host networking dalla versione 4.34 come opzione da abilitare, con limiti diversi da Linux nativo. Non considerare automaticamente verificato l’accesso UDP dal dispositivo fisico alla VM. Per il runtime telefonico è previsto un host Linux raggiungibile dagli interni. Su NAS verificare supporto Compose, rete host, architettura e permessi del volume. In questo ambiente non sono stati verificati NAS, Docker Desktop, ARM64 o Raspberry Pi.

Riferimenti: [rete host Docker](https://docs.docker.com/engine/network/drivers/host/), [ordine e salute servizi Compose](https://docs.docker.com/compose/how-tos/startup-order/), [immagine Node ufficiale](https://hub.docker.com/_/node), [build Asterisk](https://docs.asterisk.org/Getting-Started/Installing-Asterisk/Installing-Asterisk-From-Source/Building-and-Installing-Asterisk/).

## Comandi di gestione

```bash
docker compose ps
docker compose logs --tail=100 web pbx
docker compose restart web
docker compose restart pbx
docker compose down
```

`down` ferma e rimuove i container senza cancellare il volume. Non aggiungere `-v`: cancellerebbe configurazione, password, rubrica, registro e messaggi vocali. Il volume predefinito si chiama `centralino_centralino-data`; mantenere il nome del progetto Compose `centralino` per ritrovare gli stessi dati. Non eseguire il setup mentre web o Asterisk sono in funzione.

Per controllare il motore tramite il socket della propria istanza:

```bash
docker compose exec pbx asterisk -C /var/lib/centralino/asterisk/asterisk.conf -rx 'core show version'
docker compose exec pbx asterisk -C /var/lib/centralino/asterisk/asterisk.conf -rx 'pjsip show endpoints'
```

## Dati, riavvio e password

Entrambi i processi usano UID/GID `10001:10001` e montano il volume nello **stesso percorso assoluto**, `/var/lib/centralino`. Questo è necessario perché il setup genera percorsi assoluti per include, socket, journal e segreteria. Docker inizializza un volume nuovo con l’ownership prevista dalle immagini. Non è necessario usare `chmod 777`, `privileged` o montare il socket Docker.

Il volume include database SQLite, chiavi SIP, AMI e PIN, configurazioni versionate, journal CDR, messaggi vocali e log Asterisk. Le policy di conservazione del README continuano ad applicarsi. Il limite di log Compose riguarda stdout/stderr dei container; i log Asterisk su volume richiedono la conservazione e rotazione descritte nel README.

Per cambiare la password admin, durante una finestra senza chiamate:

```bash
docker compose down
docker compose --profile tools run --rm setup
docker compose up -d --wait --wait-timeout 120
```

Il setup conserva password SIP, PIN e dati esistenti, riscrive la configurazione base per l’ambiente corrente e revoca tutte le sessioni. Non migrare un backup nativo copiandolo in un container già in esecuzione: occorre un backup coerente a servizi fermi e un nuovo setup per rigenerare i percorsi.

Per il backup completo fermare i servizi, salvare l’intero volume con lo strumento di backup Docker del proprio server, poi riavviare. La copia contiene credenziali: conservarla in una destinazione privata. Verificare il ripristino su un impianto isolato. L’esportazione JSON dalla console resta priva di password e non sostituisce questo backup.

## Aggiornamento

Conservare il backup e le immagini precedenti. Ricostruire durante una finestra di manutenzione:

```bash
docker compose build --pull
docker compose up -d --wait --wait-timeout 120
```

Questo ricostruisce i layer interessati dalle immagini base aggiornate; per forzare anche l’aggiornamento dei pacchetti Debian usare `docker compose build --pull --no-cache`. La versione Asterisk è fissata nel Dockerfile e va aggiornata esplicitamente dopo aver verificato la release ufficiale. Eseguire nuovamente il collaudo telefonico dopo ogni aggiornamento.

## Stato di verifica

Sono stati eseguiti test dell’applicazione e dei controlli di salute tramite HTTP e filesystem reali, oltre alla validazione YAML e shell. Il Dockerfile incorpora ora una prova di avvio Asterisk con UID non root, socket temporaneo e verifica dei moduli principali. **In questo ambiente Docker Engine non è disponibile**: le immagini non sono state costruite o avviate qui; la prova incorporata viene eseguita durante il build sul server di destinazione. Le chiamate reali richiedono i dispositivi telefonici e il provider.

Per l’errore `Stasis initialization failed` osservato nella prima immagine, vedere [correzione della documentazione XML](storico/DOCKER_STASIS_FIX.md). L’immagine aggiornata conserva tutto l’albero dei dati Asterisk, non solo i suoni; la patch non richiede una nuova configurazione del volume.
