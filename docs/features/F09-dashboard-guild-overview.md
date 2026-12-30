# F09: Dashboard guild overview

**Status:** Implemented (live check pending) · **Apps:** board · **Depends on:** F08

## Goal

After login, the user sees every guild they share with the bot as a card with live "what's
playing" info, can jump into a guild's player, and sees an "Add bot" CTA for guilds they manage
where the bot is missing.

## Locked decisions

- MUI (latest) with the App Router integration (`AppRouterCacheProvider`), a dark theme by default plus a light/dark toggle.
  **Changed in implementation:** MUI CSS-variable color schemes + `InitColorSchemeScript` (choice kept in localStorage,
  applied before paint) instead of a cookie: no flash either, and reading a cookie in the root layout would make every
  page dynamic under `cacheComponents`.
- The page is a React Server Component. Data comes from `GuildAccessService` + `BridgeClient.getSnapshot` for each guild (one `MGET`).
- Status on the cards is refreshed by TanStack Query polling every 10s (the overview doesn't need SSE; the player page does).

## Design

- Route `/guilds` (RSC): `requireSession()` → `listAccessibleGuilds` + snapshots → `<GuildGrid>`.
- `GuildCard`: icon/name, status chip (Idle / Playing / Paused / Bot offline), current track title + artwork if playing,
  the voice channel name, and the queue length. Click → `/guilds/[guildId]`.
- "Add Hovorylka to a server" section: `listInvitableGuilds` → a button per guild that opens the bot invite URL with
  `guild_id=<id>&disable_guild_select=true` (scopes `bot applications.commands`, permissions: View Channels, Send Messages,
  Embed Links, Connect, Speak). The invite URL is built server-side from `DISCORD_CLIENT_ID`.
- App shell: top bar (logo "Hovorylka", guild switcher dropdown, user menu), a global "Bot offline" banner when `isBotOnline()` is false.
- Empty states: no shared guilds → explanation + invite CTA. Discord token expired → re-login prompt.
- A `GET /api/guilds/summary` route handler (auth-guarded) for the polling query, returning the same DTO as the RSC payload.

## Implementation steps

1. [x] MUI setup (theme, `ThemeProvider`, `CssBaseline`, `AppRouterCacheProvider`, Roboto/Inter via `next/font`), TanStack `QueryClientProvider`.
2. [x] App shell layout for `/guilds/**`.
3. [x] The guild grid page + summary route + cards + invite section.
4. [x] Loading (`loading.tsx` skeletons) and error (`error.tsx`) boundaries.

## As built

- `GuildOverviewService.load(user)` (server) builds the `GuildOverview` DTO for both the RSC and `GET /api/guilds/summary`:
  accessible guilds (with the bot's `GuildMeta`, one MGET) + snapshots (one MGET) + invitable guilds with per-guild
  invite URLs. `toGuildCard` / `botInviteUrl` in `features/guilds/model.ts` are pure and tested. `connected` (in voice,
  nothing playing) shows as Idle. Invite permissions = 3165184.
- The shell (`app/guilds/layout.tsx`) and the page share one `loadOverview()` per request (React `cache`) and one
  TanStack query (`["guilds","overview"]`, 10s polling), so the banner, switcher and cards agree.
- **Changed in [F20](F20-dashboard-redesign.md)** (wins over the design above): no guild switcher, no "Refresh" button and no invite section. The last card
  opens `/guilds/add`, the list of servers to add the bot to. A 401 from the summary route sends the browser to `/` (or
  `/?reauth=1` when Discord rejected the token).
- `/guilds/[guildId]` is a placeholder that already runs `assertCanControl` (F10 replaces it).
- `NEXT_PUBLIC_BOT_INVITE_URL` was dropped: the invite is built from `DISCORD_CLIENT_ID`.

## Acceptance criteria

- A logged-in user sees exactly their shared guilds, with the correct live status (±10s).
- The invite CTA only appears for guilds where the user has Manage Server and the bot is absent, and adding the bot returns to a list that shows the guild.
- Works at 360px width (cards stack). No layout shift from the theme on load.

## Testing

DTO mapping (snapshot + meta → card model) as pure functions. A Playwright smoke test (later, optional).

## Risks & gotchas

- MUI + RSC: MUI components are client components. Keep pages as RSC that pass plain data into `"use client"` components, and don't import MUI into server-only modules.

## Open questions

None.
