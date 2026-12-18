#!/bin/sh
# Waits between two passes without keeping a Node.js process in memory.
set -eu
interval=$(printf '%s' "${CENTRALINO_CERT_INTERVAL:-900}" | tr -d ' ')
case "$interval" in ''|*[!0-9]*) interval=900 ;; esac
[ "$interval" -ne 0 ] || interval=900
[ "$interval" -ge 60 ] || interval=60
while :; do
    # Non-zero only for an invalid configuration: a missing certificate is reported and retried.
    node server/cert-source.mjs once
    sleep "$interval"
done
