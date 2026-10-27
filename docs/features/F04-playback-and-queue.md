# F04: Playback control & queue management

**Status:** Done · **Apps:** bot (+ snapshot contract and error messages in shared) · **Depends on:** F03

## Goal

A per-guild player with a well-defined state machine and queue, plus **one** application service
(`PlayerController`) that every entry point (slash commands, panel buttons, dashboard bridge)
uses. It also covers loop modes, queue editing and auto-leave.

## Locked decisions

- Iteration 1 controls: play (enqueue), pause, resume, skip, stop, volume (0–150, default from
  `DEFAULT_VOLUME`=50), join/move to a specific voice channel, leave, queue remove / move / shuffle /
  clear, loop mode (`off` | `track` | `queue`).
- Permissions: any guild member may do anything. The check still lives in
  `PlayerController.authorize(actor, guildId, action)` (returns ok for now) so a policy can be added later.
- Auto-leave: leave after `IDLE_TIMEOUT_SECONDS` (default 300) with nothing playing, and after
  `ALONE_TIMEOUT_SECONDS` (default 120) when no non-bot users are in the channel.
- No user-facing seek in iteration 1, but `GuildPlayer` has an internal `restartAt(positionMs)` for F05 recovery.
- Queue items get a stable `id` (uuid v7) so operations from the dashboard target items, not indexes
  (indexes go stale under concurrent edits).
- Volume ceiling is **150** (`MAX_VOLUME` in shared).
- `stop` = clear the queue + stay connected. `leave` = disconnect and keep the queue, with the current
  track put back at its front. That track continues from where it was (not from 0) when it comes up
  again (live streams excepted). After a rejoin, `resume` or the next `play` starts the kept queue,
  and `play`'s result says which item actually started, so Discord replies
  "▶️ Resuming **X** · ➕ Added Y" (found live-testing: it used to claim the new song was playing).
- A track start always stops the previous track first (no "keep playing until the next stream resolves"),
  so every pipeline event after a start belongs to that start. Skip and natural advance both have the resolve gap.
- `loop=queue` re-enqueues the finished (or skipped) item at the back. There's no separate history
  pointer. Failed items are never looped back.
- The 3-consecutive-errors stop keeps the remaining queue and sets `lastError: too_many_errors`.
- Error codes + user-facing messages: `PLAYER_ERROR_CODES` / `PLAYER_ERROR_MESSAGES` in `@hovorylka/shared`.
  Stream failure reasons (`UNAVAILABLE_REASONS`) moved there too, since they're `lastError.code`s.
- Code lives in `apps/bot/src/player/`. Minimal `/play`, `/skip`, `/stop` live in `discord/commands/music/` (F07 extends them).

## Design

### Classes

```
GuildPlayerManager          Map<guildId, GuildPlayer>; get(guildId) / getOrCreate(guild) / destroy(guildId); iterates for shutdown
GuildPlayer                 state machine + composition of TrackQueue, VoiceSession, AudioPipeline; typed EventEmitter
TrackQueue                  pure in-memory data structure (no I/O): upcoming items, history pointer for loop=queue
QueueItem                   { id, track: Track, requestedBy: Actor, addedAt }
PlayerController            app service: validates, authorizes, orchestrates; returns Result<..., PlayerError>
IdleWatcher                 per-guild timers for idle + alone; listens to GuildPlayer events and voiceStateUpdate
```

### GuildPlayer state machine

```
           join()                play/enqueue (first item)
 Idle ─────────────▶ Connected ───────────────────────────▶ Playing ◀──resume── Paused
  ▲                     │  ▲                                 │  │──pause──────▶   │
  │      leave()/kicked │  └──── queue empty after trackEnd ─┘  │                 │
  └─────────────────────┴────────────── stop()/leave() ─────────┴─────────────────┘
```

- `status: "idle" | "connecting" | "connected" | "playing" | "paused"` (`connected` = in voice, nothing playing).
- Transitions are explicit methods. Invalid transitions return `PlayerError` (`nothing_playing`, `already_paused`, `not_connected`, ...).
- **Track advancement** on `trackEnd`:
  - `loop=track` and reason `finished`: replay the same item.
  - `loop=queue`: push the finished item to the back of the queue.
  - `skipped`: always advance, even with `loop=track`.
  - `error`: log, notify (panel + event), advance. After 3 consecutive errors, stop and report (protects against a broken resolver burning through the queue).
- Every mutation emits **one** `stateChanged` event (debounce microtask-level bursts, e.g. playlist enqueue). F05 (persistence),
  F06 (publish) and F07 (panel) subscribe to it. `GuildPlayer.toSnapshot()` produces the `PlayerSnapshot` from F06.
- Also emits domain events for history/notifications: `trackStarted`, `trackEnded(reason)`, `trackFailed(error)`.
- Per-guild **operation mutex** (a simple promise chain): commands for one guild are serialized, so a
  skip arriving during a stream resolve is handled deterministically. Different guilds don't block each other.

### TrackQueue (pure, fully unit-tested)

`enqueue(items, { position: "end" | "next" })`, `dequeue()`, `remove(itemId)`, `move(itemId, toIndex)`,
`shuffle(rng)`, `clear()`, `list()`, `size`, `totalDurationMs`. Max size `MAX_QUEUE_SIZE` (default 500).

### PlayerController API (both entry points call exactly these)

```ts
play(actor, guildId, input: { query: string } | { track: TrackRef }, opts: { voiceChannelId?: string; position?: "end" | "next"; playlist?: boolean })
  → Result<{ added: QueueItem[]; started: QueueItem | null }>   // started: the item that began playing, if any
pause / resume / skip / stop / leave(actor, guildId) → Result<void>
setVolume(actor, guildId, volume: number) → Result<{ volume }>
setLoop(actor, guildId, mode) → Result<{ mode }>
join(actor, guildId, voiceChannelId) → Result<void>          // also "move" if already connected
removeItem / moveItem(actor, guildId, itemId, toIndex?) → Result<void>
shuffle / clear(actor, guildId) → Result<void>
search(actor, guildId, query, limit) → Result<Track[]>       // used by dashboard + autocomplete
getSnapshot(guildId) → PlayerSnapshot
```

Voice channel resolution for `play`:
1. Explicit `voiceChannelId` (dashboard channel picker, F10), validated: belongs to the guild, is voice/stage, and the bot has `Connect` + `Speak`.
2. Else the bot's current channel if connected.
3. Else the actor's current voice channel (Discord path).
4. Else `PlayerError("no_voice_channel")`. The dashboard shows the channel picker and Discord tells the user to join a channel.

### IdleWatcher

- Idle: starts when the status becomes `connected` (queue drained); cancelled by playback; on timeout → `leave()` and an "idle" notice.
- Alone: on `voiceStateUpdate` in the bot's channel, count non-bot members. 0 → pause (if playing, remember `pausedBy: "alone"`)
  and start the timer. Someone joins → cancel, and auto-resume only if it was paused by the alone rule. On timeout → `leave()`.
  The queue **stays** (persisted, F05) so the dashboard can rejoin later via the channel picker.
- Timeouts are per-guild env defaults for now (a `guild_settings` table can override them later).

## Implementation steps

1. [x] `TrackQueue` + `QueueItem` + tests.
2. [x] `GuildPlayer` (state machine, mutex, events, advancement logic, `toSnapshot`) using F03's `VoiceSession`/`AudioPipeline` behind interfaces.
3. [x] `GuildPlayerManager`, `PlayerController` with `PlayerError` codes and user-facing messages (in one map, reused by Discord and the dashboard).
4. [x] `IdleWatcher` + the `voiceStateUpdate` event class.
5. [x] Remove the F03 `/debugplay`. Real commands come in F07, but a minimal `/play`, `/skip` and `/stop` can be added here for testing.
6. [x] Graceful shutdown: on SIGTERM each player's connection is destroyed (`players` in `Lifecycle`). F05 adds persisting state before that.

## Acceptance criteria

- Queue of 5 tracks: skip/pause/resume/stop/volume behave correctly. Loop modes behave as specified, including skip with `loop=track`.
- Concurrent operations in one guild (spam skip 10×) never leave a zombie ffmpeg or an inconsistent state.
- Two guilds play independently, and stopping one doesn't affect the other.
- Bot leaves after the idle timeout. When alone it pauses, resumes if someone rejoins within the timeout, otherwise leaves and keeps the queue.
- Three unplayable tracks in a row stop the player with a clear message.

## Testing

Unit: `TrackQueue` (all ops, bounds, move semantics), the `GuildPlayer` state machine with fake
`VoiceSession`/`AudioPipeline` (transition table, advancement per loop mode and end reason,
consecutive-error stop), and `IdleWatcher` with fake timers.

Live, with the operator (2026-10-27, one guild, Windows dev box):
- Passed: `/play`, queue + `/skip`, natural advance, 10× skip spam (exactly one ffmpeg left, matching the
  last `ffmpegPid`), `/stop` (no ffmpeg left) + idle auto-leave, alone pause → resume at the same spot on
  rejoin → auto-leave keeping the queue → the next `/play` resumes the kept track mid-song with a correct reply.
  Error replies: no voice channel, nothing found, an unplayable URL.
- Not tested live: two guilds at once (unit tests + the per-guild design cover it), and pause / resume /
  volume / loop commands (they arrive in F07).
- Seen once: a youtubei probe timeout (3s) fell back to yt-dlp, which took ~8s overall. That's F03 behaviour, being watched.

## Risks & gotchas

- Don't hold the per-guild mutex while waiting on a long stream resolve. Use a "pending start" with an `AbortController` so a skip/stop can cancel it.
- `voiceStateUpdate` fires for every member in every guild, so filter early by `guildId` with an active player.

## Open questions

None. Both (volume ceiling, what `stop` does) were answered with the defaults and moved to Locked decisions.
