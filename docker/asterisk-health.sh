#!/bin/sh
set -eu
data_dir="${CENTRALINO_DATA_DIR:-/var/lib/centralino}"
# The voice port from .env must really be open, not just configured.
check="${ASTERISK_PORT_CHECK:-/usr/local/bin/asterisk-port-check}"
# UDP in the default mode; in "TLS only" mode the SIP socket is the TCP/TLS one.
"$check" || "$check" "${CENTRALINO_TLS_PORT:-5061}" /proc/net/tcp 0A 2>/dev/null || { "$check"; exit 1; }
# -rx checks the dedicated instance through its Unix control socket.
# The Compose timeout also covers an instance that has not finished booting.
exec /usr/sbin/asterisk -C "$data_dir/asterisk/asterisk.conf" -rx 'core waitfullybooted'
