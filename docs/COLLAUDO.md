# Collaudo prima della messa in esercizio

Annotare versione del centralino, Asterisk e Node, dispositivi o applicazioni in uso, IP del server e dei client, subnet, provider, data, esecutore ed esito. Il completamento dei test automatici non implica l’esito di queste verifiche fisiche.

| Prova | Procedura | Criterio di accettazione |
|---|---|---|
| Avvio | Riavviare i servizi | Nessun errore nei log; console collegata al motore; database conservato |
| Accesso | Tentare accesso errato, poi corretto; disconnettere | Le API protette rifiutano le sessioni non valide; logout effettivo |
| Salvataggi GUI | Salvare contatto, interno, indirizzo del centralino, orari, impostazioni e trunk; ricaricare e riavviare web | Dati conservati, password SIP preservate; errori visibili e pulsanti nuovamente utilizzabili |
| Menu indipendente | Su desktop basso, scorrere il menu laterale e poi la pagina principale | Posizioni indipendenti; tutte le voci accessibili; il polling conserva lo scorrimento del menu |
| Mobile | Aprire a 320, 375, 390, 600 e 840 px; provare menu, moduli, registro, rubrica e credenziali | Nessuno scorrimento orizzontale dell'intera pagina; azioni raggiungibili, menu richiudibile e finestre utilizzabili con tastiera aperta |
| Bozze dei moduli | Modificare linea SIP e preferenze insieme, salvare solo le preferenze, lasciare una bozza oltre 10 secondi fuori dal campo | Bozza e password conservate; secondo salvataggio funzionante; errore di rete visibile vicino a Salva |
| Due reverse proxy | Accedere dal dominio pubblico, salvare e riaprire tutti i moduli; provare due client | Host/Origin/cookie corretti; accessi distinti; IP del visitatore correttamente riconosciuto |
| 2FA | Provare password senza codice, codice errato, codice corretto e recupero; ritentare un codice usato | Accesso solo con entrambi i fattori; codici monouso; nessun segreto nei log ordinari |
| HTTPS | Verificare da rete esterna certificato, cookie Secure e API senza login | Certificato valido senza eccezioni; API protette rispondono 401; backend 8070 non esposto |
| Inattività | Lasciare la GUI aperta senza interazioni per oltre 30 minuti | Ritorno al login; il polling non prolunga la sessione |
| Interni | Registrare 201 e 202 su due dispositivi o applicazioni | La console conferma entrambi gli interni; le credenziali funzionano |
| Audio interno | Chiamare 201 → 202 e 202 → 201 per almeno 2 minuti | Squillo corretto, audio bidirezionale stabile, nessun taglio |
| DTMF | Chiamare un servizio di test del provider autorizzato | Tutte le cifre riconosciute con RFC 2833/4733 |
| Click to call | Chiamare 202 dal pannello scegliendo origine 201 | Squilla 201; dopo la risposta viene chiamato 202; nessuna chiamata fantasma |
| Uscita nazionale | Chiamare un numero di test controllato | Caller ID corretto, audio bidirezionale, durata e direzione nel registro |
| Entrata | Chiamare il DID da un numero controllato | Squillano gli interni selezionati; risponde solo il primo che solleva |
| Trasferimento | Provare ## e *2 da telefono | Destinazione interna corretta, consultazione e chiusura senza canali residui |
| Fuori orario | Impostare temporaneamente una finestra chiusa | Chiamata inviata alla segreteria o chiusa secondo impostazioni |
| Segreteria | Non rispondere, lasciare un messaggio, ascoltare con *97 | Messaggio riproducibile, PIN richiesto, limite e formato corretti |
| Perdita client | Disconnettere un interno dalla rete, poi ricollegarlo | Registrazioni decadono e ritornano; la UI non mostra un falso collegamento |
| Perdita AMI | Fermare Asterisk, poi riavviarlo | Console segnala offline; riconnessione e snapshot ripristinati |
| Perdita console | Fermare solo Node, completare due chiamate, riavviare Node | Importazione dal journal CDR senza duplicazione dei segmenti già letti |
| Grafici e registro | Concludere chiamate interne ed esterne, anche fuori orario; aggiornare con una bozza aperta altrove | Record visibili, grafico sulle 24 ore con interne, contatori aggiornati; nessun duplicato tra AMI e file |
| Modifiche concorrenti | Aprire due finestre, salvare in sequenza | La seconda revisione obsoleta riceve 409 e non sovrascrive i dati |
| Configurazione | Applicare una modifica e controllare log/endpoints/dialplan | Nessun errore di parsing o modulo, stato e flusso aggiornati |
| Chiamate attive | Tentare apply mentre una chiamata è in corso | Richiesta bloccata; pianificare comunque una finestra senza nuovo traffico |
| Backup | Copiare .data a servizi fermi e ripristinare su macchina isolata | Configurazione, dati, journal e messaggi ripristinati; sessioni revocate dal setup |
| Rete | Verificare firewall e indirizzi NAT reali | AMI non accessibile dalla LAN; web limitato; audio bidirezionale anche verso provider |
| Internet e IPv6 | Controllare da reti esterne IPv4 e IPv6 le porte 443, 8070, 5038 e 5060 | Solo accessi esplicitamente autorizzati; AMI locale; SIP accessibile secondo le ACL scelte, con autenticazione obbligatoria |
| Emergenze | Concordare verifica con il provider tramite procedure autorizzate | Routing e requisiti di servizio confermati dal provider; nessuna chiamata impropria |

Per le prove esterne utilizzare un numero controllato e un limite di spesa del provider. Perdita di alimentazione, ripristino e disco pieno devono essere verificati sulla macchina finale. Documentare gli errori e ripetere la prova interessata dopo ogni correzione.

## Verifica eseguita nell’ambiente di sviluppo

Vedere `docs/VERIFICA_0.3.0.md` per risultati e limiti rilevati durante la creazione della versione. Asterisk e hardware non sono presenti nell’ambiente: tutte le prove fisiche di questa tabella rimangono da svolgere.
