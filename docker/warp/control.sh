#!/bin/sh
# One HTTP request on stdin/stdout, run by socat (start.sh). POST /reconnect: a new exit address for the bot (F17).
# Reachable only from the compose network.
trace() { curl -sS -m 3 -x http://127.0.0.1:40000 https://www.cloudflare.com/cdn-cgi/trace 2> /dev/null; }
address() { trace | sed -n 's/^ip=//p'; }
respond() {
  printf 'HTTP/1.1 %s\r\nContent-Type: application/json\r\nContent-Length: %s\r\nConnection: close\r\n\r\n%s' "$1" "${#2}" "$2"
}

read -r method path _
while read -r header && [ -n "$(printf %s "$header" | tr -d '\r')" ]; do :; done
if [ "$method $path" != "POST /reconnect" ]; then
  respond "404 Not Found" '{}'
  exit
fi

exec 9> /run/warp-control.lock
if ! flock -n 9; then
  respond "409 Conflict" '{}'
  exit
fi
before=$(address)
warp-cli --accept-tos disconnect > /dev/null 2>&1
warp-cli --accept-tos connect > /dev/null 2>&1
tries=0
until trace | grep -q '^warp=on'; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    respond "502 Bad Gateway" '{}'
    exit
  fi
  sleep 0.5
done
respond "200 OK" "{\"before\":\"$before\",\"after\":\"$(address)\"}"
