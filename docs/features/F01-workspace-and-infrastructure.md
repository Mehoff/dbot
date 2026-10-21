# F01: Workspace restructure & local infrastructure

**Status:** Done (2026-10-21). Root folder rename `dbot` → `hovorylka` is left to the user · **Apps:** root, bot, board · **Depends on:** none

> **Implementation notes**
> - Next 16.4 scaffold (`--empty`) ships with `cacheComponents` + `partialPrefetching` on. They were kept.
>   Next also writes `apps/board/AGENTS.md`, which is imported from `apps/board/CLAUDE.md`.
> - TypeScript resolved to 7.x (native compiler). Typecheck and `next build` both pass with it.
> - Root `dev:*` scripts use `bun run --cwd <app> dev`, not `--filter`, because `--filter` buffers the output of long-running processes.
> - Biome also formats Markdown/JSON, so docs get reformatted by `lint:fix`.
> - Bot env renamed in `.env`, `.env.example` and code: `CLIENT_ID` → `DISCORD_CLIENT_ID`, `GUILD_ID` → `DEV_GUILD_ID`.

## Goal

Turn `dbot/` (two sibling projects, one of them a git repo) into a Bun workspace monorepo
named **hovorylka** with `apps/bot`, `apps/board`, `packages/shared` and `packages/db`, and give
it a one-command local infrastructure (`docker compose up -d`) running Postgres + Redis.

## Locked decisions

- Workspace name `hovorylka`. Packages:
  - `apps/bot` → `"name": "hovorylka-bot"`
  - `apps/board` → `"name": "hovorylka-board"`
  - `packages/shared` → `"name": "@hovorylka/shared"`
  - `packages/db` → `"name": "@hovorylka/db"`
- Bun workspaces (`"workspaces": ["apps/*", "packages/*"]` in the root `package.json`), with one `bun.lock` at the root.
- Postgres (latest stable major, e.g. `postgres:17-alpine`) and Redis (`redis:8-alpine`, AOF on) in docker compose.
- One git repo at the root. Keep `dbot-bot`'s history.

## Scope

**In:** folder moves, git history preservation, root `package.json`/`tsconfig.base.json`,
Biome config, dev compose file, `.env.example` files, empty-but-buildable `packages/shared` and
`packages/db` (Drizzle config, no tables yet), Next.js app scaffold in `apps/board`, root scripts.

**Out:** any bot or board feature code, production compose (F12).

## Design

### Target tree

```
hovorylka/
├─ package.json            # private, workspaces, root scripts
├─ bun.lock
├─ tsconfig.base.json      # strict, noUncheckedIndexedAccess, verbatimModuleSyntax, moduleResolution bundler
├─ biome.json
├─ docker-compose.yml      # dev infra only
├─ .env.example            # compose vars (POSTGRES_PASSWORD, ...)
├─ apps/bot/               # moved from dbot-bot/ (src/, CLAUDE.md, .env.example, package.json)
├─ apps/board/             # create-next-app output + CLAUDE.md
├─ packages/shared/        # src/index.ts exports; "exports" field points to TS source
├─ packages/db/            # drizzle.config.ts, src/schema/*.ts, migrations/
└─ docs/features/
```

Internal packages are consumed **as TypeScript source** (`"exports": { ".": "./src/index.ts" }`),
with no build step. Bun handles that natively, and Next needs `transpilePackages: ["@hovorylka/shared", "@hovorylka/db"]`.
`packages/shared` must stay runtime-agnostic: no Bun-only or Node-only APIs, zod only.
`packages/db` exports **schema only** plus a `createDb` factory per driver if useful. Each app
creates its own connection (bot: `drizzle-orm/bun-sql`, board: `drizzle-orm/node-postgres` or `postgres-js`).

### Root scripts

```jsonc
{
  "dev:infra": "docker compose up -d",
  "dev:bot": "bun --filter hovorylka-bot dev",
  "dev:board": "bun --filter hovorylka-board dev",
  "db:generate": "bun --filter @hovorylka/db generate",
  "db:migrate": "bun --filter @hovorylka/db migrate",
  "lint": "biome check .",
  "typecheck": "bun --filter '*' typecheck",
  "test": "bun test"
}
```

### docker-compose.yml (dev)

- `postgres`: volume `pgdata`, port `5432` bound to `127.0.0.1` only, healthcheck `pg_isready`.
- `redis`: `redis-server --appendonly yes`, volume `redisdata`, port `6379` on `127.0.0.1`, healthcheck `redis-cli ping`.
- No app containers in dev. Apps run on the host with hot reload.

## Implementation steps

1. Rename the root folder `dbot` → `hovorylka`. **Ask the user before doing this**: their IDE/terminal
   may have it open, and on Windows the rename fails while it's in use.
2. Preserve history: move `dbot-bot/.git` to the root, then `git mv` the bot files into `apps/bot/`
   (so git records renames). Delete the root-level leftover `index.ts` from `bun init`.
   Commit "chore: convert to hovorylka monorepo".
3. Move `dbot-board/CLAUDE.md` to `apps/board/CLAUDE.md`. Scaffold Next.js into `apps/board`
   (`bunx create-next-app@latest` with TS, App Router, `src/` dir, no Tailwind, ESLint off since Biome is used),
   then add MUI + `@mui/material-nextjs` + emotion, TanStack Query, zod.
4. Create the root `package.json`, `tsconfig.base.json` (each app's tsconfig `extends` it; board keeps
   the Next-specific bits), and `biome.json`.
5. Create `packages/shared` (zod dependency, `src/index.ts`, `src/keys.ts` placeholder) and
   `packages/db` (drizzle-orm, drizzle-kit, `drizzle.config.ts` reading `DATABASE_URL`, empty `src/schema/index.ts`).
6. Create `docker-compose.yml` and the `.env.example` files (root, bot, board). Rename bot env
   `CLIENT_ID` → `DISCORD_CLIENT_ID` and `GUILD_ID` → `DEV_GUILD_ID` (and update the current code if it still exists).
7. Merge `.gitignore`s at the root (node_modules, .env*, .next, dist, coverage).
8. Check `bun install`, `bun run typecheck` and `bun run lint` at the root. `bun run dev:board` serves the
   Next starter page, and `bun run dev:bot` still logs in with the existing ping/8ball code.
9. Update the paths in the root `CLAUDE.md` (drop the "current vs target" note) and in both app CLAUDE.md files.

## Acceptance criteria

- `git log --follow apps/bot/src/index.ts` shows the original "Initial commit".
- `docker compose up -d` gives healthy postgres + redis, reachable only on localhost.
- From the root: `bun install && bun run typecheck && bun run lint` pass.
- `apps/bot` can `import { ... } from "@hovorylka/shared"` and so can `apps/board` (smoke export).
- No `.env` file is tracked by git.

## Testing

A smoke test in `packages/shared` (`bun test`) so the root test script has something to run.

## Risks & gotchas

- The `dbot-bot/.env` contains a real bot token. Make sure it stays ignored while moving files,
  and never `git add -A` before the root `.gitignore` exists.
- Next + workspace TS-source packages: `transpilePackages` is required, and the TS path setup
  must resolve `@hovorylka/*` in the editor (workspace symlinks in `node_modules` do this).
- Windows dev machine: keep scripts POSIX-agnostic (no `rm -rf` in package scripts; use Bun APIs or `rimraf`).

## Open questions

None. Resolved: board tests use `bun test` (Playwright later for e2e), and the board's Redis client is `redis` (node-redis), added in F06.
