# F17: Automatic WARP reset

**Status:** Planned · **Apps:** bot, shared, infra (`docker/warp`) · **Depends on:** F12, F18

## Goal

When YouTube blocks the WARP address, the bot gets a new one by itself and plays the track, instead of failing until someone
resets WARP by hand.

## Background

- 2026-12-19, 16:52 UTC: every request started to fail with `bot_check` in both resolvers, less than a day after the WARP
  deploy. WARP itself stayed healthy, so its healthcheck can't detect this.
- 2026-12-20: a new registration (`registration delete` + container restart) gave another address. All 6 videos that had failed
  resolved and downloaded through it, and playback was confirmed in Discord.

## Locked decisions

- **The bot decides, the `warp` container resets.** Only the bot sees `bot_check`. It gets no Docker socket: that's root on the server.
- Two triggers, **on demand** and **scheduled** (daily at 05:00 Europe/Kyiv), sharing one pause and one state.
- The pause between resets grows: **5 min → 15 min → 1 h → 4 h**, then stays at 4 h. It starts over after 6 hours without a reset.
  At least 1 h after a 429 from Cloudflare.
- The last reset and the pause live in Redis. Every reset is logged and written to `bot_events` (F18).

### Why these pauses

Cloudflare publishes no limit for WARP registrations. Other projects report 429s per source IP, without a number, and suggest
waiting from a minute to a few minutes
([1](https://github.com/chelaxian/tg-ytdlp-bot/pull/553), [2](https://github.com/HereIamGosu/amnezia-config-gen/releases/tag/v3.1.8),
[3](https://github.com/Skiro1/warp-awg-gen/tree/master/)). Some 429s come from outdated `wgcf` clients
([4](https://github.com/NerRobDog/Ansible_Servers/pull/64)); we use the official `warp-cli`. The pauses are our own cautious choice:
quick second and third tries in case the new address is blocked too, and about 9 resets on the worst day.

## Scope

**In:** detection, both triggers, the reset endpoint, retrying the track, log and event rows.

**Out:** a pool of proxies, switching to a home proxy automatically, a reset button in the dashboard.

## Design

### Reset endpoint (`docker/warp/`)

- A small HTTP handler on `:1081`, reachable only from the compose network (no `ports:`). `POST /reset` runs
  `registration delete`, `registration new`, proxy mode + port, `connect`, waits for `warp=on`, and answers with the new address or
  `rate_limited` / `failed`. One reset at a time (`flock`).
- `start.sh` must not hammer Cloudflare: today a failing `registration new` exits, and Docker restarts the container in a loop.
  Wait between attempts instead.

### Bot (`apps/bot/src/music/warp/`)

- Config: `WARP_CONTROL_URL` (optional; compose sets `http://warp:1081`). The feature is on only when its host is also the host of
  `YOUTUBE_PROXY_URL`, so local development and a home proxy never trigger resets.
- `WarpResetter.reset(trigger)`: checks the pause, **saves the state before calling the endpoint** (a crash can't cause a loop), calls it,
  then starts a new youtubei.js session and clears the `StreamResolverChain` failure memo. Guilds that ask during a reset
  share the running one. If Redis is down, it doesn't reset.
- State: `keys.warpReset()`, JSON `{ lastAt, nextAllowedAt, step, trigger }`, no TTL.

**On demand**
1. `StreamResolverChain` fails for a video and **every** active resolver said `bot_check`. Other reasons, timeouts and network errors don't count.
2. Confirm with a second, different video: a fixed control video, resolved past the failure memo. If it resolves, the address is fine
   and the track fails as today.
3. If the control video is `bot_check` too and the pause allows it: reset, then resolve the original track once more.
4. If the pause doesn't allow it, or the retry fails, the user sees today's `bot_check` error.

The control video replaces waiting for the user's second track. Otherwise the first track would always be lost, and retrying
the same track would never trigger a reset.

**Scheduled**
1. At 05:00 Europe/Kyiv, skip if the last reset was less than 12 hours ago.
2. While any guild is playing or resolving a track, wait; give up at 08:00 until the next day.
3. Reset, then resolve the control video. If the new address is blocked, reset again after the pause, at most 3 resets a night.

A timer in the bot rather than system cron: only the bot knows whether music is playing.

### Logging

One `info` line and one `warp_reset` event per reset: trigger (`on_demand` | `scheduled`), outcome (`ok` | `still_blocked` |
`rate_limited` | `failed`), duration. Old and new address only in the log and in `details`. A reset refused by the pause is
a `warn` line with `nextAllowedAt`, without an event.

## Implementation steps

1. [ ] Live check on the server, before writing code (see Open questions).
2. [ ] Reset endpoint and the `start.sh` backoff.
3. [ ] Redis key + state schema, pause calculation.
4. [ ] `WarpResetter`, control video, on-demand path in the resolver chain.
5. [ ] Schedule.
6. [ ] Events (F18) and logs.
7. [ ] Compose, `.env.example`, `docs/deploy.md`, root and bot `CLAUDE.md`.

## Acceptance criteria

- With a blocked address, `/play` starts the requested track after one reset, without an error in Discord.
- An age-restricted, private or removed video never causes a reset.
- Two guilds failing at the same moment cause one reset.
- A second reset inside the pause doesn't happen, including after a bot restart.
- The scheduled reset never interrupts playing music.
- Each reset is visible in the bot's log and in the Errors tab.
- Without `WARP_CONTROL_URL`, or with a home proxy, the bot behaves as today.

## Testing

Pause calculation, trigger conditions, shared resets and schedule with injected time, a fake endpoint and fake resolvers. The endpoint itself and
a real reset: live with the operator.

## Risks & gotchas

- **Deleting comes before registering.** If Cloudflare then answers 429, there is no WARP until the next allowed try. On demand nothing
  is lost, as YouTube was blocked anyway; a scheduled reset gives up a working address.
- A new address can be blocked too. WARP addresses are shared, and no pause changes that. If the events show a reset
  almost every day, move YouTube traffic to a home proxy (`docs/deploy.md`).
- Stream URLs are bound to the address. An on-demand reset interrupts other guilds' streams; `AudioPipeline` re-resolves
  once and continues from the same position.
- The track's wait grows by the control check and the reset. Cap the whole wait, so a hanging endpoint can't block the player.

## Open questions

- Does a reset work without restarting the container? Only the variant with a restart has been tested.
- What does `warp-cli registration new` print on a 429? The endpoint has to recognize it.
- Does `disconnect` + `connect` or `tunnel rotate-keys` already change the address? Either would avoid registrations, and their limits, altogether.
