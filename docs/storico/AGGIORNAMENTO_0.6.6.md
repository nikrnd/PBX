# Centralino 0.6.6

Versione dedicata alle risorse: le funzioni sono le stesse della 0.6.5.

## Console web
- **Aggiornamenti leggeri:** ogni 10 secondi la pagina riceve solo lo stato del centralino. Registro chiamate e configurazione arrivano di nuovo solo quando cambiano (prima circa 370 KB a ogni aggiornamento con 2000 chiamate, ora circa 1 KB).
- **Scheda nascosta:** se la scheda del browser non è visibile la pagina non interroga il servizio; si aggiorna appena torna visibile.
- **Pagina ridisegnata solo se serve**, e date formattate senza ricreare i formattatori a ogni riga.
- **File della console compressi** (gzip) e validati con ETag: al ricaricamento il browser non li scarica di nuovo.
- **Servizio:** istruzioni SQL preparate una volta, configurazione letta senza rianalizzarla a ogni evento, giornale delle chiamate letto solo quando il file cambia.

## Asterisk
- **Moduli:** non vengono più caricati i moduli che il centralino non usa (code, conferenze, ARI, fax, CEL e simili). Gli impianti esistenti ricevono il nuovo elenco al prossimo avvio, salvo che `modules.conf` sia stato modificato a mano.
- **Eventi AMI:** la console riceve solo le classi di eventi che usa, non più i rapporti RTCP di ogni chiamata.
- **Immagine:** eseguibili senza simboli di debug, documentazione XML ridotta a quella necessaria (Asterisk la tiene in memoria), niente file di sviluppo. Allocatore con meno arene di memoria.
- **Correzione:** la cartella del giornale delle chiamate (`log/cdr-custom`) viene creata da setup e avvio. Prima mancava sulle nuove installazioni e Asterisk non scriveva il giornale su disco; il registro arrivava solo dagli eventi AMI.

## Immagini Docker
- La console usa la stessa base Debian del PBX e contiene solo l'eseguibile Node.js, senza npm.
- Il controllo di salute della console non avvia più un secondo processo Node.js.
- `certsync` attende tra un controllo e l'altro senza tenere Node.js in memoria.

## Aggiornamento
Ricostruisci le due immagini (`docker compose build`) e riavvia con `docker compose up -d --wait`, in un momento senza chiamate. Dati, credenziali e configurazione restano invariati.
