# F05: Player state persistence & restart recovery

**Status:** Implemented (live check pending) · **Apps:** bot · **Depends on:** F04, F06 (contract: `PlayerSnapshot`, `keys`)

## Goal

A bot restart (deploy, crash, VPS reboot) must not lose anyone's music. Queue, current track,
position, volume, loop mode and voice channel are persisted to Redis continuously. On boot the
bot restores each guild, rejoins its voice channel and resumes where it left off.

## Locked decisions

- Storage: Redis key `keys.player(guildId)`, holding the **same** `PlayerSnapshot` the dashboard reads (F06). One format, one write path.
- Redis runs with AOF (`appendonly yes`), so snapshots survive a Redis restart too.
- Auto-rejoin and resume on restart (not "restore paused and wait").
- Snapshot TTL: none while a player is active. When the player becomes idle/disconnected with a non-empty
  queue (e.g. left due to alone timeout), keep it for 24h (`EXPIRE 86400`). An idle player with an empty queue deletes the key.
- `keys.activePlayers()` holds every guild that has a stored snapshot, idle ones with a kept queue included, so their
  queue comes back after a restart too. `loadAll()` prunes members whose key has expired.
- A restored player starts **idle**, like after `leave()`: the current track goes back to the front of the queue with a
  resume point at its saved position. Recovery then joins and calls `resume()` (plus `pause()` for a paused player). This
  reuses the existing resume-point path, so no separate `restartAt` is needed (it was removed).
- No listeners in the channel at boot: don't rejoin. The queue is kept (idle) and the dashboard gets the `left_alone`
  notice, the same outcome the alone timeout would have reached.
- Paused with `pausedReason: "alone"` and listeners present at boot: play (the alone rule would have resumed it anyway).
  Paused by a user: rejoin paused.
- Channel gone or not joinable, or both join attempts fail: keep the queue idle and publish the new
  `rejoin_failed` notice. Bot no longer in the guild: drop the snapshot.
- If someone uses the player (Discord `/play`) before its turn in recovery, `restore()` refuses and that saved state is skipped.

## Design

- `PlayerStateStore` (bot, `src/persistence/`):
  - `save(snapshot)`: `SET` (+ TTL rule) and `SADD/SREM keys.activePlayers()`. Called by the same
    `stateChanged` subscriber that publishes (F06), so persistence and publication can't drift.
  - Position checkpoints: one global 5s tick re-saves every **playing** guild's snapshot with a fresh `positionMs` in one
    batched `MSET` (**no publish**, since clients interpolate). `stop()` (shutdown) saves every player one last time.
  - `loadAll()`: `SMEMBERS activePlayers` → `MGET` → zod-parse. Expired, corrupted or unknown-version entries are logged and removed.
- `planRecovery(snapshot, channel)`: pure decision (stay idle + optional notice, or rejoin + play / paused / nothing).
- `PlayerRecoveryService` (Lifecycle `start()` after the heartbeat and before the bridge consumer; waits for `clientReady`):
  1. For each persisted snapshot, check the guild is still in the cache, and inspect the voice channel (exists, Connect+Speak, non-bot members).
  2. `GuildPlayer.restore(snapshot)`: queue items, loop, volume, `textChannelId`, `lastError`, `version`.
  3. Rejoin (one retry), then `resume()` → the first item resumes at its position (ffmpeg `-ss`, skipped for live tracks).
     If it was paused by a user, `pause()` right after: the player pauses the stream as soon as it starts.
  4. Guilds are restored **sequentially with a 500ms gap** so many guilds don't hit the voice gateway and YouTube at the same time.
- Graceful shutdown order (`Lifecycle`, reverse of start): bridge consumer → heartbeat → directory → persistence (final save) →
  players (destroy voice connections) → Discord client → Redis.
- `GuildPlayer.version` continues from the restored snapshot's `version` so dashboard clients don't treat new events as stale.

## Implementation steps

1. [x] `PlayerStateStore` + checkpoint timer + TTL/active-set rules.
2. [x] `GuildPlayer.restore(snapshot)` (pure state restore). Start positions reuse the resume point + `AudioPipeline`'s `startAtMs`.
3. [x] `PlayerRecoveryService` + wiring before `BridgeCommandConsumer.start()`.
4. [ ] Moved to F07: the Now Playing panel re-attaches to its message id stored in a side key (`hovorylka:guild:{id}:panel`), or posts a new one.

## Acceptance criteria

- Playing at 1:30 in guild A (3 queued) and paused in guild B: `kill -TERM` the bot, start it again → A resumes at about 1:30
  (±6s) with the same queue and volume, and B rejoins paused at its position.
- `kill -9` (no graceful save): position is lost by at most ~5s.
- Bot restarted after its voice channel was deleted: no crash, the queue is kept, and the dashboard shows a notice + the channel picker.
- An idle player with an empty queue leaves no Redis key behind.

## Testing

Store round-trip with a fake Redis (`PlayerStateStore.test.ts`: TTL rules, active set, pruning, checkpoints, final save),
recovery decision logic (`planRecovery.test.ts`: table over snapshot status × channel joinable × members present) and
`GuildPlayer.restore` (queue order, version, resume position, live tracks, paused restore, player in use).
The service itself (voice joins against the real gateway) is covered by the live check.

## Risks & gotchas

- Discord can still consider the bot connected right after a restart. `joinVoiceChannel` handles re-identifying, but give it the
  20s ready timeout and one retry.
- Don't checkpoint every guild in a tight loop. Stagger the 5s timers or use one global tick with a batched `MSET`.
- Recovery blocks the rest of startup (the bridge consumer) for up to ~40s per guild whose voice join times out twice.
  Fine for a handful of guilds; revisit (restore state first, rejoin in the background) if that grows.

## Open questions

None.
