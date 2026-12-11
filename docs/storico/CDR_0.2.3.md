# Aggiornamento 0.2.3 — registro chiamate e grafici

La patch `centralino-cdr-fix-0.2.3.zip` aggiorna l'installazione esistente, inclusa la 0.2.2. I percorsi nello ZIP sono relativi alla cartella `centralino`: estrarlo **dentro quella cartella**, non nella cartella superiore. Non contiene `.env`, Compose o dati persistenti. Conserva porta 8070, profilo dei proxy, 2FA, credenziali SIP, rubrica, configurazione e chiamate già raccolte.

## Correzioni

- Grafico su tutte le 24 ore di Roma, con chiamate in entrata, in uscita e interne. Prima le interne e le ore fuori 08:00–19:59 non producevano barre.
- Aggiornamento dei dati ogni 10 secondi anche con una bozza su un'altra pagina. I valori dei moduli e la loro revisione restano protetti.
- Importazione del journal aggiornata anche quando si richiede lo stato via API. Le nuove chiamate concluse raggiungono subito il prossimo aggiornamento della GUI.
- Raccolta anche dagli eventi AMI `Cdr`, con sequenza e timestamp espliciti. Il record del file e quello dell'evento usano la stessa chiave `uniqueid:sequence`, evitando duplicati.
- Recupero dopo troncamento e ricrescita del file sullo stesso inode, scritture parziali, campi CSV con virgole/virgolette/a capo e riavvio. Cursori indipendenti per `cdr-custom` e il percorso legacy `cdr_custom`.
- Rilettura una tantum del journal all'aggiornamento del parser. Recupera i record leggibili ancora presenti nel periodo di conservazione; le righe già importate non vengono duplicate. Supportati il formato del progetto a 9 campi e il campione ufficiale `cdr_custom` a 19 campi con sequenza. Le date legacy senza fuso sono interpretate in Europe/Rome, come il PBX Docker.
- Stato visibile del registro: attesa della prima chiamata, ultimo aggiornamento o errore di raccolta. Gli errori di lettura/importazione non vengono più mostrati come un semplice registro vuoto.

## Applicare la patch

Copiare lo ZIP, per esempio in `/home/debian/centralino-cdr-fix-0.2.3.zip`. Dalla cartella dell'installazione:

```bash
cd /home/debian/centralino
unzip -o ../centralino-cdr-fix-0.2.3.zip -d .
docker compose build web pbx
```

Il build del PBX verifica anche la presenza di `cdr_manager.so`. **Attendere la fine delle chiamate in corso** prima dei comandi successivi: il riavvio del PBX interromperebbe una conversazione.

```bash
docker compose stop web pbx
docker compose --profile tools run --rm setup node server/repair-cdr.mjs
docker compose up -d --force-recreate --wait --wait-timeout 180
docker compose ps
```

Il comando `repair-cdr.mjs` riscrive soltanto `cdr.conf`, `cdr_custom.conf` e `cdr_manager.conf` generati dal progetto, aggiunge i campi necessari agli eventi e disabilita il batching per registrare alla conclusione delle chiamate. Non richiede o cambia password e non rigenera gli interni. Non è il setup iniziale: non eseguire il setup senza questo comando aggiuntivo per fare l'aggiornamento.

Continuare a usare lo stesso `.env` e gli stessi file `-f` del proprio impianto. Se il profilo è indicato da `COMPOSE_FILE` nel `.env`, i comandi sopra lo caricano automaticamente. Se prima si usava `-f compose.yaml -f compose.proxy.yaml`, mantenere entrambe le opzioni in tutti i comandi. La patch conserva il nome dell'immagine del proprio Compose; la versione effettiva del programma è nel log web e in `/api/mode` e deve essere **0.2.3**.

## Verifica sull'impianto

1. Ricaricare completamente il browser dopo l'aggiornamento. Verificare che web e PBX siano `healthy`.
2. Completare una chiamata controllata **201 → 202**, rispondere e riagganciare. Aspettare il successivo aggiornamento, normalmente entro 10 secondi. La chiamata deve comparire in Panoramica e Registro; il grafico deve avere una barra **Interne** nell'ora corretta.
3. Provare una seconda chiamata, riavviare soltanto web e riaprire il registro. Le chiamate devono restare presenti senza raddoppiare.
4. Salvare una bozza della linea SIP senza inviarla, passare alla panoramica e completare un'altra chiamata. I contatori devono crescere e tornando alle impostazioni la bozza deve restare presente.

Il registro conserva chiamate **concluse**, non registrazioni SIP o tentativi di login. I trasferimenti e i canali Local possono produrre più segmenti CDR con sequenze distinte: i numeri rappresentano record CDR, non una misura di fatturazione. La tabella mostra gli ultimi 2.000 record; il grafico usa il registro caricato. La conservazione continua a seguire l'impostazione dell'ufficio.

Se prima Asterisk non aveva scritto alcun record, le chiamate storiche assenti dal journal non sono ricostruibili. Il recupero automatico riguarda i dati ancora disponibili sul volume. I record fuori conservazione non vengono reimportati.

## Diagnosi se il registro resta in attesa

Eseguire questi comandi dopo una chiamata conclusa:

```bash
docker compose exec pbx sh -c 'asterisk -C "$CENTRALINO_DATA_DIR/asterisk/asterisk.conf" -rx "cdr show status"'
docker compose exec pbx sh -c 'asterisk -C "$CENTRALINO_DATA_DIR/asterisk/asterisk.conf" -rx "module show like cdr"'
docker compose logs --since=5m --tail=100 web pbx
```

Il motore CDR deve essere abilitato, i backend `cdr_custom` e `cdr_manager` operativi e il journal scrivibile. Il percorso previsto nel container è `/var/lib/centralino/asterisk/log/cdr-custom/Master.csv`. Non cancellare file o cursori per tentare il recupero. Lo stato autenticato `/api/state` include `runtime.cdr` con stato, sorgente, ultima importazione, righe non leggibili ed eventuali dati in attesa; non include credenziali.

## Test isolati

```bash
sh tools/verify-docker.sh
```

Lo script non usa porte o volumi dell'impianto: costruisce immagini di verifica, avvia Asterisk e web in un namespace senza rete esterna, registra due client SIP simulati e genera una chiamata **Local** di circa un secondo in un contesto creato soltanto nel volume temporaneo. Richiede che Asterisk scriva un CDR reale e che quel record compaia nell'API. Non telefona al provider e non certifica audio/RTP o MP202 fisico. Risultati delle prove già eseguite in `VERIFICA_0.2.3.md`.

Riferimenti: [formato CDR e timestamp](https://docs.asterisk.org/Asterisk_22_Documentation/API_Documentation/Dialplan_Functions/CDR/), [configurazione custom CDR ufficiale](https://github.com/asterisk/asterisk/blob/master/configs/samples/cdr_custom.conf.sample), [campi personalizzati AMI CDR](https://github.com/asterisk/asterisk/blob/master/configs/samples/cdr_manager.conf.sample).
