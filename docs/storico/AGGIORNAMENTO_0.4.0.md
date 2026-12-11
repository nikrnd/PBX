# Aggiornamento 0.3.0 → 0.4.0

1. **Backup del volume dei dati** (`docker run --rm -v centralino_centralino-data:/d -v $PWD:/b alpine tar czf /b/centralino-dati.tgz -C /d .`). La migrazione è a senso unico: dopo l'avvio con la 0.4.0 non si torna alla 0.3.0 senza ripristinare il backup.
2. Sostituire i file del progetto mantenendo `.env` e il volume. Aggiungere a `.env` le nuove variabili desiderate (vedere `.env.example`); se mancano valgono i predefiniti, identici ai precedenti.
3. `docker compose build && docker compose up -d --wait --wait-timeout 180`.

Cosa succede al primo avvio:
- L'unico amministratore della 0.3.0 (password e 2FA) diventa l'utente `admin` con ruolo Amministratore. La password resta quella di prima.
- Le sessioni aperte vengono chiuse una volta.
- La configurazione telefonica attiva non cambia; con le porte predefinite non viene richiesto di riapplicare.
- Con il profilo Internet l'accesso richiede ora la 2FA **per ogni utente**: gli utenti nuovi la ricevono alla creazione.
- Nel registro attività compaiono gli autori delle operazioni a partire dalla 0.4.0.

Senza Docker: `git pull`/copia dei file, `npm run sync`, riavvio di `centralino-asterisk` e `centralino-web`.
