import { schema } from "@hovorylka/db";
import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { decodeCursor, encodeCursor } from "../../features/history/model.ts";
import {
  type LogEntry,
  type LogFilter,
  type LogPage,
  PROBLEMS,
} from "../../features/logs/model.ts";

const { botEvents } = schema;
const PAGE_SIZE = 50;

/** Without `details`: it's for the operator only (server addresses). */
const COLUMNS = {
  id: botEvents.id,
  guildId: botEvents.guildId,
  type: botEvents.type,
  level: botEvents.level,
  code: botEvents.code,
  message: botEvents.message,
  source: botEvents.source,
  sourceId: botEvents.sourceId,
  title: botEvents.title,
  createdAt: botEvents.createdAt,
};
type Row = Pick<typeof botEvents.$inferSelect, keyof typeof COLUMNS>;

/**
 * F18: reads `bot_events` (the bot writes it): the guild's own events plus those that concern every
 * guild. Newest first, keyset-paginated on `(created_at, id)`.
 */
export class LogService {
  constructor(private readonly db: NodePgDatabase<typeof schema>) {}

  async list(
    guildId: string,
    options: { cursor?: string | null; type?: LogFilter | null; limit?: number } = {},
  ): Promise<LogPage> {
    const limit = options.limit ?? PAGE_SIZE;
    const after = options.cursor ? decodeCursor(options.cursor) : null;
    const rows = await this.db
      .select(COLUMNS)
      .from(botEvents)
      .where(
        and(
          or(eq(botEvents.guildId, guildId), isNull(botEvents.guildId)),
          options.type === PROBLEMS
            ? ne(botEvents.level, "info")
            : options.type
              ? eq(botEvents.type, options.type)
              : undefined,
          after
            ? sql`(${botEvents.createdAt}, ${botEvents.id}) < (${new Date(after.startedAt)}, ${after.id})`
            : undefined,
        ),
      )
      .orderBy(desc(botEvents.createdAt), desc(botEvents.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      entries: page.map(toEntry),
      nextCursor:
        rows.length > limit && last
          ? // The history cursor: here `startedAt` is the event's time.
            encodeCursor({ startedAt: last.createdAt.getTime(), id: last.id })
          : null,
    };
  }
}

function toEntry({ guildId, source, sourceId, title, createdAt, ...row }: Row): LogEntry {
  return {
    ...row,
    track: source && sourceId && title ? { source, sourceId, title } : null,
    everyGuild: guildId === null,
    createdAt: createdAt.getTime(),
  };
}
