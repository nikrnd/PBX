#!/bin/sh
# Runs during the image build as the same unprivileged user as the PBX.
# Uses an isolated Unix control socket and creates no SIP/AMI listener.
set -eu
umask 077

asterisk_bin=/usr/sbin/asterisk
work=$(mktemp -d /tmp/centralino-asterisk-smoke.XXXXXX)
pid=
cleanup() {
    if [ -n "$pid" ]; then
        kill -TERM "$pid" 2>/dev/null || true
        attempts=0
        while kill -0 "$pid" 2>/dev/null && [ "$attempts" -lt 10 ]; do
            sleep 0.1
            attempts=$((attempts + 1))
        done
        kill -KILL "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' INT TERM

mkdir -p "$work/etc" "$work/lib" "$work/run" "$work/log" "$work/spool" "$work/cache" "$work/keys" "$work/agi"
cat > "$work/asterisk.conf" <<EOF
[directories]
astetcdir => $work/etc
astmoddir => /usr/lib/asterisk/modules
astvarlibdir => $work/lib
astdatadir => /var/lib/asterisk
astdbdir => $work/lib
astkeydir => $work/keys
astcachedir => $work/cache
astagidir => $work/agi
astspooldir => $work/spool
astrundir => $work/run
astlogdir => $work/log
[options]
verbose=0
debug=0
EOF
cat > "$work/etc/modules.conf" <<'EOF'
[modules]
autoload=yes
noload=chan_sip.so
noload=chan_iax2.so
noload=res_ari.so
noload=res_http_websocket.so
EOF
printf '[general]\nenabled=no\n' > "$work/etc/manager.conf"
printf '[general]\nenabled=no\n' > "$work/etc/http.conf"
printf '[global]\ntype=global\nuser_agent=Centralino-build-test\n' > "$work/etc/pjsip.conf"
printf '[general]\nstatic=yes\n[build-test]\nexten => 201,1,Hangup()\n' > "$work/etc/extensions.conf"
printf '[general]\nformat=wav\n[default]\n' > "$work/etc/voicemail.conf"
printf '[general]\n[logfiles]\nconsole=warning,error\n' > "$work/etc/logger.conf"
printf '[general]\nenable=yes\n' > "$work/etc/cdr.conf"
printf '[general]\nenabled=yes\n[mappings]\nsequence => Sequence\nstart,u => StartEpoch\n' > "$work/etc/cdr_manager.conf"
cat > "$work/etc/cdr_custom.conf" <<'EOF'
[mappings]
Master.csv => ${CSV_QUOTE(${CDR(uniqueid)})}
EOF

"$asterisk_bin" -f -C "$work/asterisk.conf" > "$work/startup.log" 2>&1 &
pid=$!
ready=no
attempt=0
while [ "$attempt" -lt 30 ]; do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    if timeout 1 "$asterisk_bin" -C "$work/asterisk.conf" -rx 'core waitfullybooted' > /dev/null 2>&1; then
        ready=yes
        break
    fi
    attempt=$((attempt + 1))
    sleep 1
done

if [ "$ready" != yes ]; then
    cat "$work/startup.log" >&2
    printf '%s\n' 'Smoke test fallito: Asterisk non ha completato l’avvio.' >&2
    exit 1
fi

for module in res_pjsip.so pbx_config.so app_voicemail.so cdr_custom.so cdr_manager.so; do
    module_output=$(timeout 3 "$asterisk_bin" -C "$work/asterisk.conf" -rx "module show like $module")
    if ! printf '%s\n' "$module_output" | grep -F "$module" | grep -v 'Not Running' | grep -q 'Running'; then
        cat "$work/startup.log" >&2
        printf '%s\n' "$module_output" "Smoke test fallito: modulo $module non operativo." >&2
        exit 1
    fi
done
printf '%s\n' 'Smoke test superato: avvio Asterisk, Stasis, PJSIP, dialplan, segreteria e moduli CDR.'
