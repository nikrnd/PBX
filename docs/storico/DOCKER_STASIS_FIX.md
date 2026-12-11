# Correzione avvio PBX: documentazione XML e Stasis

I log allegati il 2 novembre 2026 mostrano che il processo Asterisk esce prima del completamento dell’avvio:

```text
Cannot update type 'declined_message_types' in module 'stasis' because it has no existing documentation!
Stasis initialization failed. ASTERISK EXITING!
```

La precedente immagine copiava dal builder solo `/usr` e i suoni: ometteva la documentazione XML installata in `/var/lib/asterisk/documentation`. La configurazione del centralino usa `/var/lib/asterisk` come `astdatadir`; Stasis richiede le definizioni XML durante l’inizializzazione. L’esito `unhealthy` è una conseguenza del processo che termina, non un tempo di attesa insufficiente.

La correzione copia nell’immagine l’intero albero `/var/lib/asterisk` generato dalla stessa build. Il Dockerfile controlla che `core-en_US.xml` esista e includa la definizione `declined_message_types`. Il nuovo controllo preliminare segnala un’immagine incompleta prima di avviare il PBX.

È stata aggiunta una prova di avvio al build: gira con UID 10001, directory temporanee e socket Unix dedicato, senza trasporti SIP o listener AMI. Attende l’avvio del core e verifica che i moduli PJSIP, dialplan, voicemail e CDR risultino attivi. Se la prova fallisce, il build termina con il log di Asterisk; il risultato non viene considerato un’immagine valida.

## Applicare la patch a un’installazione esistente

L’archivio `centralino-docker-stasis-fix.zip` contiene quattro file dentro `docker/` e questa guida. Estrarlo sopra la cartella del progetto esistente, per esempio `/home/debian/centralino`, mantenendo tale struttura. Non contiene `.env`, `compose.yaml`, database o password. L’archivio completo `centralino-kit.zip` è già aggiornato.

Dalla cartella del progetto:

```bash
docker compose build pbx
docker compose up -d --force-recreate --wait --wait-timeout 120
docker compose ps
```

Il builder mantiene i layer precedenti quando sono disponibili in cache: non occorre forzare `--no-cache`. La correzione riguarda i file statici dell’immagine, quindi non occorre ripetere il setup o reinizializzare il volume. Conservare il nome di progetto Compose già utilizzato.

L’esito atteso di `docker compose ps` è `healthy` per `pbx` e `web`. Se il build fallisce nella nuova prova di avvio o i servizi rimangono non pronti, raccogliere il relativo log; non rimuovere il controllo di salute per nascondere l’errore.

## Verifica eseguita

- 22 test automatici superati, incluso il caso che ricrea un’installazione con soli suoni e verifica il rifiuto della documentazione mancante/incompleta.
- Controllo sintattico degli script shell e JavaScript.
- Controllo degli archivi generati e dei percorsi inclusi.

Docker Engine non è disponibile nell’ambiente di sviluppo: la nuova prova reale di avvio è incorporata nel Dockerfile, ma verrà eseguita durante il build sulla macchina di destinazione. I log ricevuti confermano il problema della vecchia immagine; l’avvio della nuova sul server deve ancora essere confermato.

Riferimento tecnico: il [Makefile ufficiale Asterisk](https://github.com/asterisk/asterisk/blob/master/Makefile) installa i file `core-*.xml` nella sottocartella `documentation` di `ASTDATADIR`.
