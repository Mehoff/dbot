import { schema } from "@hovorylka/db";
import { and, desc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  decodeCursor,
  encodeCursor,
  type HistoryEntry,
  type HistoryPage,
} from "../../features/history/model.ts";

const { playHistory } = schema;
export const HISTORY_PAGE_SIZE = 50;

type Row = typeof playHistory.$inferSelect;

/** F11: reads `play_history` (the bot writes it), newest first, keyset-paginated on `(started_at, id)`. */
export class HistoryService {
  constructor(private readonly db: NodePgDatabase<typeof schema>) {}

  async list(
    guildId: string,
    options: { cursor?: string | null; limit?: number } = {},
  ): Promise<HistoryPage> {
    const limit = Math.min(Math.max(options.limit ?? HISTORY_PAGE_SIZE, 1), 100);
    const after = options.cursor ? decodeCursor(options.cursor) : null;
    const rows = await this.db
      .select()
      .from(playHistory)
      .where(
        and(
          eq(playHistory.guildId, guildId),
          after
            ? sql`(${playHistory.startedAt}, ${playHistory.id}) < (${new Date(after.startedAt)}, ${after.id})`
            : undefined,
        ),
      )
      .orderBy(desc(playHistory.startedAt), desc(playHistory.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(toEntry),
      nextCursor:
        rows.length > limit && last
          ? encodeCursor({ startedAt: last.startedAt.getTime(), id: last.id })
          : null,
    };
  }
}

export function toEntry(row: Row): HistoryEntry {
  return {
    id: row.id,
    track: {
      source: "youtube",
      sourceId: row.sourceId,
      title: row.title,
      artists: row.artists,
      album: row.album,
      durationMs: row.durationMs,
      artworkUrl: row.artworkUrl,
    },
    requestedBy: {
      id: row.requestedById,
      name: row.requestedByName,
      avatarUrl: row.requestedByAvatarUrl,
    },
    via: row.via,
    playCount: row.playCount,
    startedAt: row.startedAt.getTime(),
    endedAt: row.endedAt?.getTime() ?? null,
    endReason: row.endReason,
  };
}
