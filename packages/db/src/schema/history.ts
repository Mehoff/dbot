import { desc, sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** How a history row's track got there. `autoplay`: picked by the bot (F22). `restore`: resumed after a restart (F05). */
export const HISTORY_VIA = ["discord", "dashboard", "autoplay", "restore"] as const;
export type HistoryVia = (typeof HISTORY_VIA)[number];

/** `interrupted`: the bot left voice, or a crash left the row open (closed on the next boot). */
export const HISTORY_END_REASONS = [
  "finished",
  "skipped",
  "stopped",
  "error",
  "interrupted",
] as const;
export type HistoryEndReason = (typeof HISTORY_END_REASONS)[number];

/**
 * F11: one row per playback start, written only by the bot, read by the board. F19: a track that
 * repeats back to back (loop=track) stays one row and counts its plays.
 */
export const playHistory = pgTable(
  "play_history",
  {
    /** uuid v7 from the bot (time-ordered). */
    id: uuid("id").primaryKey(),
    guildId: text("guild_id").notNull(),
    source: text("source").notNull(),
    sourceId: text("source_id").notNull(),
    title: text("title").notNull(),
    artists: text("artists").array().notNull(),
    album: text("album"),
    durationMs: integer("duration_ms"),
    artworkUrl: text("artwork_url"),
    /** Discord user id (joins with `user.discord_id`). */
    requestedById: text("requested_by_id").notNull(),
    /** Display name at the time. */
    requestedByName: text("requested_by_name").notNull(),
    requestedByAvatarUrl: text("requested_by_avatar_url"),
    via: text("via", { enum: HISTORY_VIA }).notNull(),
    /** Back-to-back plays of this queue item (F19); 1 for a track that played once. */
    playCount: integer("play_count").notNull().default(1),
    /** The first play. `ended_at` / `end_reason` describe the latest one. */
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    endReason: text("end_reason", { enum: HISTORY_END_REASONS }),
  },
  (table) => [
    index("play_history_guild_started_idx").on(
      table.guildId,
      desc(table.startedAt),
      desc(table.id),
    ),
    index("play_history_guild_track_idx").on(table.guildId, table.source, table.sourceId),
    index("play_history_open_idx").on(table.endedAt).where(sql`${table.endedAt} is null`),
  ],
);
