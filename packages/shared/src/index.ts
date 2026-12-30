/**
 * @hovorylka/shared: the bot <-> board contract.
 *
 * Must stay runtime-agnostic (no Bun- or Node-only APIs): it is imported by the bot (Bun)
 * and by the board (Next.js on Node).
 */
export {
  ACTOR_ORIGINS,
  type Actor,
  type ActorOrigin,
  ActorSchema,
  SnowflakeSchema,
} from "./actor.ts";
export {
  BRIDGE_ERROR_CODES,
  BRIDGE_ERROR_MESSAGES,
  BRIDGE_RESULT_SCHEMAS,
  type BridgeAction,
  BridgeActionSchema,
  type BridgeActionType,
  type BridgeCommand,
  BridgeCommandSchema,
  type BridgeErrorCode,
  type BridgeReply,
  BridgeReplySchema,
  type BridgeResults,
  COMMAND_STREAM_FIELD,
  COMMAND_STREAM_MAX_LEN,
  COMMAND_TTL_MS,
  ENQUEUE_POSITIONS,
  MAX_SEARCH_LIMIT,
} from "./commands.ts";
export {
  NOTICE_CODES,
  NOTICE_LEVELS,
  NOTICE_MESSAGES,
  type NoticeCode,
  type NoticeLevel,
  type PlayerEvent,
  PlayerEventSchema,
} from "./events.ts";
export {
  type BotHeartbeat,
  BotHeartbeatSchema,
  type GuildMeta,
  GuildMetaSchema,
  type UserGuild,
  UserGuildSchema,
  type VoiceChannelDto,
  VoiceChannelDtoSchema,
} from "./guild.ts";
export { keys } from "./keys.ts";
export {
  EpochMsSchema,
  LOOP_MODES,
  type LoopMode,
  MAX_VOLUME,
  PAUSED_REASONS,
  type PausedReason,
  PLAYER_STATUSES,
  type PlayerSnapshot,
  PlayerSnapshotSchema,
  type PlayerStatus,
  type QueueItemDto,
  QueueItemDtoSchema,
  type TrackDto,
  TrackDtoSchema,
} from "./player.ts";
export {
  PLAYER_ERROR_CODES,
  PLAYER_ERROR_MESSAGES,
  type PlayerErrorCode,
  UNAVAILABLE_REASONS,
  type UnavailableReason,
} from "./playerErrors.ts";
export { BRIDGE_PROTOCOL_VERSION, type BridgeProtocolVersion } from "./protocol.ts";
export { songKey } from "./songKey.ts";
export {
  parseYouTubeUrl,
  URL_SHAPES,
  type UrlShape,
  type YouTubeUrl,
  youTubeUrlShape,
} from "./youtubeUrl.ts";
