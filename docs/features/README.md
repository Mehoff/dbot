# Hovorylka: feature specs

End-to-end features that span `apps/bot` (hovorylka-bot) and `apps/board` (hovorylka-board).
Each file is written so an implementing agent can pick it up cold. Read the workspace
[`CLAUDE.md`](../../CLAUDE.md) first, then the feature file, then its dependencies.

## Iteration 1 scope

Play music from YouTube Music in multiple guilds and control it from Discord **and** from a
web dashboard: play / pause / resume / skip / stop / volume / queue view + editing (remove,
move, shuffle, clear, loop), auto-leave on idle, play history, Discord login, live state.

Not in iteration 1: seek (user-facing), other music sources (Spotify/SoundCloud/...),
per-guild permission policies / DJ roles, lyrics, filters/EQ, autoplay/radio, sharding.
The architecture must not block any of these.

## Features (implementation order)

| #                                            | Feature                                                                 | Apps                   | Depends on              | Status                           |
| -------------------------------------------- | ----------------------------------------------------------------------- | ---------------------- | ----------------------- | -------------------------------- |
| [F01](F01-workspace-and-infrastructure.md)   | Workspace restructure & local infrastructure                            | root, both             | n/a                     | Done                             |
| [F02](F02-bot-core-architecture.md)          | Bot core architecture (OOP skeleton, commands, events)                  | bot                    | F01                     | Done                             |
| [F03](F03-youtube-music-audio-engine.md)     | YouTube Music audio engine (sources, stream resolution, voice pipeline) | bot                    | F02                     | Done                             |
| [F04](F04-playback-and-queue.md)             | Playback control & queue management (incl. auto-leave)                  | bot                    | F03                     | Done                             |
| [F05](F05-state-persistence-and-recovery.md) | Player state persistence & restart recovery                             | bot                    | F04, F06 (contract)     | Implemented (live check pending) |
| [F06](F06-bot-board-bridge.md)               | Bot ↔ board bridge (Redis contract, events, commands)                   | shared, bot, board     | F04                     | Implemented (live check pending) |
| [F07](F07-discord-ux-commands-and-panel.md)  | Discord UX: slash commands + Now Playing panel                          | bot                    | F04                     | Implemented (live check pending) |
| [F08](F08-discord-login-and-guild-access.md) | Discord login & guild access                                            | board, db              | F01, F06                | Implemented (live check pending) |
| [F09](F09-dashboard-guild-overview.md)       | Dashboard guild overview                                                | board                  | F08                     | Implemented (live check pending) |
| [F10](F10-dashboard-live-player.md)          | Dashboard live player & controls                                        | board                  | F06, F08, F09           | Implemented (live check pending) |
| [F11](F11-play-history.md)                   | Play history (Postgres)                                                 | db, bot, board         | F04, F08                | Implemented (live check pending) |
| [F12](F12-deployment.md)                     | Production deployment (single VPS, compose)                             | root                   | everything              | Implemented (live check pending) |
| [F13](F13-age-restricted-playback.md)        | Age-restricted playback via cookies (separate Google account)           | bot, shared            | F03, F04                | Implemented (live check pending) |
| [F14](F14-playlist-link-prompt.md)           | Ask "whole playlist or just this video?" for playlist links             | bot                    | F04, F07                | Implemented (live check pending) |
| [F15](F15-kept-queue-prompt.md)              | Ask "resume + add, clear + play, or just add?" on `/play`               | bot                    | F04, F07, F14           | Implemented (live check pending) |
| [F16](F16-rich-reply-cards.md)               | Rich reply cards (Components V2) for every bot message                  | bot                    | F04                     | Implemented (live check pending) |
| [F17](F17-automatic-warp-reset.md)           | Automatic WARP reset: when YouTube blocks the address, and daily        | bot, shared, infra     | F12, F18                | Implemented (live check pending) |
| [F18](F18-error-log.md)                      | Error log in the dashboard (Postgres)                                   | db, bot, board         | F08, F10, F11           | Implemented (live check pending) |
| [F19](F19-history-repeat-count.md)           | Count back-to-back repeats in play history instead of adding rows       | db, bot, shared, board | F11                     | Implemented (live check pending) |
| [F20](F20-dashboard-redesign.md)             | Dashboard redesign ("warm vinyl") and holiday decorations               | board                  | F09, F10                | Implemented (live check pending) |
| [F21](F21-related-tracks.md)                 | Similar songs for the current track                                     | shared, bot, board     | F06, F10, F20           | Implemented (live check pending) |
| [F22](F22-autoplay.md)                       | Autoplay: similar songs when the queue runs out                         | shared, db, bot, board | F05, F07, F10, F11, F21 | Implemented (live check pending) |

F05 and F06 share the snapshot schema. Implement the `PlayerSnapshot` contract (F06 §Contract)
first, then F05 and the rest of F06 in either order. F07 can run in parallel with F06.
F06 shipped the shared contract, the bot side and a dev CLI. The board-side `BridgeClient` is built in F08, its first caller.
F13 is small and independent: do it any time after F04, ideally before F12 (VPS IPs hit age/bot checks more).
F14 builds on F07's `/play` options: do it right after F07. F15 reuses F14's prompt mechanism: do it right after F14.
F16 is done ahead of F07: F07, F14 and F15 build their panel, queue view and prompts from its `discord/cards/`.
F18 comes before F17: F17 writes its resets into F18's table.

```
F01 → F02 → F03 → F04 ─┬─ F06 ─┬─ F05
                       │       ├─ F08 → F09 → F10
                       ├─ F07 ─┼─ F14 → F15
                       ├─ F13  │
                       └───────┴─ F11
                                          F12 → F18 → F17
```

## Cross-cutting rules (apply to every feature)

1. **Multi-guild always.** No global "current player". Everything is keyed by `guildId`.
2. **Single control path.** Discord commands, panel buttons and bridge commands call
   `PlayerController`. Business rules live there and in `GuildPlayer`, not in handlers.
3. **Contract in `@hovorylka/shared`.** zod schemas are the source of truth; TS types are `z.infer`.
   Every bridge message carries `v: 1`.
4. **Permissions are trivial for now:** guild member ⇒ allowed. Still route every check through
   one function/class (`GuildAccessService` on board, `PlayerController` on bot) so a
   DJ-role policy can be added later without touching callers.
5. **Fail soft in Discord, fail loud at startup.** Bad env → crash on boot. Runtime errors in a
   guild → log, tell the user, keep the other guilds running.
6. **Each feature ships tests** for its pure logic (queue ops, schema validation, key builders,
   state machine transitions). Voice/YouTube I/O sits behind interfaces so it can be faked.

## Spec template

Every feature file uses: **Status · Goal · Locked decisions · Scope (in/out) · Design ·
Implementation steps · Acceptance criteria · Testing · Risks & gotchas · Open questions**.
When implementing, tick off steps, set Status to `Done`, and move answered open questions
into "Locked decisions".

## Backlog (not scheduled)

- **`ws` 8.22.0 → ≥ 8.23.0 (bot, high).** [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr):
  memory exhaustion via unbounded automatic pong responses. Comes in through `discord.js` / `@discordjs/voice`. The fix
  is inside their ranges, so `bun audit fix` only bumps the lockfile. Reported by `bun audit` on 2026-12-04.
- **`esbuild` (dev only, moderate).** [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) through
  `drizzle-kit`. Only affects esbuild's dev server, which drizzle-kit doesn't run: no action unless drizzle-kit updates it.
