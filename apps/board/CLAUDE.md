# hovorylka-board (`apps/board`)

@AGENTS.md

The web dashboard for Hovorylka. Users log in with Discord, see every guild they share with the
bot, and control that guild's player live (now playing, progress, queue, search & add,
pause/resume/skip/stop, volume, loop, reorder/remove, play history, voice channel picker).
Everything you can do from Discord, you can also do here.

Read the workspace root `CLAUDE.md` and `docs/features/README.md` first. The specs that
mainly concern this app are F06 and F08–F11.

## Current state

F08–F11, F18 and F20–F22 are done. F18: the logs page `/guilds/[guildId]/logs`, opened from the top bar inside a server (`features/logs/`, `server/logs/LogService`, `loadLogs` action; a new `BOT_EVENT_TYPES` entry needs its label and text in `features/logs/model.ts`); never select `bot_events.details` (operator only). F11: the History tab (`features/history/`, `server/history/HistoryService`, keyset pages via the
`loadHistory` action), also at `/guilds/[guildId]/history`. F10: the live player at `/guilds/[guildId]` (`features/player/`: SSE via `usePlayerStream`,
server actions `controlPlayer` / `searchTracks` over `server/player/PlayerCommandService`, `playerEventStream` for the route,
pure `playerState` helpers; the now-playing card is a record deck, `Turntable` + pure `discSwap`). Earlier: Discord login (Better Auth, `server/auth/`), the `/guilds` overview (F09: shell, cards polled
every 10s via `/api/guilds/summary`, light/dark toggle; `GuildOverviewService`), `GuildAccessService`
(the access rule), `DiscordUserGuildsService` (cached `/users/@me/guilds`), and F06's `BridgeClient` (`server/bridge/`).
F22: autoplay toggle in `TransportControls`. F21: similar songs under the queue (`RelatedList`, `relatedTracks` action). F20: the "warm vinyl" theme (`theme/theme.ts`), two-column player, `MiniPlayer` on phones, `SessionControls` (move/leave/stop), and the
seasonal `features/holidays/` (snow, garland, `useHoliday`). `/guilds/add` lists servers to add the bot to; Discord returns through `/api/guilds/added`.
Sessions last 90 days: pages read them with `getPageUser` (never extends), route handlers and actions with `getSessionUser` (extends).
Entry points: `server/services.ts` (composition root: `services().bridge / .userGuilds / .guildAccess / .overview / .commands / .history / .errorLog`),
`requireSession()` + `withDiscordLogin()` in `server/auth/session.ts`, `env()` in `src/env.ts`.
- Read request data (`headers()`) **before** anything that needs env/Redis/DB, so prerendering bails out first.
- Classes in `server/` take their I/O as small interfaces (`BridgeRedis`, `JsonCache`, `DiscordTokens`, ...) and are
  tested with in-memory fakes. Only the wiring files (`redis.ts`, `db.ts`, `auth/auth.ts`, `services.ts`) import
  `server-only`, because `bun test` can't load it.
- The client only ever gets the user's name and avatar (`PublicUser`), never ids or tokens.

## Stack

- Next.js 16.4 (App Router, React Server Components, TypeScript strict). Runs on the
  standard Node runtime. Bun is only the package manager / script runner (`bun run dev` → `next dev`)
- `cacheComponents` and `partialPrefetching` are on (create-next-app defaults). Request-time data
  (cookies/headers/session, Redis reads) must be read inside a `<Suspense>` boundary or explicitly
  dynamic code. Read the bundled docs in `node_modules/next/dist/docs/` before using a Next API (see AGENTS.md)
- MUI 9 with `@mui/material-nextjs` App Router integration, emotion, `@mui/icons-material`, dark theme by default
- TanStack Query for client cache. Server-rendered initial data is hydrated into it, then SSE patches it
- zod for every input (server actions, route handlers, SSE payloads via `@hovorylka/shared`)
- Better Auth with the Discord social provider, Drizzle adapter, Postgres (`@hovorylka/db`)
- Redis client: `redis` (node-redis), added in F08 (with the F06 `BridgeClient`), for snapshots, pub/sub (SSE fan-out) and caches.
  Never `Bun.redis` here, because the board runs on Node

## Boundaries

- The board **never** talks to Discord voice or YouTube. All playback actions are commands on
  the Redis bus (F06), and the bot is the source of truth.
- The board calls the Discord REST API only for the user's OAuth data (`/users/@me`,
  `/users/@me/guilds`), always through a Redis-backed cache (Discord rate-limits these hard).
- Authorization rule (deliberately simple): a logged-in user can view and control a guild if
  they are a member of it AND the bot is in it. Check this on the server for **every** page,
  action, route handler and SSE stream, using `GuildAccessService`.

## Layout (target)

```
src/
├─ app/
│  ├─ (marketing)/page.tsx            # landing + "Login with Discord"
│  ├─ guilds/page.tsx                 # guild list
│  ├─ guilds/add/page.tsx             # servers to add the bot to
│  ├─ guilds/[guildId]/page.tsx       # player page (RSC shell + client player)
│  ├─ guilds/[guildId]/history/page.tsx
│  ├─ guilds/[guildId]/logs/page.tsx
│  ├─ api/auth/[...all]/route.ts      # Better Auth handler
│  ├─ api/guilds/added/route.ts       # back from the Discord bot invite
│  └─ api/guilds/[guildId]/events/route.ts  # SSE stream
├─ server/      # server-only: auth, redis, bridge client, GuildAccessService, discord oauth cache
├─ proxy.ts     # optimistic cookie check for /guilds/** (Next 16 renamed middleware → proxy)
├─ instrumentation.ts  # env() at boot (fail fast)
├─ features/    # auth/, guilds/, player/, history/, logs/, holidays/: client components + hooks
└─ theme/       # MUI theme
```

## Commands

- In this dir: `bun run dev`, `bun run build`, `bun run start`, `bun run typecheck` (`next typegen && tsc`)
- From the root: `bun run dev:board`, `bun run lint`
- DB migrations live in `packages/db` (`bun run db:generate`, `bun run db:migrate` from the root)

## Env

`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`,
`DATABASE_URL`, `REDIS_URL`. The bot invite URL (F09) is built from `DISCORD_CLIENT_ID`.
