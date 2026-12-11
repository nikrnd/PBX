# Centralino 0.3.0 — interni e interfaccia

## Cosa cambia

Gli interni hanno numero, nome, stato e credenziali proprie. Il modulo di
creazione e le schede non richiedono una categoria di dispositivo né una
porta fisica. La pagina dedicata al dispositivo è stata rimossa.

In **Impostazioni** si trova l'indirizzo del centralino da mostrare nelle
credenziali. Il vecchio indirizzo già salvato viene conservato. Il campo è
un promemoria per la configurazione dei client: non configura rete o NAT.

Il menu laterale ha un'area di scorrimento indipendente dalla pagina, con
posizione conservata durante aggiornamenti e ricerca. Su mobile si apre
come pannello, blocca la pagina sottostante e si chiude selezionando una
sezione, toccando lo sfondo, usando il pulsante Chiudi o premendo Escape.
La navigazione da tastiera rimane nel pannello finché è aperto.

Su telefono, registro e rubrica usano righe organizzate come schede;
moduli e finestre diventano a colonna singola, i campi usano testo da
16 px, le azioni principali rimangono visibili nelle finestre scorrevoli
e i controlli principali hanno un'area di almeno 44 px. Filtri e menu
scorrono nella propria area. Il layout tiene conto delle aree sicure e
dell'altezza dinamica dello schermo.

## Aggiornare l'installazione funzionante

Estrai `centralino-aggiornamento-0.3.0.zip` **dentro la cartella `centralino`**,
sovrascrivendo i file inclusi. La patch conserva `.env`, tutti i file Compose
e il volume persistente. Usa gli stessi file/profili Compose già in uso:

```bash
docker compose build web
docker compose up -d --no-deps --force-recreate --wait --wait-timeout 120 web
docker compose logs --tail=30 web
```

Il log deve riportare **Centralino 0.3.0**. Il tag dell'immagine può restare
quello del tuo Compose personalizzato: il comando `build web` ricostruisce
quel tag con i nuovi sorgenti. La telefonia continua nel container PBX;
l'aggiornamento ricrea soltanto la console web.

Ricarica la pagina dal browser. Gli URL degli asset includono la versione
per favorire il caricamento della nuova interfaccia.

## Migrazione dei dati

Al primo avvio la console aggiorna automaticamente i dati in una transazione:

- Mantiene ID, numeri, nomi, abilitazioni e password degli interni.
- Sposta l'indirizzo già impostato in `settings.pbxHost`.
- Elimina le vecchie categorie e le assegnazioni alle porte fisiche.
- Conserva rubrica, chiamate, flusso, trunk, PIN, credenziali AMI,
  amministratore, 2FA e sessioni.
- Incrementa la revisione per rifiutare eventuali scritture di moduli vecchi.
  Se la configurazione era applicata, mantiene coerente la revisione applicata.

La configurazione telefonica generata rimane identica: l'aggiornamento del
modello non richiede di cambiare le credenziali sui telefoni. Le modifiche
telefoniche successive si attivano normalmente con **Applica modifiche**.

Anche i dati dimostrativi già salvati nel browser vengono aggiornati;
il vecchio collegamento `#gateway` apre le impostazioni.

Le opzioni di accesso già configurate, inclusi proxy fidati, porta 8070 e
`CENTRALINO_SIP_ALLOWED_CIDRS=0.0.0.0/0`, restano operative.

Per una nuova installazione usa il kit completo e [INSTALLAZIONE.md](../../INSTALLAZIONE.md).
Per risultati e limiti delle prove vedi [VERIFICA_0.3.0.md](VERIFICA_0.3.0.md).
