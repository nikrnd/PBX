#!/bin/sh
set -eu

static_data_dir="${1:-/var/lib/asterisk}"
documentation="$static_data_dir/documentation/core-en_US.xml"
if [ ! -r "$documentation" ] || [ ! -s "$documentation" ]; then
    printf '%s\n' "Documentazione XML Asterisk mancante o non leggibile: $documentation" \
      'Ricostruisci il servizio pbx con il Dockerfile aggiornato; il volume dei dati non va reinizializzato.' >&2
    exit 2
fi
if ! grep -q 'declined_message_types' "$documentation"; then
    printf '%s\n' 'Documentazione XML incompleta: manca la definizione Stasis declined_message_types.' >&2
    exit 2
fi
if [ ! -r "$static_data_dir/sounds/en/vm-password.wav" ]; then
    printf '%s\n' "Suoni Asterisk mancanti: $static_data_dir/sounds/en/vm-password.wav" >&2
    exit 2
fi
