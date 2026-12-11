# Centralino 0.6.5

## Rubrica
- **Importa interni:** dalla rubrica, il pulsante "Importa interni" crea un contatto per ogni interno, con il suo nome e il suo numero. Tutti gli interni sono selezionati per default; quelli già presenti in rubrica sono disattivati e segnalati. Il server controlla i duplicati, quindi ripetere l'importazione non crea contatti doppi.
- **Aggiungi a contatti:** nella creazione di un nuovo interno, il flag aggiunge anche l'interno alla rubrica. Non crea duplicati.
- **Nessun duplicato:** due contatti non possono avere lo stesso numero. Il confronto ignora gli spazi e il prefisso (`+39`, `0039` o nessun prefisso). Modificare un contatto esistente resta possibile.
- **Esportazione:** dal menu accanto alla ricerca, si scelgono tre formati: vCard (.vcf), CSV per Excel (separatore punto e virgola, UTF-8 con BOM) e CSV per Google Contatti. La formattazione non può trasformare i testi in formule.

## Permessi
Importazione ed esportazione sono riservate agli amministratori, come la rubrica.

## Aggiornamento
Ricostruisci `centralino-web:0.6.5` e riavvia il servizio web. Il PBX non va ricostruito. I contatti esistenti non vengono modificati.
