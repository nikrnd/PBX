# Centralino 0.6.1

## Scheda Sicurezza riorganizzata
- Tutte le schede hanno la stessa struttura: titolo, descrizione e corpo, con le stesse spaziature. Su telefono le schede diventano una colonna.
- Riepilogo in alto: segnalazione, voce, certificato e blocchi attivi.
- Sezioni: Cifratura SIP e voce, Stato dei servizi, Sul telefono, Certificato del server, Protezione accessi, Regole di protezione.

## Origine del certificato: automatica o manuale
Nella sezione Certificato del server un selettore sceglie chi gestisce il certificato:
- **Automatica (Nginx Proxy Manager)**: il servizio `certsync` copia il certificato e lo aggiorna da solo. Generazione e caricamento manuali sono disattivati. Il pulsante è disattivato finché `certsync` non è attivo (profilo `certs` nel file `.env`).
- **Manuale**: generi o carichi il certificato. `certsync` non interviene e non sostituisce il certificato in uso.

Il cambio di origine non richiede di applicare la configurazione. Il server rifiuta le operazioni non previste dall'origine scelta (codici `cert_source_auto` e `cert_source_manual`).

## Correzione di certsync
Il servizio riavviava in continuo (`ENOENT` su `import/status.json`). Ora il container ha la capacità `DAC_OVERRIDE`, necessaria per scrivere nella cartella dati di proprietà del servizio, e la scrittura dello stato è facoltativa: se fallisce, la causa compare nella scheda senza bloccare la copia del certificato.

## Aggiornamento dalla 0.6.0
Nessuna migrazione di dati. Ricostruisci le immagini `centralino-web:0.6.1` e `centralino-pbx:0.6.1`, poi riavvia i servizi. Al primo avvio l'origine del certificato resta manuale, come prima.
