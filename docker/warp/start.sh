#!/bin/sh
set -eu
warp() { warp-cli --accept-tos "$@"; }

mkdir -p /run/dbus
rm -f /run/dbus/pid
dbus-daemon --system --fork
# Its debug log is huge; failures show up in the healthcheck and in `warp-cli status`.
warp-svc > /dev/null 2>&1 &
service=$!
trap 'kill "$service"' TERM

tries=0
until warp status > /dev/null 2>&1; do
  tries=$((tries + 1))
  [ "$tries" -lt 30 ] || { echo "warp-svc didn't start" >&2; exit 1; }
  sleep 1
done
# Kept in the volume: a new registration on every start would soon hit Cloudflare's limits.
warp registration show > /dev/null 2>&1 || warp registration new
warp mode proxy
warp proxy port 40000
warp connect

# WARP only listens on localhost.
socat TCP-LISTEN:1080,fork,reuseaddr TCP:127.0.0.1:40000 &
wait "$service"
