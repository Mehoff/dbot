/**
 * Redis key builders. Every Redis key in the workspace is built here, never as a literal
 * at the call site.
 */
const PREFIX = "hovorylka";

export const keys = {
  /** STRING, JSON `PlayerSnapshot`: the latest state, read by the board and restored by F05. */
  player: (guildId: string) => `${PREFIX}:guild:${guildId}:player`,
  /** PUBSUB channel of `PlayerEvent`s for one guild. */
  playerEvents: (guildId: string) => `${PREFIX}:guild:${guildId}:events`,
  /** STRING, JSON `GuildMeta`. */
  guildMeta: (guildId: string) => `${PREFIX}:guild:${guildId}:meta`,
  /** STRING, JSON `{ channelId, messageId }` of the guild's Discord Now Playing panel (bot-only, F07). */
  panel: (guildId: string) => `${PREFIX}:guild:${guildId}:panel`,
  /** SET of the guild ids the bot is in. */
  botGuilds: () => `${PREFIX}:bot:guilds`,
  /** STRING, JSON `BotHeartbeat`, with a TTL: missing means the bot is down. */
  botHeartbeat: () => `${PREFIX}:bot:heartbeat`,
  /** SET of guild ids with a stored `player` snapshot (F05 restores these on boot). */
  activePlayers: () => `${PREFIX}:bot:active-players`,
  /** STRING, JSON `WarpResetState`: the last WARP reset and when the next is allowed (bot-only, F17). */
  warpReset: () => `${PREFIX}:bot:warp-reset`,
  /** STREAM of `BridgeCommand`s, read by the bot's consumer group. */
  commands: () => `${PREFIX}:commands`,
  /** PUBSUB channel of `BridgeReply`s for one board instance (or CLI run). */
  replies: (instanceId: string) => `${PREFIX}:replies:${instanceId}`,
  /** STRING, JSON `UserGuild[]`: one dashboard user's Discord guilds (`/users/@me/guilds`), TTL 120s (board, F08). */
  userGuilds: (userId: string) => `${PREFIX}:cache:user-guilds:${userId}`,
  /** Better Auth `secondaryStorage` entries (sessions, rate limits), board-only (F08). */
  auth: (key: string) => `${PREFIX}:auth:${key}`,
  /** Cached search results for one (source, query, limit). `hash` is computed by the caller. */
  searchCache: (hash: string) => `${PREFIX}:cache:search:${hash}`,
  /** STRING, JSON: songs similar to one track, TTL 2h, shared by all guilds (bot-only, F21). */
  relatedCache: (source: string, sourceId: string) =>
    `${PREFIX}:cache:related:${source}:${sourceId}`,
} as const;
