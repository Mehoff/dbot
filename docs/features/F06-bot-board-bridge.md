# F06: Bot ↔ board bridge (Redis contract)

**Status:** Planned · **Apps:** shared, bot, board · **Depends on:** F04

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

## Contract (`packages/shared/src/`)

```ts
// keys.ts: the ONLY place key names are defined
export const keys = {
  player:        (g: string) => `hovorylka:guild:${g}:player`,     // STRING json PlayerSnapshot (persisted, F05)
  playerEvents:  (g: string) => `hovorylka:guild:${g}:events`,     // PUBSUB channel
  guildMeta:     (g: string) => `hovorylka:guild:${g}:meta`,       // STRING json GuildMeta
  botGuilds:     () => `hovorylka:bot:guilds`,                      // SET of guildIds
  botHeartbeat:  () => `hovorylka:bot:heartbeat`,                   // STRING json { startedAt, at, version }, TTL 15s
  activePlayers: () => `hovorylka:bot:active-players`,              // SET of guildIds with a non-idle player (F05)
  commands:      () => `hovorylka:commands`,                        // STREAM
  replies:       (instanceId: string) => `hovorylka:replies:${instanceId}`, // PUBSUB per board instance
  searchCache:   (hash: string) => `hovorylka:cache:search:${hash}`,
  userGuilds:    (userId: string) => `hovorylka:cache:user-guilds:${userId}`, // F08
};

// schemas (zod) → types
Actor          { userId, displayName, avatarUrl? }
TrackDto       { source, sourceId, title, artists[], album?, durationMs|null, artworkUrl?, url, isLive }
QueueItemDto   { id, track: TrackDto, requestedBy: Actor, addedAt }
PlayerSnapshot {
  v: 1, guildId, version, updatedAt,
  status: "idle"|"connecting"|"connected"|"playing"|"paused",
  voiceChannelId: string|null, textChannelId: string|null,
  current: QueueItemDto|null, positionMs, positionUpdatedAt,
  queue: QueueItemDto[], loop: "off"|"track"|"queue", volume,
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
BridgeReply    { v: 1, commandId, ok: true, data?: unknown /* per action: e.g. Track[] for search */ }
             | { v: 1, commandId, ok: false, error: { code: PlayerErrorCode | "expired" | "invalid" | "forbidden", message } }
```

`PlayerErrorCode` and the user-facing messages map live in shared, so the dashboard and Discord show identical texts.

## Design

### Bot side (`apps/bot/src/bridge/`)

- `PlayerEventPublisher`: subscribes to every `GuildPlayer.stateChanged`, sets `keys.player(g)`
  (F05 owns the write policy and the two share the code path), and `PUBLISH`es the event. Also publishes `notice` events.
- `GuildDirectoryPublisher`: on ready and on `guildCreate`/`guildDelete`/`guildUpdate`/`channel*`/`voiceStateUpdate`
  (debounced 1s per guild) it maintains `botGuilds` and `guildMeta`. `canJoin` = the bot has Connect+Speak and the channel isn't full.
- `BotHeartbeat`: every 5s `SET heartbeat EX 15`.
- `BridgeCommandConsumer`: `XGROUP CREATE ... MKSTREAM` (ignore BUSYGROUP), loop `XREADGROUP BLOCK 5000 COUNT 50`.
  For each message: parse → drop if expired (reply `expired`) → check the bot is in the guild → map to a
  `PlayerController` call → `PUBLISH replyTo` with the reply → `XACK`. On boot, process pending entries (`XAUTOCLAIM`),
  where the expiry check handles old ones. Trim the stream with `XADD ... MAXLEN ~ 10000` on the producer side.
- Uses a **dedicated Redis connection** for blocking reads and another for subscriptions (pub/sub connections can't run normal commands).

### Board side (`apps/board/src/server/bridge/`)

- `BridgeClient` (server-only singleton per Node process, stored on `globalThis` to survive dev HMR):
  - `instanceId = crypto.randomUUID()`, subscribes once to `keys.replies(instanceId)`, and keeps a `Map<commandId, {resolve, timer}>`.
  - `send(guildId, actor, action): Promise<BridgeReply>`: XADD, await the reply with a 5s timeout (10s for `play`/`search`), timeout → `{ ok:false, code:"bot_unavailable" }`.
  - `getSnapshot(guildId)`, `getGuildMeta(guildId)`, `getBotGuildIds()`, `isBotOnline()`.
  - `subscribe(guildId, listener): unsubscribe` with **one** shared Redis subscriber connection, ref-counted per channel (many SSE clients → one Redis SUBSCRIBE per guild).
- Callers (server actions / route handlers in F10) must run `GuildAccessService.assertCanControl(user, guildId)` (F08) **before** `send`, and build the `actor` from the session, never from client input.

## Implementation steps

1. Write the schemas + `keys` + error codes in `packages/shared`, with round-trip tests.
   F04 already added `TrackDto`, `QueueItemDto`, `PlayerSnapshot` (`player.ts`) and `PlayerErrorCode` +
   messages (`playerErrors.ts`). Still to do: `keys`, `GuildMeta`, `PlayerEvent`, `BridgeCommand`, `BridgeReply`.
2. Bot: `RedisConnection` adapter (wraps `Bun.redis`/`RedisClient`; separate instances for blocking reads/sub/pub),
   then the publisher, directory, heartbeat and consumer. Wire them in `main.ts` with lifecycle stop hooks.
3. Board: `server/redis.ts` (node-redis clients: main, subscriber), `BridgeClient`.
4. A dev CLI `apps/bot/scripts/bridge-send.ts` that sends a command and prints the reply, for testing without the UI.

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

## Risks & gotchas

- Bun's Redis client: check that pub/sub and stream commands (`XREADGROUP`, `XAUTOCLAIM`) are supported in the installed
  version. If one isn't, fall back to `.send("XREADGROUP", [...])` (raw command), or to node-redis in the bot.
- Next dev HMR creates duplicate singletons. Always cache clients on `globalThis`.
- Serverless deploys would break this design (long-lived connections). The board must run as a long-lived Node server, which F12 does.

## Open questions

None. Sharding/multi-instance routing (commands per shard stream) is deliberately deferred.
