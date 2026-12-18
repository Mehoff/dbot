#!/bin/sh
# docker compose for production: scripts/dc.sh logs -f bot
set -eu
cd "$(dirname "$0")/.."
exec docker compose -f docker-compose.prod.yml --env-file .env.prod --env-file .env.deploy "$@"
