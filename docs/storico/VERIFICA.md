> Report storico della 0.2.0. Per la correzione NPM esterno consultare [VERIFICA_0.2.1.md](VERIFICA_0.2.1.md).

# Verifica della versione 0.2

Data: 3 novembre 2026. Ambiente Linux, Node.js 24.22.1, SQLite 3.53.4. Le immagini previste utilizzano Node 24.22.2 e Asterisk 22.11.0; non sono state eseguite nell’ambiente di sviluppo.

## Risultato

**59 test automatici superati, zero errori e zero test saltati.** Output completo e copertura in test-results-0.2.txt. Controllo sintattico di tutti i moduli JavaScript e script shell superato; git diff --check senza errori. Audit npm: **zero vulnerabilità segnalate**, incluse le 37 dipendenze di sviluppo; output in audit-npm-0.2.json. Il servizio in produzione non installa dipendenze npm esterne.

| Area | Test | Verifica |
|---|---:|---|
| API HTTP | 10 | Autenticazione, CSRF, Host/Origin, CRUD, scritture simultanee, password trunk preservata, riferimenti FXS, AMI offline, originate/hangup simulati, limiti, reset durante login e arresto ordinato |
| GUI e moduli | 10 | Tutti i pulsanti Salva, creazione e modifica, conflitti visibili e testo preservato, doppio submit, escaping, CSV, login 2FA, anteprima e persistenza dopo riapertura |
| Modello e dialplan | 7 | Numeri consentiti, internazionali, injection, duplicati FXS, segreti, orari e isolamento ingressi |
| Persistenza | 7 | Riavvio SQLite, migrazione 0.1, segreti preservati, retention, CDR parziali/rotazione/duplicati, apply con chiamate attive e rollback |
| Protocollo AMI | 1 | Socket TCP reale con frame frammentati, correlation ID e completamento liste |
| Guardie Docker | 4 | Healthcheck HTTP reale, rifiuto HTML/modalità errata, avvio senza setup e regressione XML Stasis |
| Sicurezza e deployment | 18 | RFC 6238, codici monouso, scrypt e upgrade concorrente, sessioni, cookie, vincoli Internet, limiti persistenti, proxy, ACL, payload, symlink, provisioning recente e YAML/TLS |
| Processo server | 2 | Avvio reale, health, SIGTERM e persistenza; rifiuto porta non valida e HTTPS senza 2FA |

I test GUI usano jsdom e il backend HTTP/SQLite reale. Riproducono anche l’ombra della proprietà form.id causata dai controlli con nome id, il difetto originale dei pulsanti Salva. Le chiamate Asterisk vengono simulate: non si produce traffico telefonico reale né vengono usate credenziali dell’impianto.

La copertura Node è riportata nel log: auth, store, CDR e security raggiungono il 100% delle linee; server 99,59%. Non misura la resa in un browser reale, l’esecuzione di Asterisk o la sicurezza del server pubblico. La CLI 2FA ha copertura automatica parziale ed è stata verificata separatamente anche in un terminale interattivo.

## Prova interattiva aggiuntiva

Su un database temporaneo, senza dati dell’utente: attivazione TOTP mediante codice valido, emissione di otto codici di recupero, controllo della memorizzazione come hash, revoca delle sessioni e disattivazione con conferma esplicita. Tutti i controlli sono riusciti. Il database di prova è stato eliminato; nessun segreto di prova operativo è incluso nei pacchetti.

Verificata anche l’integrità dei due ZIP e l’esclusione di dati runtime, .env reale, dipendenze installate e repository. L’aggiornamento è stato estratto su una copia temporanea del Compose 0.1 con porta personalizzata 8070: .env, Compose e dati sentinella sono rimasti invariati, e i sei test di deployment sono stati ripetuti con esito positivo su quella copia. La prova non ha avviato container.

## Verifiche non eseguibili qui

Docker Engine, Asterisk, MP202 e provider SIP non sono disponibili nell’ambiente. Lo script verify-docker.sh ha restituito **77 — NON ESEGUITO: Docker non è disponibile**. Sono stati verificati parsing YAML, restrizioni ereditate, script e healthcheck su HTTP/filesystem reali; non sono stati eseguiti docker compose config, build, avvio container, scansione immagini o test integrati Nginx/certificato.

Il servizio di anteprima browser non è disponibile perché manca il daemon locale (sites-previewd mailbox is unavailable). La GUI è stata testata a livello DOM e integrazione HTTP; non è stato svolto un collaudo visuale su browser reale.

Rimangono da verificare sul server finale: firewall IPv4/IPv6, certificato e rinnovo, dominio pubblico, VPN e rotte, gateway, RTP/audio, DTMF, segreteria, trasferimenti, trunk, ripristino completo, spazio disco e disponibilità. Non è stato eseguito un penetration test dell’indirizzo pubblico.

## Ripetere i test

Su Node 24 compatibile:

```bash
npm ci --ignore-scripts
npm run check
npm run test:coverage
npm audit
```

Su un host Docker, senza avviare servizi o montare dati reali:

```bash
sh tools/verify-docker.sh
```

Questo costruisce lo stage di verifica e le immagini applicative. Il Dockerfile PBX esegue una prova di avvio Asterisk e controllo moduli. Completare poi [AGGIORNAMENTO_0.2.md](AGGIORNAMENTO_0.2.md), [SICUREZZA.md](../SICUREZZA.md) e [COLLAUDO.md](../COLLAUDO.md) sull’impianto reale. I test superati non costituiscono una garanzia di assenza di attacchi o problemi.
