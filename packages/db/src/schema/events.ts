import { desc } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const BOT_EVENT_TYPES = [
  "track_failed",
  "playback_stopped",
  "voice_failed",
  /** The bot left voice; `code` says why (`LeaveReason`). */
  "voice_left",
  /** The audio broke off mid-track and the bot tried again from there. */
  "stream_interrupted",
  /** One way to get the audio failed, the next one worked. */
  "stream_fallback",
  /** A search or a link lookup failed, so there was no track yet. */
  "youtube_failed",
  "warp_reset",
  "autoplay_ended",
  "bot_started",
] as const;
export type BotEventType = (typeof BOT_EVENT_TYPES)[number];

export const BOT_EVENT_LEVELS = ["info", "warn", "error"] as const;
export type BotEventLevel = (typeof BOT_EVENT_LEVELS)[number];

/** The `code` of a `warp_reset` event (F17). `failed`: WARP or the check itself didn't work. `postponed`: blocked, but too soon after the last one. */
export const WARP_RESET_OUTCOMES = ["ok", "still_blocked", "failed", "postponed"] as const;
export type WarpResetOutcome = (typeof WARP_RESET_OUTCOMES)[number];

/** F18: what went wrong, and what explains it (resets, restarts, leaving), written only by the bot, read by the board. Kept for 30 days. */
export const botEvents = pgTable(
  "bot_events",
  {
    /** uuid v7 from the bot (time-ordered). */
    id: uuid("id").primaryKey(),
    /** null: concerns every guild. */
    guildId: text("guild_id"),
    type: text("type", { enum: BOT_EVENT_TYPES }).notNull(),
    level: text("level", { enum: BOT_EVENT_LEVELS }).notNull(),
    /** A `PlayerErrorCode`, the outcome of a WARP reset, or a type's own code. */
    code: text("code"),
    /** Technical text. Every guild member can read it, so the bot removes URLs and addresses first. */
    message: text("message"),
    source: text("source"),
    sourceId: text("source_id"),
    title: text("title"),
    /** For the operator only: the board must never select it. */
    details: jsonb("details").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bot_events_guild_created_idx").on(table.guildId, desc(table.createdAt), desc(table.id)),
    index("bot_events_created_idx").on(table.createdAt),
  ],
);
