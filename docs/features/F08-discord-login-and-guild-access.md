# F08: Discord login & guild access

**Status:** Implemented (live check pending) · **Apps:** board, db, shared · **Depends on:** F01, F06 (contract + bot side)

## Goal

Users log into the dashboard with Discord. The server can always answer "which guilds can this user see
and control?": the intersection of the user's Discord guilds and the bot's guilds. Every
server entry point enforces that one rule through `GuildAccessService`.

## Locked decisions

- Better Auth (latest) with the Discord social provider, the Drizzle adapter, and Postgres (`@hovorylka/db`).
- OAuth scopes: `identify`, `email`, `guilds`. (Better Auth's user model expects an email. If you don't want to store
  emails, use Better Auth's mapping to synthesize one; decide during implementation, default is to request `email`.)
- Sessions: Better Auth DB sessions with its cookie cache enabled. Optionally use Redis as Better Auth `secondaryStorage`
  (default **on**, since Redis is already there).
- Access rule: **member of the guild AND the bot is in the guild ⇒ full control.** No roles, no admin distinction (iteration 1).
- The user's guild list comes from Discord's `GET /users/@me/guilds` with their OAuth access token, cached in Redis
  (`keys.userGuilds(userId)`, TTL 120s). A new login clears it.

## Design

### DB (`packages/db/src/schema/auth.ts`)

Generate the Better Auth tables (`user`, `session`, `account`, `verification`) with the Better Auth CLI for the
Drizzle adapter, then commit the schema + a drizzle-kit migration. `account` stores the Discord access/refresh tokens
(Better Auth handles refresh via `auth.api.getAccessToken`). Store the Discord user id (`account.accountId`) for joins with
`play_history.requested_by_user_id` (F11).

### Board server modules (`apps/board/src/server/`)

- `auth.ts`: `betterAuth({ database: drizzleAdapter(db, { provider: "pg" }), socialProviders: { discord: { clientId, clientSecret, scope: [...] } }, secondaryStorage: redisStorage, session: { cookieCache: { enabled: true, maxAge: 300 } } })`.
- `app/api/auth/[...all]/route.ts` → `toNextJsHandler(auth)`. Client: `createAuthClient()` with `signIn.social({ provider: "discord", callbackURL: "/guilds" })`.
- Route protection: an optimistic cookie check in Next's request interceptor (`proxy.ts` in Next 16+, `middleware.ts`
  in older versions, so check the installed version) redirects anonymous users from `/guilds/**` to `/`. **Real**
  checks happen server-side in each page/action/route via `requireSession()`.
- `DiscordUserGuildsService`: `list(userId)` → cached `{ id, name, icon, owner, permissions }[]`. Gets the token via
  `auth.api.getAccessToken({ body: { providerId: "discord", userId } })`, calls Discord with a 429 handler (respect `retry_after`),
  and caches. On a 401 → force re-login (`AuthExpiredError`).
- `GuildAccessService` (class, server-only):
  - `listAccessibleGuilds(session)` → user guilds ∩ `SMEMBERS botGuilds`, enriched with `guildMeta` (name/icon from the bot are fresher).
  - `listInvitableGuilds(session)` → user guilds where the user has `MANAGE_GUILD` and the bot is absent (for the "Add bot" CTA in F09).
  - `assertCanControl(session, guildId)` → throws `ForbiddenError` unless accessible. **Used by every** page, server action, route handler and SSE route touching a guild.
  - `toActor(session)` → `Actor` from the session (Discord id, global/display name, avatar). The client never supplies the actor.
- Logout: `signOut()` + delete the user-guild cache.

## Implementation steps

0. [x] Board side of the bridge, moved here from F06 (it had no caller before this feature): `env.ts` (zod),
   `server/redis.ts` (node-redis `redis`, approved 2026-10-27: main + subscriber clients cached on `globalThis`), and
   `BridgeClient` as described in [F06 §Board side](F06-bot-board-bridge.md#board-side-appsboardsrcserverbridge),
   with timeout/correlation tests against an in-memory fake. Add `keys.userGuilds(userId)` to `@hovorylka/shared`.
1. [ ] (owner) Discord application: add the OAuth2 redirect `http://localhost:3000/api/auth/callback/discord` (and prod later). Same app as the bot, so `DISCORD_CLIENT_ID` is shared and the client secret is board-only.
2. [x] Install Better Auth, generate the schema into `packages/db`, migrate.
3. [x] `auth.ts`, the route handler, auth client, `requireSession()`, the proxy/middleware redirect.
4. [x] `DiscordUserGuildsService`, `GuildAccessService` + tests.
5. [x] Minimal landing page with a "Login with Discord" button (MUI) and a user menu (avatar, logout). Full UI comes in F09.

## As built

- Decided with the owner (2026-12-04): request `email` and store it (Better Auth needs one; it is never shown). No
  `ALLOWED_GUILD_IDS` allow-list for now.
- Better Auth 1.7. The schema in `packages/db/src/schema/auth.ts` is hand-written to Better Auth's core tables (camelCase
  fields, snake_case columns), plus `user.discord_id` (an `additionalFields` entry filled by `mapProfileToUser`), so the
  session carries the Discord id the bridge `Actor` needs without a join. Migration `0000_better_auth`.
  The field must not be `input: false`: Better Auth drops such fields from `mapProfileToUser` too, which left it NULL
  and bounced every login back to `/`. Instead `/update-user` is in `disabledPaths`, so only the Discord profile writes
  it, and `overrideUserInfoOnSignIn` re-applies the profile on each login (fresh name/avatar, fills a missing id).
- Sessions: `storeSessionInDatabase: true` + Redis `secondaryStorage` (under `keys.auth(...)`) + 5 min cookie cache.
  They last 90 days, rolling: any visit extends them (at most once a day). Only route handlers and server actions extend a
  session (`getSessionUser`); pages read it with `getPageUser`, because a render can't set the cookie and would only move
  the database expiry. The landing page sends a logged-in user straight to `/guilds` (except on `?reauth=1`).
  A new session clears the user's guild cache (`databaseHooks.session.create.after`), so login always refetches.
- In 1.7 `auth.api.getAccessToken` takes the Better Auth **account row id** (`{ accountId, userId }`), so `discordTokens`
  looks it up first. Any failure there (revoked grant, failed refresh) is `AuthExpiredError` → `/?reauth=1`.
- `/users/@me/guilds`: pages of 200 via `after`, 429 waits `retry_after` (up to 3 times, at most 10s each), one in-flight
  call per user. `GuildAccessService.listAccessibleGuilds` sorts by name and prefers the bot's `guildMeta` name/icon.
- `env()` is lazy (so `next build` needs no secrets) and `instrumentation.ts` calls it at boot to fail fast.
  `server/services.ts` is the board's composition root (one `BridgeClient`, `DiscordUserGuildsService`, `GuildAccessService`
  per process, kept on `globalThis` for dev HMR).
- No guild route exists yet, so the 403 criterion is checked by `assertCanControl` tests; F10's routes call it first.

## Acceptance criteria

- Login → Discord consent (identify, email, guilds) → back on `/guilds` with a session cookie. Logout works.
- `GuildAccessService.listAccessibleGuilds` returns exactly the shared guilds. Kicking the bot from a guild removes it within the cache TTL.
- Calling any control action/SSE for a guild the user isn't in → 403, even with a hand-crafted request.
- An expired Discord token is refreshed transparently. A revoked token sends the user back to login.

## Testing

`GuildAccessService` with fake guild providers (intersection, invitable filter by permission bit, forbidden cases), and the Discord client 429 handling.

## Risks & gotchas

- `/users/@me/guilds` has a tight rate limit. Never call it per request without the cache.
- Users with 200+ guilds: the endpoint paginates (`after`). Handle it.
- Never expose tokens to the client. Session data sent to client components = id, name, avatar only.

## Open questions

- Do you want an optional `ALLOWED_GUILD_IDS` allow-list (env) so a public bot invite can't be used by random servers? (Default: not now.)
