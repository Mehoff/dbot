# F17: Automatic WARP reset

**Status:** Implemented (live check pending) · **Apps:** bot, shared, db, infra (`docker/warp`) · **Depends on:** F12, F18

## Goal

When YouTube blocks the WARP address, the bot gets a new one by itself and plays the track, instead of failing until someone
resets WARP by hand.

## Background

- 2026-12-19, 16:52 UTC: every request started to fail with `bot_check` in both resolvers, less than a day after the WARP
  deploy. WARP itself stayed healthy, so its healthcheck can't detect this.
- 2026-12-20: a new registration (`registration delete` + container restart) gave another address. All 6 videos that had failed
  resolved and downloaded through it, and playback was confirmed in Discord.
- 2026-12-20, measured in a local container: **reconnecting (`disconnect` + `connect`) changes the address too**, in about a second. Over 7
  reconnects IPv4 switched between 2 addresses and IPv6 took a new one almost every time. A new registration did no more than that.

## Locked decisions

- **The bot decides, the `warp` container acts.** Only the bot sees `bot_check`. It gets no Docker socket: that's root on the server.
- **A reset reconnects and keeps the registration.** So Cloudflare's unpublished registration limit doesn't apply, and a failed reset can't
  leave the server without WARP. Replaces the first plan (a new registration every time).
- One reset tries up to 4 addresses and checks each with a control video: the pool is small, and parts of it may be blocked.
- Two triggers, **on demand** and **scheduled** (daily at 05:00 Europe/Kyiv), sharing one pause and one state.
- The pause between resets grows: **5 min → 15 min → 1 h → 4 h**, then stays at 4 h. It starts over after 6 hours without a reset.
- The last reset and the pause live in Redis. Every reset is logged and written to `bot_events` (F18).

## Scope

**In:** detection, both triggers, the control endpoint, retrying the track, log and event rows.

**Out:** new registrations (manual, `docs/deploy.md`), a pool of proxies, switching to a home proxy automatically, a reset button in the dashboard.

## Design

### Container (`docker/warp/`)

- `control.sh`, run by `socat` on `:1081`, reachable only from the compose network (no `ports:`). `POST /reconnect` reconnects, waits for `warp=on`
  and answers `{ before, after }` with the addresses. `409` while another one runs, `502` when the connection doesn't come back in time.
- `start.sh` waits 5 minutes after a failed registration. Exiting would make Docker retry in a loop.

### Bot (`apps/bot/src/music/warp/`)

- `WARP_CONTROL_URL` (compose sets `http://warp:1081`). The feature is on only when its host is also the host of `YOUTUBE_PROXY_URL`,
  so local development and a home proxy never trigger resets.
- `UnblockingStreamSource` wraps `StreamResolverChain` for the players:
  1. A track fails with `bot_check` → `WarpResetter.recover()`, then the track is resolved once more.
  2. Tracks of other guilds wait for a reset in progress, and repeat a request that the reconnect cut.
  3. A track waits at most 60 s. Otherwise the user sees the `bot_check` error as before.
- `WarpResetter`: confirms the block with the control video (`WARP_CONTROL_TRACK`, through `StreamResolverChain.probe`; **every** resolver has to
  say `bot_check`), checks the pause, **stores the state before touching WARP** (a crash can't cause a loop), reconnects, starts a new
  youtubei.js session and clears the failure memo. One at a time for all guilds. Without Redis it doesn't reset.
- `WarpSchedule`: from 05:00, skipped when the last reset was less than 12 hours ago. Waits while any guild is playing, until 08:00. When no
  new address works, it tries again after the pause, at most 3 resets a night. In the bot rather than cron: only the bot knows whether music is playing.
- `StreamResolverChain` no longer remembers a `bot_check` failure per video: it's about the address.
- State: `keys.warpReset()`, JSON `WarpResetState` `{ lastAt, nextAllowedAt, step, trigger }`, no TTL.

The control video replaces waiting for the user's second track. Otherwise the first track would always be lost, and retrying
the same track would never trigger a reset.

### Logging

One log line (component `warp`) and one `warp_reset` event per reset, with the outcome `ok`, `still_blocked` or `failed`. The addresses are only in the log
and in `details`, never in the dashboard. A reset refused by the pause is a `warn` line with `nextAllowedAt`, without an event.

## Implementation steps

1. [x] Find out what changes the address (in a local container).
2. [x] Control endpoint and the `start.sh` backoff.
3. [x] Redis key + state schema, pause calculation.
4. [x] `WarpResetter`, control video, on-demand path.
5. [x] Schedule.
6. [x] Events (F18) and logs.
7. [x] Compose, `.env.example`, `docs/deploy.md`, root and bot `CLAUDE.md`.
8. [ ] Live check on the server after the deploy.

## Acceptance criteria

- With a blocked address, `/play` starts the requested track after one reset, without an error in Discord.
- An age-restricted, private or removed video never causes a reset.
- Two guilds failing at the same moment cause one reset.
- A second reset inside the pause doesn't happen, including after a bot restart.
- The scheduled reset never interrupts playing music.
- Each reset is visible in the bot's log and in the Errors tab.
- Without `WARP_CONTROL_URL`, or with a home proxy, the bot behaves as before.

## Testing

Unit tests for the pause, the resetter, the stream source and the schedule, with injected time and fakes. Run by hand on 2026-12-20: the real container
and the real youtubei.js with a simulated block, 2.2 s from the failure to a resolved stream.

## Risks & gotchas

- **Not proven yet:** that a reconnect gets past a real block. The address changes the same way as with a new registration, which did help, but
  the block itself was simulated. The first real one shows up in the Errors tab.
- If resets keep ending in `still_blocked`: first a new registration by hand, then a home proxy (`docs/deploy.md`).
- An on-demand reset interrupts other guilds' streams. `AudioPipeline` re-resolves once and continues from the same position.
- A scheduled reset can trade a working address for a blocked one. That's why it checks, and keeps trying.
