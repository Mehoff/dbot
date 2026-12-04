# F06: Bot ↔ board bridge (Redis contract)

**Status:** Implemented (shared + bot + CLI + board `BridgeClient` in F08), live check pending ·
**Apps:** shared, bot (board in F08) · **Depends on:** F04

## Goal

A typed, versioned, Redis-based channel between the bot and the dashboard:
- **State out:** the bot publishes a full per-guild `PlayerSnapshot` on every change, and the board can always read the latest one.
- **Commands in:** the board sends commands with a correlation id and gets a typed reply (or a timeout).
- **Directory:** the bot advertises which guilds it is in, their voice channels and its own health.

Neither app needs to know the other's address. Redis is the only rendezvous point, which also
keeps the door open for multiple bot instances/shards later.

## Locked decisions

- Redis only (no HTTP between the apps).
- The contract lives in `@hovorylka/shared` as **zod schemas**. Both sides validate at the boundary, and
  every message has `v: 1`. Invalid messages are logged and dropped, never crashing a consumer.
- Events carry **full snapshots** (they're small: queue ≤ 500 items). No patch protocol. Clients replace their state.
- Snapshots carry a monotonically increasing `version` per guild, so clients ignore stale events.
- Progress is **not** streamed. Snapshots carry `positionMs` + `positionUpdatedAt` (epoch ms) and
  clients interpolate while `status === "playing"`.
- Commands use a **Redis Stream** with a consumer group (at-least-once, survives a short bot restart).
  Every command has an `expiresAt` (now + 10s), and the bot drops expired commands without executing them
  (so pressing "skip" while the bot was down doesn't skip 5 songs later). Replies use pub/sub.
- Decided while implementing (2026-10-27):
  - `ok` replies carry typed data: `BRIDGE_RESULT_SCHEMAS[action.type]` in shared (play, skip, stop, setVolume,
    setLoop, search). The other actions reply without data. `play` replies with a summary
    (`added` count + `first` item), not every added item, because a playlist can add hundreds.
  - `play` carries `input: { query } | { track: { source, sourceId } }`, the same shape as `PlayerController.play`.
  - One more bridge error code, `internal`: the controller threw. The bot logs the error, and the sender gets a generic message.
  - One consumer (`bot-1` in group `bot`). On start it re-reads **its own** pending list (`XREADGROUP ... 0`)
    instead of `XAUTOCLAIM`, which only matters with several consumers (deferred with sharding).
  - The board-side `BridgeClient` is built in F08, its first caller. node-redis (`redis`) is approved for it.
  - `searchCache` moved to `hovorylka:cache:search:*` (the old entries just expire). `userGuilds` is added in F08.

## Contract (`packages/shared/src/`)

```ts
// keys.ts: the ONLY place key names are defined
export const keys = {
  player:        (g: string) => `hovorylka:guild:${g}:player`,     // STRING json PlayerSnapshot (persisted, F05)
  playerEvents:  (g: string) => `hovorylka:guild:${g}:events`,     // PUBSUB channel
  guildMeta:     (g: string) => `hovorylka:guild:${g}:meta`,       // STRING json GuildMeta
  botGuilds:     () => `hovorylka:bot:guilds`,                      // SET of guildIds
  botHeartbeat:  () => `hovorylka:bot:heartbeat`,                   // STRING json { startedAt, at, version }, TTL 15s
  activePlayers: () => `hovorylka:bot:active-players`,              // SET of guildIds with a stored player snapshot (F05)
  commands:      () => `hovorylka:commands`,                        // STREAM
  replies:       (instanceId: string) => `hovorylka:replies:${instanceId}`, // PUBSUB per board instance
  searchCache:   (hash: string) => `hovorylka:cache:search:${hash}`,
  userGuilds:    (userId: string) => `hovorylka:cache:user-guilds:${userId}`, // F08: STRING json UserGuild[], TTL 120s (board)
  auth:          (key: string) => `hovorylka:auth:${key}`,                 // F08: Better Auth secondaryStorage (board)
};

// schemas (zod) → types
Actor          { userId, displayName, avatarUrl?, origin?: "discord"|"dashboard" } // origin: F11 history `via`
TrackDto       { source, sourceId, title, artists[], album?, durationMs|null, artworkUrl?, url, isLive }
QueueItemDto   { id, track: TrackDto, requestedBy: Actor, addedAt }
PlayerSnapshot {
  v: 1, guildId, version, updatedAt,
  status: "idle"|"connecting"|"connected"|"playing"|"paused",
  voiceChannelId: string|null, textChannelId: string|null,
  current: QueueItemDto|null, positionMs, positionUpdatedAt,
  queue: QueueItemDto[], resumeAtMs: number|null, // F15: where the queue head resumes (defaults to null)
  loop: "off"|"track"|"queue", volume,
  pausedReason: "user"|"alone"|null,
  lastError: { code, message, at } | null
}
GuildMeta      { v: 1, guildId, name, iconUrl|null, voiceChannels: { id, name, position, userLimit, canJoin: boolean, members: number }[], updatedAt }
PlayerEvent    { v: 1, type: "snapshot", snapshot: PlayerSnapshot }
             | { v: 1, type: "notice", guildId, level: "info"|"error", code, message, at }   // e.g. "left due to inactivity"

BridgeCommand  { v: 1, id (uuid), guildId, actor: Actor, issuedAt, expiresAt, replyTo: instanceId,
                 action: discriminated union on "type":
                   play { query } | play { track: { source, sourceId } } (+ voiceChannelId?, position?, playlist?)
                   pause | resume | skip | stop | leave | join { voiceChannelId }
                   setVolume { volume } | setLoop { mode }
                   queueRemove { itemId } | queueMove { itemId, toIndex } | queueShuffle | queueClear
                   search { query, limit }  }
BridgeReply    { v: 1, commandId, ok: true, data?: unknown /* shaped by BRIDGE_RESULT_SCHEMAS[action.type] */ }
             | { v: 1, commandId, ok: false, error: { code: BridgeErrorCode, message } }
BridgeErrorCode = PlayerErrorCode | "expired" | "invalid" | "forbidden" | "internal" | "bot_unavailable"
BotHeartbeat   { v: 1, startedAt, at, version }
```

As built: `keys.ts`, `guild.ts` (`GuildMeta`, `BotHeartbeat`), `events.ts` (`PlayerEvent`, `NOTICE_CODES` + messages),
`commands.ts` (`BridgeAction`, `BridgeCommand`, `BridgeReply`, `BRIDGE_RESULT_SCHEMAS`, `BRIDGE_ERROR_MESSAGES`,
`COMMAND_TTL_MS`, `COMMAND_STREAM_FIELD`). The `play` action is `{ type: "play", input: { query } | { track }, voiceChannelId?, position?, playlist? }`.

`PlayerErrorCode` and the user-facing messages map live in shared, so the dashboard and Discord show identical texts.

## Design

### Bot side (`apps/bot/src/bridge/`)

- `PlayerEventPublisher`: subscribes to every `GuildPlayer.stateChanged`, sets `keys.player(g)`
  through F05's `PlayerStateStore.save` (it owns the TTL / active-set policy; an idle player with an empty queue
  has **no** key, and the board reads a missing key as idle), and `PUBLISH`es the event. Also publishes `notice` events.
- `GuildDirectoryPublisher`: on ready and on `guildCreate`/`guildDelete`/`guildUpdate`/`channel*`/`voiceStateUpdate`
  (debounced 1s per guild) it maintains `botGuilds` and `guildMeta`. `canJoin` = the bot has Connect+Speak and the channel isn't full.
- `BotHeartbeat`: every 5s `SET heartbeat EX 15`.
- `BridgeCommandConsumer`: `XGROUP CREATE ... MKSTREAM` (ignore BUSYGROUP), loop `XREADGROUP BLOCK 5000 COUNT 50`.
  For each message: parse → drop if expired (reply `expired`) → map to a `PlayerController` call (`dispatchCommand`,
  which also answers `not_in_guild`) → `PUBLISH replyTo` with the reply → `XACK`. Malformed entries are acked,
  answered with `invalid` when the sender is readable, and skipped. Entries run concurrently (a slow `play` doesn't
  hold up other guilds; `GuildPlayer` serializes within a guild). On boot, process this consumer's pending entries
  first, where the expiry check handles old ones. Trim the stream with `XADD ... MAXLEN ~ 10000` on the producer side.
- Uses a **dedicated Redis connection** for blocking reads (`redis-stream`). The bot publishes but never subscribes,
  so it needs no subscriber connection. The CLI and the board do.
- `GuildDirectoryPublisher` binds its own client listeners (guild create/update/delete, channel create/update/delete,
  role update, voice state) because they all mean "refresh guild X", debounced 1s. `canJoin` shares
  `canSpeakIn` (`player/voicePermissions.ts`) with `PlayerController`, plus discord.js `joinable` for full channels.

### Board side (`apps/board/src/server/bridge/`)

- `BridgeClient` (server-only singleton per Node process, stored on `globalThis` to survive dev HMR):
  - `instanceId = crypto.randomUUID()`, subscribes once to `keys.replies(instanceId)`, and keeps a `Map<commandId, {resolve, timer}>`.
  - `send(guildId, actor, action): Promise<BridgeReply>`: XADD, await the reply with a 5s timeout (10s for `play`/`search`), timeout → `{ ok:false, code:"bot_unavailable" }`.
  - `getSnapshot(guildId)`, `getGuildMeta(guildId)`, `getBotGuildIds()`, `isBotOnline()`.
  - `subscribe(guildId, listener): unsubscribe` with **one** shared Redis subscriber connection, ref-counted per channel (many SSE clients → one Redis SUBSCRIBE per guild).
- Callers (server actions / route handlers in F10) must run `GuildAccessService.assertCanControl(user, guildId)` (F08) **before** `send`, and build the `actor` from the session, never from client input.

## Implementation steps

1. [x] Write the schemas + `keys` + error codes in `packages/shared`, with round-trip tests.
2. [x] Bot: `RedisConnection` adapter (Bun 1.4.3's `RedisClient` has native stream and pub/sub commands, so no raw
   `.send()`), then the publisher, directory, heartbeat and consumer. Wired in `main.ts` with lifecycle stop hooks.
3. Moved to F08 (step 0): board `server/redis.ts` + `BridgeClient`.
4. [x] Dev CLI `apps/bot/scripts/bridge-send.ts` (`bun run bridge <action> <guildId> ...`, or `watch <guildId>`).
5. [ ] Live check with the operator (acceptance criteria below). The real XREADGROUP reply shape gets confirmed here:
   `parseStreamReply` accepts both the RESP3 map and the RESP2 array.

## Acceptance criteria

- With the bot running, `bridge-send skip <guildId>` skips and returns `{ ok: true }` within 500ms locally.
- With the bot stopped: the command returns `bot_unavailable` after the timeout. Start the bot within 10s and the
  command does **not** run late (it's expired), and a reply is published.
- Every state change in Discord results in exactly one new snapshot with `version` +1 on the events channel.
- A malformed message on the stream is logged, acked and skipped. The consumer keeps running.
- `guildMeta` reflects a new voice channel within ~2s.

## Testing

Schema tests (valid/invalid samples), consumer mapping tests with a fake `PlayerController`, and
`BridgeClient` timeout/correlation tests with an in-memory fake Redis (or a real Redis in CI via compose).
As built: `bridge/*.test.ts` use `__fixtures__/FakeRedis.ts` and `FakeController.ts`. The publisher test drives a
real `GuildPlayer` over the player fakes. `BridgeClient` tests (correlation, timeout, ref-counted subscribe) live in `apps/board/src/server/bridge/`.

## Risks & gotchas

- Bun's Redis client: check that pub/sub and stream commands (`XREADGROUP`, `XAUTOCLAIM`) are supported in the installed
  version. If one isn't, fall back to `.send("XREADGROUP", [...])` (raw command), or to node-redis in the bot.
- Next dev HMR creates duplicate singletons. Always cache clients on `globalThis`.
- Serverless deploys would break this design (long-lived connections). The board must run as a long-lived Node server, which F12 does.

## Open questions

None. Sharding/multi-instance routing (commands per shard stream) is deliberately deferred.
