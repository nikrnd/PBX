#!/bin/sh
set -eu
umask 077

data_dir="${CENTRALINO_DATA_DIR:-/var/lib/centralino}"
config_path="$data_dir/asterisk/asterisk.conf"
if [ ! -r "$config_path" ] || [ ! -r "$data_dir/asterisk/current/pjsip.conf" ]; then
    printf '%s\n' 'Configurazione mancante. Esegui prima: docker compose --profile tools run --rm setup' >&2
    exit 2
fi

/usr/local/bin/asterisk-check-data
exec /usr/sbin/asterisk -f -C "$config_path"
