import {
  GuildMetaSchema,
  NOTICE_CODES,
  NOTICE_LEVELS,
  PlayerSnapshotSchema,
} from "@hovorylka/shared";
import { z } from "zod";

/**
 * What the player SSE route (`/api/guilds/[guildId]/events`) sends. `event:` is the `type`, and
 * `data:` is the whole JSON object.
 */
export const StreamEventSchema = z.discriminatedUnion("type", [
  /** First event of every connection: the full state, plus the server clock for position math. */
  z.object({
    type: z.literal("hello"),
    serverNow: z.number(),
    snapshot: PlayerSnapshotSchema.nullable(),
    meta: GuildMetaSchema.nullable(),
    botOnline: z.boolean(),
  }),
  z.object({ type: z.literal("snapshot"), snapshot: PlayerSnapshotSchema }),
  z.object({
    type: z.literal("notice"),
    level: z.enum(NOTICE_LEVELS),
    code: z.enum(NOTICE_CODES),
    message: z.string(),
    at: z.number(),
  }),
  z.object({ type: z.literal("meta"), meta: GuildMetaSchema }),
  /** Bot came up or went down (heartbeat key), checked every few seconds. */
  z.object({ type: z.literal("status"), botOnline: z.boolean() }),
]);
export type StreamEvent = z.infer<typeof StreamEventSchema>;
export const STREAM_EVENT_TYPES = ["hello", "snapshot", "notice", "meta", "status"] as const;
