import { z } from "zod";
import { ActorSchema, SnowflakeSchema } from "./actor.ts";
import { PLAYER_ERROR_CODES } from "./playerErrors.ts";
import { BRIDGE_PROTOCOL_VERSION } from "./protocol.ts";

export const PLAYER_STATUSES = ["idle", "connecting", "connected", "playing", "paused"] as const;
/** `connected` = in voice with nothing playing. */
export type PlayerStatus = (typeof PLAYER_STATUSES)[number];

export const LOOP_MODES = ["off", "track", "queue"] as const;
export type LoopMode = (typeof LOOP_MODES)[number];

export const PAUSED_REASONS = ["user", "alone"] as const;
export type PausedReason = (typeof PAUSED_REASONS)[number];

export const MAX_VOLUME = 150;

export const EpochMsSchema = z.number().int().nonnegative();

/** Mirrors the bot's `Track`. Never carries a stream URL. */
export const TrackDtoSchema = z.object({
  source: z.enum(["youtube"]),
  sourceId: z.string().min(1),
  title: z.string(),
  artists: z.array(z.string()),
  album: z.string().optional(),
  /** null for live streams. */
  durationMs: z.number().int().nonnegative().nullable(),
  artworkUrl: z.url().optional(),
  url: z.url(),
  isLive: z.boolean(),
});
export type TrackDto = z.infer<typeof TrackDtoSchema>;

export const QueueItemDtoSchema = z.object({
  /** uuid v7, stable across queue edits: operations target items by id, not index. */
  id: z.uuid(),
  track: TrackDtoSchema,
  requestedBy: ActorSchema,
  addedAt: EpochMsSchema,
});
export type QueueItemDto = z.infer<typeof QueueItemDtoSchema>;

export const PlayerSnapshotSchema = z.object({
  v: z.literal(BRIDGE_PROTOCOL_VERSION),
  guildId: SnowflakeSchema,
  /** +1 on every state change, so clients can drop stale snapshots. */
  version: z.number().int().nonnegative(),
  updatedAt: EpochMsSchema,
  status: z.enum(PLAYER_STATUSES),
  voiceChannelId: SnowflakeSchema.nullable(),
  /** Where the last Discord `/play` came from (the Now Playing panel goes there). */
  textChannelId: SnowflakeSchema.nullable(),
  current: QueueItemDtoSchema.nullable(),
  /**
   * When `current` last started playing (F19: a repeat of the same item restarts it). null until
   * its stream starts, and in snapshots stored before this field.
   */
  currentStartedAt: EpochMsSchema.nullable().default(null),
  /** Position at `positionUpdatedAt`. Clients interpolate while `status === "playing"`. */
  positionMs: z.number().int().nonnegative(),
  positionUpdatedAt: EpochMsSchema,
  queue: z.array(QueueItemDtoSchema),
  /**
   * Where the queue head resumes once it plays (it was interrupted by a leave). null: from the start.
   * Defaults to null so snapshots stored before this field still parse.
   */
  resumeAtMs: z.number().int().nonnegative().nullable().default(null),
  loop: z.enum(LOOP_MODES),
  /** F22: continue with similar songs. Defaults to false so older stored snapshots still parse. */
  autoplay: z.boolean().default(false),
  volume: z.number().int().min(0).max(MAX_VOLUME),
  pausedReason: z.enum(PAUSED_REASONS).nullable(),
  lastError: z
    .object({ code: z.enum(PLAYER_ERROR_CODES), message: z.string(), at: EpochMsSchema })
    .nullable(),
});
export type PlayerSnapshot = z.infer<typeof PlayerSnapshotSchema>;
