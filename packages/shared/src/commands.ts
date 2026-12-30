import { z } from "zod";
import { ActorSchema, SnowflakeSchema } from "./actor.ts";
import {
  EpochMsSchema,
  LOOP_MODES,
  MAX_VOLUME,
  QueueItemDtoSchema,
  TrackDtoSchema,
} from "./player.ts";
import { PLAYER_ERROR_CODES, PLAYER_ERROR_MESSAGES } from "./playerErrors.ts";
import { BRIDGE_PROTOCOL_VERSION } from "./protocol.ts";

/** How long a command stays valid. The bot drops older ones, so a skip sent while it was down doesn't run late. */
export const COMMAND_TTL_MS = 10_000;

/** The one field of a command stream entry: the JSON `BridgeCommand`. */
export const COMMAND_STREAM_FIELD = "command";

/** Approximate MAXLEN for XADD to `keys.commands()`: old entries are trimmed, never pending ones in practice. */
export const COMMAND_STREAM_MAX_LEN = 10_000;

export const MAX_SEARCH_LIMIT = 25;

export const ENQUEUE_POSITIONS = ["end", "next"] as const;

const ItemIdSchema = z.uuid();

export const BridgeActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("play"),
    input: z.union([
      z.object({ query: z.string().trim().min(1) }),
      z.object({ track: TrackDtoSchema.pick({ source: true, sourceId: true }) }),
    ]),
    /** The dashboard's channel picker. Otherwise the bot's channel, then the actor's. */
    voiceChannelId: SnowflakeSchema.optional(),
    position: z.enum(ENQUEUE_POSITIONS).optional(),
    /** For a URL with a playlist: true = the whole list, false = just the video (a bare playlist link: its first track). Unset: the video for `watch?v=X&list=Y`, the list for `playlist?list=Y`. */
    playlist: z.boolean().optional(),
  }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
  z.object({ type: z.literal("skip") }),
  z.object({ type: z.literal("stop") }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("join"), voiceChannelId: SnowflakeSchema }),
  // Range checks stay in PlayerController, so the reply carries its error code and message.
  z.object({ type: z.literal("setVolume"), volume: z.number() }),
  z.object({ type: z.literal("setLoop"), mode: z.enum(LOOP_MODES) }),
  z.object({ type: z.literal("setAutoplay"), enabled: z.boolean() }),
  z.object({ type: z.literal("queueRemove"), itemId: ItemIdSchema }),
  z.object({
    type: z.literal("queueMove"),
    itemId: ItemIdSchema,
    toIndex: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal("queueShuffle") }),
  z.object({ type: z.literal("queueClear") }),
  z.object({
    type: z.literal("search"),
    query: z.string().trim().min(1),
    limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT),
  }),
  /** Songs similar to a track (F21). */
  z.object({
    type: z.literal("related"),
    track: TrackDtoSchema.pick({ source: true, sourceId: true }),
  }),
]);
export type BridgeAction = z.infer<typeof BridgeActionSchema>;
export type BridgeActionType = BridgeAction["type"];

export const BridgeCommandSchema = z.object({
  v: z.literal(BRIDGE_PROTOCOL_VERSION),
  id: z.uuid(),
  guildId: SnowflakeSchema,
  /** Built from the session (board) or the CLI, never from client input. */
  actor: ActorSchema,
  issuedAt: EpochMsSchema,
  /** `issuedAt + COMMAND_TTL_MS`. */
  expiresAt: EpochMsSchema,
  /** Instance id: the reply goes to `keys.replies(replyTo)`. */
  replyTo: z.string().min(1),
  action: BridgeActionSchema,
});
export type BridgeCommand = z.infer<typeof BridgeCommandSchema>;

/** `ok: true` data per action. Actions missing here reply without data. */
export const BRIDGE_RESULT_SCHEMAS = {
  play: z.object({
    /** How many items were added (a playlist adds many). */
    added: z.number().int().positive(),
    first: QueueItemDtoSchema,
    /** What started playing because of this, if anything. */
    started: QueueItemDtoSchema.nullable(),
    /** 1-based queue position of the first added item still queued, or null when none is. */
    position: z.number().int().positive().nullable(),
  }),
  skip: z.object({ skipped: QueueItemDtoSchema, next: QueueItemDtoSchema.nullable() }),
  stop: z.object({ cleared: z.number().int().nonnegative() }),
  setVolume: z.object({ volume: z.number().int().min(0).max(MAX_VOLUME) }),
  setLoop: z.object({ mode: z.enum(LOOP_MODES) }),
  setAutoplay: z.object({ enabled: z.boolean() }),
  search: z.object({ tracks: z.array(TrackDtoSchema) }),
  related: z.object({ tracks: z.array(TrackDtoSchema) }),
} satisfies Partial<Record<BridgeActionType, z.ZodType>>;
export type BridgeResults = {
  [K in keyof typeof BRIDGE_RESULT_SCHEMAS]: z.infer<(typeof BRIDGE_RESULT_SCHEMAS)[K]>;
};

const BRIDGE_ONLY_ERROR_CODES = [
  /** The command reached the bot after `expiresAt` and was dropped. */
  "expired",
  /** The command didn't match the schema. */
  "invalid",
  "forbidden",
  /** The bot hit an unexpected error running it (logged on the bot side). */
  "internal",
  /** Set by the sender when no reply came in time. The bot never sends it. */
  "bot_unavailable",
] as const;

export const BRIDGE_ERROR_CODES = [...PLAYER_ERROR_CODES, ...BRIDGE_ONLY_ERROR_CODES] as const;
export type BridgeErrorCode = (typeof BRIDGE_ERROR_CODES)[number];

export const BRIDGE_ERROR_MESSAGES: Record<BridgeErrorCode, string> = {
  ...PLAYER_ERROR_MESSAGES,
  expired: "The bot got that too late, so it was skipped. Try again.",
  invalid: "The bot didn't understand that request.",
  forbidden: "You can't control the bot in this server.",
  internal: "Something went wrong in the bot. Try again.",
  bot_unavailable: "The bot isn't responding right now. Try again in a moment.",
};

export const BridgeReplySchema = z.discriminatedUnion("ok", [
  z.object({
    v: z.literal(BRIDGE_PROTOCOL_VERSION),
    commandId: z.string(),
    ok: z.literal(true),
    /** Shaped by `BRIDGE_RESULT_SCHEMAS[action.type]`, absent for the other actions. */
    data: z.unknown().optional(),
  }),
  z.object({
    v: z.literal(BRIDGE_PROTOCOL_VERSION),
    commandId: z.string(),
    ok: z.literal(false),
    error: z.object({ code: z.enum(BRIDGE_ERROR_CODES), message: z.string() }),
  }),
]);
export type BridgeReply = z.infer<typeof BridgeReplySchema>;
