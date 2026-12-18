#!/bin/bash
# Same check as web-health.mjs without starting a second Node.js process every few seconds.
# Connects locally even when the advertised origin is an HTTPS reverse proxy and
# preserves the configured Host, so the application's Host validation stays on.
set -u
shopt -s nocasematch
origin="${CENTRALINO_ORIGIN:-http://127.0.0.1:8080}"
host="${origin#*://}"; host="${host%%/*}"; host="${host,,}"
case "$origin" in
    https://*) host="${host%:443}" ;;
    http://*) host="${host%:80}" ;;
    *) exit 1 ;;
esac
exec 3<>"/dev/tcp/127.0.0.1/${PORT:-8080}" || exit 1
printf 'GET /api/mode HTTP/1.0\r\nHost: %s\r\nConnection: close\r\n\r\n' "$host" >&3 || exit 1
IFS= read -r -t 3 status <&3 || exit 1
[[ "$status" =~ ^HTTP/1\.[01]\ 200(\ |$) ]] || exit 1
while IFS= read -r -t 3 line <&3 && [ "$line" != $'\r' ]; do :; done
# The body has no final newline: read returns non-zero at the end of the stream but fills the variable.
IFS= read -r -t 3 -n 4096 body <&3
shopt -u nocasematch
[[ "$body" =~ ^\{.*\"mode\"[[:space:]]*:[[:space:]]*\"local\" ]]
