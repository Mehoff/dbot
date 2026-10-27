/**
 * @hovorylka/shared: the bot <-> board contract.
 *
 * Must stay runtime-agnostic (no Bun- or Node-only APIs): it is imported by the bot (Bun)
 * and by the board (Next.js on Node). The rest of the bridge schemas land here in F06.
 */
export { type Actor, ActorSchema, SnowflakeSchema } from "./actor.ts";
export { keys } from "./keys.ts";
export {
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
