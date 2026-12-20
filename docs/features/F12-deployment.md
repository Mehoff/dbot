# F12: Production deployment (single VPS, docker compose)

**Status:** Implemented (live check pending) · **Apps:** root · **Depends on:** all iteration 1 features

## Goal

`docker compose -f docker-compose.prod.yml up -d` on one VPS runs the whole system with HTTPS,
persistent data, automatic DB migrations, and a way to update yt-dlp without rebuilding.

## Locked decisions

- Single VPS, everything in compose: `postgres`, `redis`, `migrate` (one-shot), `bot`, `board`, `caddy`.
- Caddy terminates TLS (automatic Let's Encrypt) for `BOARD_DOMAIN` and reverse-proxies to `board:3000`.
- Postgres and Redis are not exposed on the host network. Only Caddy publishes 80/443.

- Server: AWS EC2 `t4g.small` (ARM64, Ubuntu 24.04) with an Elastic IP, described in Terraform (`infra/`, local state).
- A push to `main` runs the checks, builds the images on an ARM runner, pushes them to ECR and deploys through SSM.
  GitHub gets into AWS with OIDC (no stored keys), and the server has no SSH.

## Design

The runbook is [`docs/deploy.md`](../deploy.md).
- **`apps/bot/Dockerfile`**: `oven/bun` slim + ffmpeg, deno and a checksum-verified yt-dlp. `docker/start.sh` runs `yt-dlp -U`
  on every start. The healthcheck reads the Redis heartbeat (F06), so "healthy" means logged in to Discord.
- **`apps/board/Dockerfile`**: installs with Bun, builds and runs on Node (`output: "standalone"`). Healthcheck: `GET /api/health` (Redis + Postgres).
- **Migrations**: the one-shot `migrate` service runs `packages/db/src/migrate.ts` from the bot image (Drizzle's migrator, same
  journal as drizzle-kit, which stays a dev dependency).
- **`docker-compose.prod.yml`**: each service gets only the variables it needs from `.env.prod`. Only Caddy publishes ports.
  `./secrets` is mounted writable for the cookies (F13).
- **YouTube egress**: AWS addresses are bot-checked, so the bot reaches YouTube through the `warp` service (`docker/warp/`,
  Cloudflare WARP in proxy mode) via `YOUTUBE_PROXY_URL`. HTTP, not SOCKS: ffmpeg and Bun's `fetch` don't speak SOCKS.
  YouTube can block the WARP address too: the bot then reconnects WARP to get another one ([F17](F17-automatic-warp-reset.md)).
- **Caddy** doesn't compress: Next does, and SSE must stay unbuffered.
- **Backups**: the `backup` service dumps Postgres daily into `./backups` and keeps 7 days (on the same disk).
- **Deploy**: `scripts/ssm-deploy.sh` (in GitHub Actions) sends the compose files to the server and runs `scripts/deploy.sh`: pull,
  `up --wait`, re-register slash commands, prune old images. A failed healthcheck fails the workflow.

## Implementation steps

1. [x] Dockerfiles + `.dockerignore`.
2. [x] Prod compose + Caddyfile + `.env.prod.example`.
3. [x] Health endpoints/checks, migration service.
4. [x] Terraform, CI/CD workflow, deploy + backup scripts, runbook.
5. [ ] First live deploy with the operator.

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

- Off-server backups (S3), once the history is worth it.
