# Cifratura SIP e voce (0.5.0)

Dalla console, sezione **Sicurezza** (solo amministratori), si attivano:

- **TLS** per la segnalazione SIP (registrazione, numeri chiamati): porta TCP `CENTRALINO_TLS_PORT` (predefinita 5061, in `.env`).
- **SRTP** (schema SDES) per l'audio delle conversazioni tra interni.

## Modalità SIP
| Modalità | Sockets | Uso |
|---|---|---|
| Solo UDP | UDP 5060 | predefinita, identica alla 0.4.0 |
| UDP + TLS | UDP 5060 + TCP 5061 | migrazione: sposta un telefono alla volta |
| Solo TLS | TCP 5061 | massima protezione; richiede la linea del provider disattivata (il provider usa UDP) |

SRTP: *Disattivata* / *Facoltativa* (cifra se il telefono lo supporta) / *Obbligatoria* (senza cifratura la chiamata non parte). Richiede TLS, perché le chiavi SDES viaggiano nella segnalazione: su UDP sarebbero in chiaro. Le chiamate verso il provider restano UDP/RTP: il centralino decifra e inoltra.

## Certificato
- **Genera autofirmato**: EC P-256, 5 anni, con gli indirizzi (IP/nomi) indicati. I telefoni devono fidarsi del certificato (usa *Scarica per i telefoni*) oppure disattivare la verifica del server.
- **Carica il tuo**: certificato PEM (server per primo, poi intermedi) e chiave PEM senza password; RSA ≥ 2048 o EC P-256/P-384. Controlli: chiave corrispondente, non scaduto.
- La chiave è salvata con permessi 0600 in `asterisk/tls/`, non compare in esportazioni, log o API.

## Procedura
1. Sicurezza → genera o carica il certificato.
2. Scegli *UDP + TLS* e SRTP *Facoltativa* → Salva → **Applica modifiche**.
3. **Riavvia Asterisk** (`docker compose restart pbx`): porte e certificato sono letti all'avvio. La scheda mostra se la porta TLS è davvero in ascolto.
4. Apri nel firewall TCP 5061. Sul telefono: trasporto TLS, porta 5061, SRTP SDES.
5. Quando tutti i telefoni sono migrati, passa a *Solo TLS* / SRTP *Obbligatoria*.

## Aggiornamento dalla 0.4.0
Ricostruire le immagini (`docker compose up -d --build`): l'immagine Asterisk ora include libsrtp2. Senza attivare nulla il comportamento resta identico alla 0.4.0 (configurazione e impronta invariate). Aggiungere `CENTRALINO_TLS_PORT=5061` a `.env` (facoltativo).

## Interfaccia mobile
Le finestre (es. *Nuovo utente*) non allargano più la pagina su telefono; l'elenco utenti diventa una scheda per utente.

## Nota 0.5.1
Il certificato autofirmato è ora marcato come autorità (CA:TRUE, keyCertSign): Android lo installa da *Installa certificato → Certificato CA*. I certificati generati con la 0.5.0 vanno rigenerati (Sicurezza → Genera autofirmato), poi Applica e riavvia Asterisk.
