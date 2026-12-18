# Hovorylka (workspace root)

Hovorylka is a self-hosted Discord music bot plus a web dashboard for controlling it.
It started as a personal bot for one friends' server, but every part of it must work
across **multiple guilds at once**: state, Redis keys, DB rows and UI are all keyed by `guildId`.

## Layout

A Bun workspace monorepo (one git repo, one `bun.lock` at the root). Internal packages are
consumed as **TypeScript source** (`"exports"` points at `src/*.ts`, with no build step). The board
lists them in `transpilePackages`.

```
hovorylka/
├─ apps/
│  ├─ bot/          # hovorylka-bot: Bun + discord.js + @discordjs/voice + youtubei.js
│  └─ board/        # hovorylka-board: Next.js (App Router) dashboard + Better Auth
├─ packages/
│  ├─ shared/       # @hovorylka/shared: bridge contract (zod schemas + TS types), Redis key builders
│  └─ db/           # @hovorylka/db: Drizzle schema + migrations (Postgres)
├─ docs/features/   # end-to-end feature specs (read these before implementing anything)
├─ docker-compose.yml        # dev: postgres + redis
├─ docker-compose.prod.yml   # prod: postgres + redis + bot + board + caddy (F12)
├─ infra/                    # Terraform: the AWS server, ECR, GitHub deploy role, budget (F12)
├─ scripts/                  # production: deploy, compose wrapper, backups (docs/deploy.md)
├─ tsconfig.base.json        # strict base every package extends
├─ biome.json                # lint + format for the whole repo
├─ code-style.md             # code rules every change follows
└─ CLAUDE.md
```

## Root commands

```bash
bun install                 # whole workspace
bun run dev:infra           # docker compose up -d (postgres :5432, redis :6379, localhost only)
bun run dev:bot             # apps/bot with --watch
bun run dev:board           # apps/board, next dev on :3000
bun run typecheck           # every package
bun run lint / lint:fix     # biome check (also formats markdown/json)
bun test                    # all bun tests
bun run db:generate / db:migrate / db:studio   # drizzle-kit in packages/db (needs packages/db/.env)
```

Toolchain versions as of F01: Bun 1.4.3, TypeScript 7 (native compiler), Next 16.4, React 19.3,
MUI 9, zod 4, Drizzle ORM 0.45, Biome 2.6.

## Architecture

```
 Discord users ──slash cmds/buttons──▶ ┌────────────┐ ──voice (UDP/opus)──▶ Discord voice
                                       │  apps/bot  │ ◀── youtubei.js / yt-dlp + ffmpeg ── YouTube Music
                                       └─────┬──────┘
                     snapshots + events      │      commands (stream) + replies
                                       ┌─────▼──────┐
                                       │   Redis    │  (bus + player state persistence + caches)
                                       └─────▲──────┘
                                             │  SSE to browser, commands from server actions/routes
 Browser ◀──── SSE / HTTP ────────────▶ ┌─────┴──────┐ ──▶ Postgres (Better Auth tables, play history)
                                       │ apps/board │
                                       └────────────┘
```

- **The bot owns all playback state.** The board never touches voice or YouTube. It reads
  snapshots from Redis and sends commands over the Redis bus ([F06](docs/features/F06-bot-board-bridge.md)).
- **One control path.** Slash commands, panel buttons and dashboard commands all call the
  same `PlayerController` methods in the bot. Never duplicate player logic per entry point.
- **Contract first.** Anything that crosses the bot ↔ board boundary is defined once in
  `packages/shared` as a zod schema, and both sides validate against it.

## Locked decisions

| Area         | Decision                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Runtime / PM | Bun (1.4.x) for the workspace, package management and the bot. The board runs on Next's normal Node runtime, with Bun as package manager/script runner |
| Bot          | discord.js v14, OOP (classes, constructor injection, manual composition root, no DI framework)                                                         |
| Audio        | `@discordjs/voice` in-process + `youtubei.js` (search/metadata/streams) + `yt-dlp` fallback stream resolver + `ffmpeg`                                 |
| Music source | YouTube Music first, behind a `MusicSource` / `StreamResolver` abstraction so more sources can be added later                                          |
| Bridge       | Redis: snapshot keys + pub/sub events (bot → board), Redis Stream commands + pub/sub replies (board → bot)                                             |
| Persistence  | Player state (queue, current track, position, volume, channel) persisted in Redis and restored on bot restart. Play history in Postgres                |
| Dashboard    | Next.js App Router, RSC, MUI (latest), TanStack Query, zod. Live updates over SSE                                                                      |
| Auth         | Better Auth + Discord OAuth (`identify`, `guilds`), Drizzle adapter, Postgres                                                                          |
| Permissions  | Deliberately simple: **any member of a guild can control the bot in that guild** (Discord and dashboard)                                               |
| Deploy       | Single VPS (AWS EC2, ARM), everything in docker compose, Caddy for TLS. Push to `main` → GitHub Actions → ECR → SSM ([runbook](docs/deploy.md))        |

## Conventions

- **Follow [`code-style.md`](code-style.md) for every code change** (scope, comments, types, errors,
  structure, naming, logging, tests). Read it before writing code.
- TypeScript strict everywhere (`noUncheckedIndexedAccess` is on).
- Validate env with zod at startup in each app (`Config` class in bot, `env.ts` in board) and fail fast.
- Redis keys are always built with helpers from `@hovorylka/shared` (`keys.player(guildId)`),
  never with string literals scattered around the code.
- No secrets in git. Each app has a `.env.example`, and the root has one for compose.
- Tests: `bun test` everywhere, including pure logic in the board. Playwright for board e2e later.
- Lint/format: Biome at the root (2-space indent, double quotes, 100 cols). Run `bun run lint:fix` before finishing.
- Workspace dependencies use `"workspace:*"`. Add deps from inside the package dir (`cd apps/bot && bun add x`).

## Live verification (operator in the loop)

Unit tests fake voice, YouTube, Redis and Discord. Things only the real stack can prove (voice
connects, audio is audible, YouTube search/streams work, slash commands and the dashboard behave)
are verified **live with the operator**, the repo owner. This has worked well before (voice
connectivity, YouTube search, ffmpeg decoding), so use it whenever a change touches real I/O or a
spec's acceptance criteria need it.
- Ask for a short, numbered script: what to start (`bun run dev:infra`, `bun run dev:bot`,
  `bun run register` after command changes), what to do in Discord or the dashboard, and what to
  watch for (heard audio, the reply text, what the UI shows).
- Ask for exactly what you need back: the relevant bot log lines (raise `LOG_LEVEL=debug` for detail),
  the bot's reply, a screenshot, or a yes/no ("did it play within ~3s?"). Keep each round small,
  and check one acceptance criterion or one hypothesis at a time.
- The operator can run commands in the session with `! <command>` so the output lands here directly.
- Read the reports as evidence: on a failure, diagnose from the logs and propose the next step
  instead of guessing. Never claim something works live until the operator has confirmed it.
- Never ask for secrets (tokens, cookies, `.env` contents). Logs are safe to share because they never contain them.

## Feature specs

All planned work is in [`docs/features/`](docs/features/README.md). Each file is a
self-contained spec (goal, locked decisions, design, steps, acceptance criteria).
Implement features in the order listed in the index, and update a spec's **Status** when
you finish it. If implementation forces a change to a locked decision, update the spec
and this file in the same change.
