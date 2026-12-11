# Centralino 0.6.2

## Correzioni
- **Applicazione della configurazione:** il reload della ACL dei blocchi (`res_pjsip_acl.so`) è tollerante. Un modulo non disponibile con quel nome non blocca più "Applica modifiche" né il ripristino. La lista dei moduli è quella della 0.6.0.
- **Certificato automatico:** se certsync è attivo ma non ha ancora scritto `import/status.json`, la scheda Sicurezza lo spiega e mostra l'errore riportato da certsync, invece di lasciare il selettore spento senza motivo.

## Aggiornamento
Ricostruisci `centralino-web:0.6.2` e riavvia il servizio web. Il PBX non va ricostruito.
