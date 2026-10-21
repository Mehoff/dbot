# F09: Dashboard guild overview

**Status:** Planned · **Apps:** board · **Depends on:** F08

## Goal

After login, the user sees every guild they share with the bot as a card with live "what's
playing" info, can jump into a guild's player, and sees an "Add bot" CTA for guilds they manage
where the bot is missing.

## Locked decisions

- MUI (latest) with the App Router integration (`AppRouterCacheProvider`), a dark theme by default plus a light/dark toggle (stored in a cookie to avoid flashes).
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

1. MUI setup (theme, `ThemeProvider`, `CssBaseline`, `AppRouterCacheProvider`, Roboto/Inter via `next/font`), TanStack `QueryClientProvider`.
2. App shell layout for `/guilds/**`.
3. The guild grid page + summary route + cards + invite section.
4. Loading (`loading.tsx` skeletons) and error (`error.tsx`) boundaries.

## Acceptance criteria

- A logged-in user sees exactly their shared guilds, with the correct live status (±10s).
- The invite CTA only appears for guilds where the user has Manage Server and the bot is absent, and adding the bot then refreshing shows the guild.
- Works at 360px width (cards stack). No layout shift from the theme on load.

## Testing

DTO mapping (snapshot + meta → card model) as pure functions. A Playwright smoke test (later, optional).

## Risks & gotchas

- MUI + RSC: MUI components are client components. Keep pages as RSC that pass plain data into `"use client"` components, and don't import MUI into server-only modules.

## Open questions

None.
