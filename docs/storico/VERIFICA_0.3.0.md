# Verifica Centralino 0.3.0

Data: 4 novembre 2026. Runtime: Node 24.22.1. Dipendenze di test già presenti:
jsdom 30.1.3 e yaml 2.9.1.

## Esiti

| Verifica | Esito |
|---|---|
| Suite completa `npm test` | **113 superati, 0 falliti, 0 saltati** |
| Sintassi JavaScript e shell `npm run check` | Superata |
| Sintassi del generatore di pacchetti Python | Superata |
| Parsing CSS e proprietà del contenitore di scorrimento | Superati con jsdom/CSSOM |

La suite precedente resta coperta insieme a 13 nuove prove specifiche della
versione. L'output è in `test-results-0.3.0.txt`.

## Interni e aggiornamento dei dati

- Nuovi interni con numero e nome, senza tipo o porta; unicità dei numeri e
  vincoli del gruppo di squillo e della segreteria mantenuti.
- Aggiornamento automatico di dati precedenti: ID, numeri, password, nomi,
  abilitazioni, rubrica, chiamate, routing, amministratore, 2FA, sessioni,
  credenziali AMI e indirizzo del centralino conservati.
- Migrazione atomica e idempotente; revisione incrementata, scritture obsolete
  rifiutate e revisione applicata mantenuta coerente.
- Configurazione PJSIP/dialplan e fingerprint identici prima e dopo la
  migrazione: la normalizzazione dei dati non modifica la telefonia.
- Stato ordinario privo di password; provisioning protetto e senza campi di
  categoria/porta; indirizzo del centralino validato nelle impostazioni.
- Aggiornamento dei dati dimostrativi già salvati e compatibilità del vecchio
  collegamento alla pagina del dispositivo.

## Interazioni della console

- Tutte le pagine prive di etichette e scelte dedicate al dispositivo precedente.
- Scorrimento del menu conservato durante polling e ricerca.
- Menu mobile con stato ARIA, sfondo richiudibile, pagina sottostante `inert`,
  blocco dello scorrimento, focus nel menu, ciclo Tab/Shift+Tab ed Escape.
- Chiusura del menu dopo la navigazione e ripristino corretto passando a desktop.
- Finestre con nome accessibile e blocco dello scorrimento fino alla chiusura.
- Salvataggio di interni, contatti, flusso, preferenze, indirizzo e trunk; bozze,
  errori, conflitti, aggiornamenti concorrenti e password conservati.
- Dati CDR, contatori e grafici continuano ad aggiornarsi.
- Percorso reale HTTP attraverso due proxy: login, 2FA, cookie, CSRF,
  salvataggi, persistenza e limiti per visitatore verificati.

## Limiti

Le prove dell'interfaccia usano DOM, CSSOM e richieste HTTP reali, senza un
motore di impaginazione del browser. L'infrastruttura di anteprima gestita
non è disponibile in questo ambiente: **resa visuale, geometria del layout,
gesti touch e tastiera virtuale su dispositivi reali non sono stati verificati**.
Le regole CSS coprono desktop, tablet, telefoni piccoli, schermi bassi, aree
sicure e viewport dinamico; la matrice di collaudo manuale è in `COLLAUDO.md`.

Docker Engine, Asterisk e dispositivi fisici non sono disponibili qui.
I reload applicativi sono provati con AMI simulato; telefonia, audio, provider
e firewall vanno collaudati sull'impianto. Il comando isolato
`sh tools/verify-docker.sh` resta disponibile per il server Linux.
