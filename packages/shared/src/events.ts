import { z } from "zod";
import { SnowflakeSchema } from "./actor.ts";
import { EpochMsSchema, PlayerSnapshotSchema } from "./player.ts";
import { BRIDGE_PROTOCOL_VERSION } from "./protocol.ts";

/** One-off things worth telling the dashboard that a snapshot alone doesn't explain. */
export const NOTICE_CODES = ["left_idle", "left_alone", "disconnected", "rejoin_failed"] as const;
export type NoticeCode = (typeof NOTICE_CODES)[number];

export const NOTICE_LEVELS = ["info", "error"] as const;
export type NoticeLevel = (typeof NOTICE_LEVELS)[number];

/** The one place notice text lives, next to `PLAYER_ERROR_MESSAGES`. */
export const NOTICE_MESSAGES: Record<NoticeCode, string> = {
  left_idle: "Left the voice channel after a while with nothing playing. The queue is kept.",
  left_alone: "Left the voice channel because nobody was listening. The queue is kept.",
  disconnected: "The bot was disconnected from the voice channel. The queue is kept.",
  rejoin_failed: "Couldn't rejoin the voice channel after a restart. The queue is kept.",
};

export const PlayerEventSchema = z.discriminatedUnion("type", [
  z.object({
    v: z.literal(BRIDGE_PROTOCOL_VERSION),
    type: z.literal("snapshot"),
    snapshot: PlayerSnapshotSchema,
  }),
  z.object({
    v: z.literal(BRIDGE_PROTOCOL_VERSION),
    type: z.literal("notice"),
    guildId: SnowflakeSchema,
    level: z.enum(NOTICE_LEVELS),
    code: z.enum(NOTICE_CODES),
    message: z.string(),
    at: EpochMsSchema,
  }),
]);
export type PlayerEvent = z.infer<typeof PlayerEventSchema>;
