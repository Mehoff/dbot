#!/bin/sh
# Runs on the server, as root, through SSM: scripts/deploy.sh <registry> <image tag>
# The output ends up in the public GitHub Actions log: never print env or container logs here.
set -eu
cd "$(dirname "$0")/.."
# SSM starts commands without HOME, and docker finds the ECR credential helper through it.
export HOME=/root

if [ ! -f .env.prod ]; then
  echo "Missing $(pwd)/.env.prod (see .env.prod.example)" >&2
  exit 1
fi
printf 'REGISTRY=%s\nIMAGE_TAG=%s\n' "$1" "$2" > .env.deploy
# uid 1000 is the bot's user in the container.
mkdir -p backups secrets
chown 1000:1000 secrets
chmod 700 backups secrets

scripts/dc.sh pull --quiet
scripts/dc.sh up -d --wait --wait-timeout 300 --remove-orphans --quiet-pull
# The Caddyfile is a bind mount: compose doesn't notice when it changes.
scripts/dc.sh exec -T caddy caddy reload --config /etc/caddy/Caddyfile
# Overwrites the whole command list, so it's safe to repeat.
scripts/dc.sh run --rm --no-deps -T bot bun src/register-commands.ts > /dev/null
docker image prune -af > /dev/null
echo "Deployed $2"
