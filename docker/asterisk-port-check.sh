#!/bin/sh
# Succeeds when something listens on the SIP UDP port chosen in .env.
# The PBX runs on the host network, so /proc/net/udp shows the real sockets.
set -eu
port="${1:-${CENTRALINO_SIP_PORT:-5060}}"
table="${2:-/proc/net/udp}"
# Optional third argument: socket state (0A = LISTEN) for TCP tables.
state="${3:-}"
case "$port" in
    ''|*[!0-9]*) printf '%s\n' "Porta SIP non valida: $port" >&2; exit 2 ;;
esac
hex=$(printf '%04X' "$port")
if awk -v suffix=":$hex" -v state="$state" 'NR > 1 && toupper($2) ~ (suffix "$") && (state == "" || toupper($4) == state) { found = 1 } END { exit !found }' "$table"; then
    exit 0
fi
printf '%s\n' "Asterisk non ascolta sulla porta SIP UDP $port." >&2
exit 1
