# Centralino

Console web in italiano per gestire un centralino VoIP basato su **Asterisk 22 LTS**.
Interni, gruppo di squillo, orari, segreteria, trunk SIP, rubrica e registro chiamate, tutto da browser.

> **Stato:** v0.6.6. È testata a livello di API e generatore di configurazione. Prima dell'uso reale va collaudata su Asterisk e con telefoni veri (vedi [COLLAUDO](docs/COLLAUDO.md)).

## Cosa fa

- Fino a 32 interni, ognuno con numero, nome e credenziali proprie
- Chiamate dalla console: squilla prima il tuo telefono, poi la destinazione
- Trasferimenti da telefono (`##` diretto, `*2` con consultazione)
- Gruppo di squillo, orari di apertura e segreteria con PIN (`*97`)
- Un trunk SIP verso il provider
- Rubrica con importazione degli interni ed esportazione vCard/CSV
- Registro chiamate con statistiche ed esportazione CSV/JSON
- Utenti con ruolo amministratore o manager, 2FA TOTP, protezione dai tentativi di accesso
- SIP cifrato (TLS/SRTP) attivabile dalla console

La console non è un softphone: l'audio passa tra telefoni, Asterisk e provider.

## Avvio rapido (Docker)

Serve un server Linux con Docker e Docker Compose v2.

```bash
git clone https://github.com/nikrnd/PBX.git centralino
cd centralino
cp .env.example .env                              # porte e indirizzi, facoltativo
docker compose build                              # il primo build compila Asterisk (qualche minuto)
docker compose --profile tools run --rm setup     # chiede la password admin
docker compose up -d --wait
```

Apri **http://127.0.0.1:8080** e accedi come `admin`.
La console ascolta solo su loopback: da un altro computer usa un tunnel SSH
(`ssh -L 8080:127.0.0.1:8080 utente@server`) o uno dei profili descritti sotto.

Poi:
1. In **Impostazioni** inserisci l'indirizzo del server raggiungibile dai telefoni.
2. In **Interni → Credenziali** trovi utente e password da configurare su ogni telefono.
3. Premi **Applica modifiche** per attivare la configurazione su Asterisk.

## Avvio senza Docker

Servono Node.js ≥ 24.13 e Asterisk 22 sullo stesso server, con lo stesso utente.

```bash
npm run setup                                                   # password admin
TZ=Europe/Rome asterisk -f -C "$PWD/.data/asterisk/asterisk.conf"   # terminale 1
npm start                                                       # terminale 2
```

Il servizio non ha dipendenze npm a runtime. Non tocca `/etc/asterisk`: genera la sua configurazione in `.data/`.

## Configurazione

Tutte le impostazioni non segrete stanno in `.env` (vedi .env.example).

| Porta | Default | Note |
|---|---|---|
| Console web | 8080 TCP | solo loopback, salvo proxy o LAN |
| SIP | 5060 UDP | da aprire verso i telefoni |
| SIP TLS | 5061 TCP | solo se attivi la cifratura |
| Audio RTP | 10000–10199 UDP | da aprire verso i telefoni |
| AMI | 5038 TCP | solo loopback, mai esposta |

Le password non vanno mai in `.env`: si impostano con il setup e dalla console.

## Documentazione

| Argomento | Guida |
|---|---|
| Installazione completa, anche dietro due reverse proxy | [INSTALLAZIONE.md](INSTALLAZIONE.md) |
| Dettagli Docker | [docs/DOCKER.md](docs/DOCKER.md) |
| Accesso da Internet in sicurezza (HTTPS + 2FA) | [docs/SICUREZZA.md](docs/SICUREZZA.md) |
| Due reverse proxy | [docs/DUE_PROXY.md](docs/DUE_PROXY.md) |
| Ruoli, utenti e porte | [docs/RUOLI_E_PORTE.md](docs/RUOLI_E_PORTE.md) |
| Cifratura SIP/voce | [docs/CIFRATURA_0.5.0.md](docs/CIFRATURA_0.5.0.md) |
| Certificati da Nginx Proxy Manager | [docs/PROTEZIONE_E_CERTIFICATI_0.6.0.md](docs/PROTEZIONE_E_CERTIFICATI_0.6.0.md) |
| Interni con IP variabile | [docs/SIP_DINAMICO.md](docs/SIP_DINAMICO.md) |
| Collaudo prima dell'uso | [docs/COLLAUDO.md](docs/COLLAUDO.md) |
| Note delle versioni precedenti | [docs/storico/](docs/storico/) |

## Sviluppo

```bash
npm ci
npm run check   # sintassi JS e shell
npm test        # suite completa (node --test)
```

Struttura:

```
server/   backend Node.js (API, generatore Asterisk, AMI, CDR, utenti, 2FA, TLS)
dist/     interfaccia web (HTML, JS, CSS statici)
docker/   immagine Asterisk, healthcheck, nginx
tests/    test automatici
tools/    controlli, smoke test, creazione del pacchetto zip
pbx/      esempi di unit systemd
docs/     guide
```

## Limiti attuali

Un trunk, un gruppo di squillo, una casella vocale, un intervallo orario al giorno.
Non ci sono code con operatori, IVR, festività, conferenze, registrazione delle chiamate, fax, WebRTC, provisioning dei telefoni o alta disponibilità.
Configurazioni NAT complesse e provider con requisiti particolari richiedono adattamenti manuali.

## Dati e backup

`.data/` (o il volume Docker `centralino-data`) contiene database, credenziali SIP, messaggi vocali e log: **non va mai pubblicata né messa in Git**.
L'esportazione JSON dalla console non contiene password e non è un backup. Per un backup completo ferma i servizi e copia l'intera cartella dati.
