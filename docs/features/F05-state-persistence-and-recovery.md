# F05: Player state persistence & restart recovery

**Status:** Planned · **Apps:** bot · **Depends on:** F04, F06 (contract: `PlayerSnapshot`, `keys`)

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

## Design

- `PlayerStateStore` (bot, `src/persistence/`):
  - `save(snapshot)`: `SET` (+ TTL rule) and `SADD/SREM keys.activePlayers()`. Called by the same
    `stateChanged` subscriber that publishes (F06), so persistence and publication can't drift.
  - Position checkpoints: while playing, a 5s interval per active guild re-saves the snapshot with a fresh `positionMs`
    (`SET` only, **no publish**, since clients interpolate). Also save on SIGTERM.
  - `loadAll()`: `SMEMBERS activePlayers` → `MGET` → zod-parse. Corrupted or unknown-version entries are logged and removed.
- `PlayerRecoveryService` (runs after `clientReady`, before the bridge consumer starts):
  1. For each persisted snapshot, check the guild is still in the cache and the voice channel still exists and is joinable. If not, keep the queue,
     set status `idle`, and publish a notice ("couldn't rejoin <channel>").
  2. Rebuild `GuildPlayer`: queue items, loop, volume, `textChannelId`.
  3. If the status was `playing`/`paused`: join, then `restartAt(current, positionMs)` (re-resolve the stream, ffmpeg `-ss`).
     If it was `paused`, start paused. Skip `-ss` for live tracks.
  4. Only rejoin if the channel has non-bot members; otherwise restore as `connected=false` + paused with `pausedReason:"alone"` semantics (IdleWatcher rules apply).
  5. Restore guilds **sequentially with a small delay** (~500ms) so many guilds don't hit the voice gateway and YouTube resolution at the same time.
- Graceful shutdown order (`Lifecycle`): stop the bridge consumer → persist all players (final position) → destroy voice connections → quit Redis → destroy the client.
- `GuildPlayer.version` continues from the restored snapshot's `version` so dashboard clients don't treat new events as stale.

## Implementation steps

1. `PlayerStateStore` + checkpoint timer + TTL/active-set rules.
2. `GuildPlayer.restore(snapshot)` (pure state restore) + `restartAt(positionMs)` in the pipeline.
3. `PlayerRecoveryService` + wiring before `BridgeCommandConsumer.start()`.
4. The Now Playing panel (F07) re-attaches to its message id stored in the snapshot or a side key (`hovorylka:guild:{id}:panel`), or posts a new one.

## Acceptance criteria

- Playing at 1:30 in guild A (3 queued) and paused in guild B: `kill -TERM` the bot, start it again → A resumes at about 1:30
  (±6s) with the same queue and volume, and B rejoins paused at its position.
- `kill -9` (no graceful save): position is lost by at most ~5s.
- Bot restarted after its voice channel was deleted: no crash, the queue is kept, and the dashboard shows a notice + the channel picker.
- An idle player with an empty queue leaves no Redis key behind.

## Testing

Store round-trip with a real or fake Redis, recovery decision logic (table test over snapshot status ×
channel exists × members present) with fakes, and the TTL rules.

## Risks & gotchas

- Discord can still consider the bot connected right after a restart. `joinVoiceChannel` handles re-identifying, but give it the
  20s ready timeout and one retry.
- Don't checkpoint every guild in a tight loop. Stagger the 5s timers or use one global tick with a batched `MSET`.

## Open questions

None.
