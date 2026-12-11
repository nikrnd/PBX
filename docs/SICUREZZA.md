# Sicurezza per uso privato

La versione 0.3.0 include protezioni applicative, un profilo Docker HTTPS locale e un [profilo per NPM esterno](storico/NPM_0.2.1.md). Non certifica l’assenza di vulnerabilità, attacchi o interruzioni. Il firewall reale, il sistema operativo, i certificati e i dispositivi devono essere configurati e verificati sul server di destinazione.

## Esposizione prevista

| Servizio | Porta | Accesso previsto |
|---|---|---|
| GUI e API | TCP 443 | HTTPS con password e 2FA; preferibilmente solo VPN o IP autorizzati |
| Backend web | TCP 8070 | Loopback con proxy locale; con proxy esterno solo IP autorizzati, senza inoltro WAN |
| SIP interni | UDP 5060 | Reti private/VPN autorizzate; accesso da IP variabili con autenticazione SIP tramite opt-in esplicito |
| RTP | UDP 10000–10199 | Reti dei telefoni, anche variabili se attivato l'accesso SIP pubblico; reti media del provider |
| AMI | TCP 5038 | Solo 127.0.0.1; mai port forwarding |
| SSH e gestione dispositivi | Porte configurate sull’host/dispositivo | Solo VPN o indirizzi amministrativi esplicitamente autorizzati |

Con `network_mode: host` non si può fare affidamento sulle regole di pubblicazione porte Docker. Applicare le regole INPUT dell’host e il firewall del provider, per IPv4 e IPv6. Mantenere prima una sessione SSH e una console di recupero disponibili; il progetto non cambia automaticamente le regole del server remoto.

La telefonia usa SIP/RTP UDP senza cifratura in questo progetto. È possibile usare una VPN instradata dal router oppure attivare l'[accesso SIP diretto da IP variabili](SIP_DINAMICO.md) con autenticazione SIP; la sola password SIP non cifra le chiamate. Linphone usa l'indirizzo VPN del centralino nel primo caso o l'indirizzo pubblico nel secondo. Per un trunk esterno consentire gli indirizzi SIP e media documentati dal provider, che possono essere distinti.

`CENTRALINO_SIP_ALLOWED_CIDRS` limita gli indirizzi sorgente degli interni PJSIP. Il valore predefinito comprende loopback e reti RFC1918; restringerlo alle proprie reti effettive. Non comprende automaticamente Tailscale/CGNAT: aggiungere l’IP o la rete VPN esatta se utilizzata. Con la patch SIP dinamico il valore esplicito `0.0.0.0/0` consente qualsiasi sorgente IPv4 mantenendo obbligatorie le credenziali degli interni; applicare poi la configurazione dalla GUI. Il provider mantiene identificazione separata per host/IP e un contesto in ingresso privo di rotte in uscita. Le ACL applicative non sostituiscono un firewall che scarta il traffico prima che raggiunga Asterisk.

La VPN deve anche fornire le rotte di ritorno. Gli indirizzi privati presenti nell’esempio non diventano raggiungibili dal nuovo server per il solo fatto di essere inseriti nel file ambiente.

## Protezioni dell’applicazione

- Password amministratore di 14–256 caratteri; scrypt con sale casuale e parametri N=32768, r=8, p=3. La verifica avviene fuori dal thread principale, con massimo quattro verifiche concorrenti. Gli hash della versione 0.1 vengono aggiornati al primo accesso valido senza cambiare la password.
- 2FA TOTP a sei cifre, finestra di 30 secondi con tolleranza di un passo; codici già usati rifiutati. Otto codici di recupero casuali monouso conservati come hash. Configurazione solo dal terminale locale. Tenere sincronizzato l’orologio del server mediante NTP.
- Il profilo Internet rifiuta HTTP e assenza di 2FA. Il bind predefinito è loopback; il profilo per proxy esterno consente 0.0.0.0 soltanto con una lista esplicita di IPv4 privati del proxy e rifiuta le altre sorgenti TCP a livello applicativo. Un’origine HTTPS abilita per impostazione predefinita gli stessi vincoli anche senza override Compose.
- Sessioni casuali conservate sul server tramite hash, al massimo cinque contemporanee, scadenza assoluta di otto ore e inattività di 30 minuti. Il polling della GUI non rinnova l’inattività. Logout, reset password e modifica 2FA revocano le sessioni previste.
- Cookie HTTPS con prefisso `__Host-`, Secure, HttpOnly, SameSite=Strict e senza Domain. In LAN HTTP il cookie resta HttpOnly/SameSite; usare HTTPS o VPN per la riservatezza del trasporto.
- Host e Origin esatti, token CSRF per le scritture e rifiuto delle richieste cross-site. Non sono abilitate API CORS aperte.
- Cinque accessi falliti per indirizzo bloccano altri tentativi per 15 minuti; budget aggiuntivi per indirizzo e globali, conservati nel database e limitati nel numero di record. Il proxy locale sostituisce X-Forwarded-For; con uno o più proxy esterni il backend percorre X-Forwarded-For da destra a sinistra, salta soltanto gli IP esplicitamente fidati e si ferma al primo indirizzo client non fidato. I prefissi inseriti dal visitatore non vengono usati. Inserire nella lista tutti e soli i proxy della catena. Il proxy locale applica ulteriori limiti alle richieste. Gli indirizzi del client non vengono presi da header arbitrari di connessioni pubbliche dirette.
- CSP, divieto di frame, protezioni MIME, HSTS su HTTPS, risposte API senza cache, query parametrizzate, validazione degli input, limiti di payload, connessioni e timeout. Escaping dei dati nella GUI e neutralizzazione delle formule nei CSV esportati.
- Credenziali telefoniche disponibili solo con login recente di cinque minuti e risposte senza cache. Password amministratore, segreti SIP e AMI, PIN e segreto 2FA esclusi dallo stato ordinario e dal backup JSON della GUI.
- Internazionali disattivate inizialmente; numeri a sovrapprezzo esclusi dal piano previsto; ingressi e trasferimenti separati dalle uscite. Limite globale di 16 chiamate Asterisk e durata massima di un’ora per i percorsi generati. Il click to call web è limitato a sei richieste al minuto; questo limite riguarda la GUI, non le chiamate effettuate direttamente dal telefono.
- Container applicazione/PBX con UID 10001, filesystem in sola lettura, nessuna capability, no-new-privileges e volume privato. Il proxy TLS usa solo le capability necessarie a preparare le directory temporanee, aprire la 443 e avviare worker Nginx con utente non root; non monta dati del PBX o socket Docker.

2FA riduce il rischio di furto di password; non elimina phishing, compromissione del computer amministrativo o attacchi al sistema operativo. Usare una password lunga e unica e impostare limiti di spesa e avvisi direttamente presso il provider telefonico.

## Verifiche e manutenzione

Prima di rendere raggiungibile la 443, aggiornare il sistema operativo e Docker, attivare 2FA, applicare la configurazione SIP aggiornata e verificare il certificato da un dispositivo esterno. Dalla stessa rete esterna controllare che 8070 e 5038 non siano raggiungibili. La 5060 deve essere accessibile solo secondo la modalità scelta: reti autorizzate oppure sorgenti IPv4 variabili con autenticazione SIP. Ripetere le verifiche del firewall anche su IPv6. Se il servizio deve essere esclusivamente privato, restringere anche la 443 alla VPN o a una allowlist.

Programmare backup cifrati e prove di ripristino. Il volume contiene password SIP/AMI e segreto TOTP necessariamente disponibili al servizio, oltre a rubrica, registro e messaggi: i permessi Unix non sostituiscono la cifratura del disco o dei backup.

La conservazione impostata nella GUI riguarda chiamate e audit nel database. Configurare separatamente la rotazione e la conservazione dei file CDR grezzi in `asterisk/log/cdr-custom`, degli altri log, delle registrazioni vocali e dei backup. I log standard dei container sono già limitati dal Compose, mentre il volume persistente richiede monitoraggio dello spazio libero.

Controllare gli aggiornamenti di Node, Asterisk, Nginx e delle immagini base e ricostruire con `--pull`. I tag sono fissati per rendere gli aggiornamenti espliciti; un pin non mantiene automaticamente il software aggiornato. Eseguire una scansione delle immagini effettivamente costruite sul server, per esempio con Docker Scout o Trivy aggiornati, e correggere le vulnerabilità rilevanti prima della pubblicazione. La scansione npm non analizza sistema operativo, Asterisk o Nginx.

La prova automatica non è un penetration test del server pubblico. Restano necessari collaudo audio, regole firewall, VPN, certificati, rinnovo, recupero dell’accesso, backup, spazio disco e disponibilità della macchina. Gli attacchi volumetrici richiedono anche protezioni del fornitore di rete.

## Riferimenti primari consultati

- [OWASP — Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP — CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [Asterisk — Network Security](https://docs.asterisk.org/Deployment/Important-Security-Considerations/Network-Security/)
- [Asterisk — PJSIP configuration](https://docs.asterisk.org/Latest_API/API_Documentation/Module_Configuration/res_pjsip/)
- [Docker — Host network driver](https://docs.docker.com/engine/network/drivers/host/)
- [Nginx — Security advisories](https://nginx.org/en/security_advisories.html)
- [RFC 6238 — TOTP](https://www.rfc-editor.org/rfc/rfc6238)
