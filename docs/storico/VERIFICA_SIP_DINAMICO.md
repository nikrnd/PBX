# Verifica patch SIP dinamico 0.2.3-p1

Data: 3 novembre 2026. Base: Centralino 0.2.3. Runtime di prova: Node 24.22.1.

## Risultato

- Prima della correzione: 3 dei 4 nuovi test falliscono perché la validazione
  rifiuta `0.0.0.0/0`, anche durante il riavvio del servizio web.
- Dopo la correzione: 16/16 test mirati superati.
- Suite completa `npm test`: **100/100 test superati**, 0 falliti, 0 saltati.
- `npm run check`: sintassi JavaScript e shell verificata.

I test coprono il consenso esplicito a qualsiasi sorgente IPv4, i valori
malformati, i limiti predefiniti invariati, l'autenticazione user/password su
ogni interno abilitato, l'esclusione degli interni disabilitati, le opzioni
NAT e la separazione del provider. La prova API effettua applicazione,
riavvio, passaggio alla sorgente dinamica e ripristino delle reti ristrette,
verificando file generati, fingerprint, revisioni, credenziali e AMI locale.

## Limiti delle prove

I reload Asterisk della prova API usano AMI simulato. In questo ambiente
non sono disponibili Docker Engine e il binario Asterisk: la patch non è
stata provata con registrazioni SIP o audio reali. Firewall, NAT del client,
rete mobile e MP202 vanno verificati sull'impianto.

## Prova sul server

1. Applica la patch e la configurazione descritta in `SIP_DINAMICO.md`.
2. Su Linphone, da rete mobile, registra un interno SIP con la sua password.
3. Con un account di prova e password errata, controlla che la registrazione
   venga rifiutata; ripristina poi la password corretta.
4. Registra l'MP202 con un interno diverso e completa una chiamata nei due
   sensi, controllando audio bidirezionale e registro chiamate.
5. Cambia rete del cellulare, attendi la nuova registrazione e ripeti la
   chiamata senza aggiornare gli IP autorizzati nel centralino.

Il riepilogo della suite eseguita è in `test-results-sip-dinamico.txt`.
