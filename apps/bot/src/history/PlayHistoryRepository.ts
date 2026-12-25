import { type HistoryEndReason, type HistoryVia, schema } from "@hovorylka/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../core/Database.ts";
import type { QueueItem } from "../player/TrackQueue.ts";

export interface HistoryStart {
  id: string;
  guildId: string;
  item: QueueItem;
  via: HistoryVia;
  startedAt: Date;
}

/** The writes the recorder needs (Postgres here, a fake in tests). */
export interface PlayHistoryStore {
  insert(start: HistoryStart): Promise<void>;
  finish(id: string, reason: HistoryEndReason, endedAt: Date): Promise<void>;
  /** F19: the row's track started again right after it finished → +1 play, open again. */
  repeat(id: string): Promise<void>;
  /** Rows a crash left open → `interrupted`. Returns how many. */
  closeOpen(endedAt: Date): Promise<number>;
}

const { playHistory } = schema;

/** F11: the bot is the only writer of `play_history`. */
export class PlayHistoryRepository implements PlayHistoryStore {
  constructor(private readonly db: Database) {}

  async insert({ id, guildId, item, via, startedAt }: HistoryStart): Promise<void> {
    const { track, requestedBy } = item;
    await this.db.insert(playHistory).values({
      id,
      guildId,
      source: track.source,
      sourceId: track.sourceId,
      title: track.title,
      artists: [...track.artists],
      album: track.album ?? null,
      durationMs: track.durationMs,
      artworkUrl: track.artworkUrl ?? null,
      requestedById: requestedBy.userId,
      requestedByName: requestedBy.displayName,
      requestedByAvatarUrl: requestedBy.avatarUrl ?? null,
      via,
      startedAt,
    });
  }

  async finish(id: string, reason: HistoryEndReason, endedAt: Date): Promise<void> {
    await this.db
      .update(playHistory)
      .set({ endedAt, endReason: reason })
      .where(and(eq(playHistory.id, id), isNull(playHistory.endedAt)));
  }

  async repeat(id: string): Promise<void> {
    await this.db
      .update(playHistory)
      .set({ playCount: sql`${playHistory.playCount} + 1`, endedAt: null, endReason: null })
      .where(eq(playHistory.id, id));
  }

  async closeOpen(endedAt: Date): Promise<number> {
    const closed = await this.db
      .update(playHistory)
      .set({ endedAt, endReason: "interrupted" })
      .where(isNull(playHistory.endedAt))
      .returning({ id: playHistory.id });
    return closed.length;
  }
}
