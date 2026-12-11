#!/bin/sh
set -eu
# Isolated test build and runtime; never touches installed services or data.
project_dir=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$project_dir"
command -v docker >/dev/null 2>&1 || { echo 'NON ESEGUITO: Docker non è disponibile.' >&2; exit 77; }
docker info >/dev/null
docker compose version
env -u COMPOSE_FILE docker compose -f compose.yaml config --quiet
docker build --pull --target verification -t centralino-verification:0.6.5 .
docker build --pull -t centralino-web:0.6.5 .
docker build --pull -f docker/asterisk.Dockerfile -t centralino-pbx:0.6.5 .
check_id="centralino-check-$(date +%s)-$$"
check_volume="$check_id-data"
check_pbx="$check_id-pbx"
check_web="$check_id-web"
cleanup() {
  result=$?
  trap - EXIT
  if [ "$result" -ne 0 ]; then
    docker logs --tail=60 "$check_web" 2>/dev/null || true
    docker logs --tail=60 "$check_pbx" 2>/dev/null || true
  fi
  docker rm -f "$check_web" "$check_pbx" >/dev/null 2>&1 || true
  docker volume rm "$check_volume" >/dev/null 2>&1 || true
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
docker volume create "$check_volume" >/dev/null
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges \
  --mount "type=volume,source=$check_volume,target=/var/lib/centralino" \
  --mount "type=bind,source=$project_dir,target=/verification,readonly" \
  centralino-web:0.6.5 node /verification/tools/runtime-smoke.mjs seed
docker run -d --name "$check_pbx" --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 128 --memory 512m \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777 \
  --mount "type=volume,source=$check_volume,target=/var/lib/centralino" \
  centralino-pbx:0.6.5 >/dev/null
docker run -d --name "$check_web" --network "container:$check_pbx" --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 128 --memory 512m \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=64m,mode=1777 \
  --mount "type=volume,source=$check_volume,target=/var/lib/centralino" \
  centralino-web:0.6.5 >/dev/null
docker run --rm --network "container:$check_pbx" --read-only --cap-drop ALL \
  --security-opt no-new-privileges --memory 512m \
  --mount "type=volume,source=$check_volume,target=/var/lib/centralino,readonly" \
  --mount "type=bind,source=$project_dir,target=/verification,readonly" \
  centralino-web:0.6.5 node /verification/tools/runtime-smoke.mjs probe
docker exec "$check_pbx" /usr/local/bin/asterisk-health
docker exec "$check_web" node docker/web-health.mjs
printf '%s\n' 'Build, suite e runtime isolato completati. I servizi installati non sono stati toccati.' 'Audio, interni, provider e HTTPS pubblico: completare docs/COLLAUDO.md e docs/DUE_PROXY.md.'
