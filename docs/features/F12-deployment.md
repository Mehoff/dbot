# F12: Production deployment (single VPS, docker compose)

**Status:** Planned · **Apps:** root · **Depends on:** all iteration 1 features

## Goal

`docker compose -f docker-compose.prod.yml up -d` on one VPS runs the whole system with HTTPS,
persistent data, automatic DB migrations, and a way to update yt-dlp without rebuilding.

## Locked decisions

- Single VPS, everything in compose: `postgres`, `redis`, `migrate` (one-shot), `bot`, `board`, `caddy`.
- Caddy terminates TLS (automatic Let's Encrypt) for `BOARD_DOMAIN` and reverse-proxies to `board:3000`.
- Postgres and Redis are not exposed on the host network. Only Caddy publishes 80/443.

## Design

### Images

- `apps/bot/Dockerfile`: multi-stage on `oven/bun:1.4` (or `node:22-slim` if the F03 gate chose Node). Install `ffmpeg`, `ca-certificates`,
  and the **yt-dlp standalone binary** (download the pinned release in the build). An entrypoint runs
  `yt-dlp -U || true` before starting (update on every restart). Copy the workspace with `bun install --frozen-lockfile --production --filter hovorylka-bot`.
  Run as a non-root user. Healthcheck: the bot writes `/tmp/healthy` (or checks the Redis heartbeat) every 10s.
- `apps/board/Dockerfile`: build with Bun (`bun install --frozen-lockfile`, `bun run build` with `output: "standalone"` in `next.config`),
  run the standalone server on `node:22-alpine` as non-root. Healthcheck: `GET /api/health` (checks Redis + DB).
- `packages/db` migration image/command: `bun run db:migrate` in a one-shot `migrate` service. `bot` and `board` use
  `depends_on: migrate: condition: service_completed_successfully`.

### docker-compose.prod.yml

- Volumes: `pgdata`, `redisdata` (AOF), `caddy_data`, `caddy_config`, and an optional `./secrets/youtube-cookies.txt` **writable** mount for the bot (yt-dlp writes refreshed cookies back, see F13).
- `env_file: .env.prod` (not in git; `.env.prod.example` documents every variable for all services).
- `restart: unless-stopped` everywhere. Log rotation via the json-file driver `max-size: 10m, max-file: 3`.
- Caddyfile: `{$BOARD_DOMAIN} { encode zstd gzip { match { not header Content-Type text/event-stream* } } reverse_proxy board:3000 { flush_interval -1 } }`
  (no buffering/compression on SSE).

### Ops

- Deploy script (`scripts/deploy.sh`): `git pull && docker compose -f docker-compose.prod.yml build && ... up -d`. Slash commands
  are re-registered via `docker compose run --rm bot bun run register` when commands change.
- Backups: nightly `pg_dump` with a cron container or host cron into a mounted dir, keeping 7 days. Redis AOF is enough for player state.
- Discord OAuth redirect for prod: `https://<BOARD_DOMAIN>/api/auth/callback/discord`. `BETTER_AUTH_URL=https://<BOARD_DOMAIN>`.

## Implementation steps

1. Dockerfiles + `.dockerignore` (exclude `.env*`, `node_modules`, `.next`).
2. Prod compose + Caddyfile + `.env.prod.example`.
3. Health endpoints/checks, migration service.
4. Deploy + backup scripts, and a short `docs/deploy.md` runbook.

## Acceptance criteria

- On a clean VPS with Docker: fill `.env.prod`, run compose, and the dashboard is reachable over HTTPS, login works, and the bot plays music.
- `docker compose restart bot` → music resumes (F05). `docker compose restart board` → open dashboards reconnect their SSE automatically.
- Only ports 80/443 are open (`ss -tlnp` on the host).
- yt-dlp updates on bot restart without an image rebuild.

## Risks & gotchas

- VPS IPs are more likely to hit YouTube's "confirm you're not a bot". Have the PO token path (F03) ready before deploying.
  The F13 cookies only ever help age-restricted videos (never `bot_check`): revisit that here if the VPS gets bot-checked a lot.
- ARM VPS: make sure the yt-dlp binary, ffmpeg and any native opus module match the architecture (`yt-dlp_linux_aarch64`).

## Open questions

- VPS provider / architecture (x86_64 vs ARM) and domain name: needed before implementing.
