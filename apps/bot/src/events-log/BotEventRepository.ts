import { type BotEventLevel, type BotEventType, schema } from "@hovorylka/db";
import { lt } from "drizzle-orm";
import type { Database } from "../core/Database.ts";
import type { Track } from "../music/Track.ts";

export interface BotEvent {
  /** null: concerns every guild. */
  guildId: string | null;
  type: BotEventType;
  level: BotEventLevel;
  code: string | null;
  /** Technical text. The recorder sanitizes it. */
  message: string | null;
  track?: Track;
  /** Never shown in the dashboard. */
  details?: Record<string, unknown>;
}

export interface StoredBotEvent extends BotEvent {
  id: string;
  createdAt: Date;
}

/** The writes the recorder needs (Postgres here, a fake in tests). */
export interface BotEventStore {
  insert(event: StoredBotEvent): Promise<void>;
  /** Returns how many rows it deleted. */
  deleteOlderThan(date: Date): Promise<number>;
}

const { botEvents } = schema;

/** F18: the bot is the only writer of `bot_events`. */
export class BotEventRepository implements BotEventStore {
  constructor(private readonly db: Database) {}

  async insert({ track, details, ...event }: StoredBotEvent): Promise<void> {
    await this.db.insert(botEvents).values({
      ...event,
      source: track?.source ?? null,
      sourceId: track?.sourceId ?? null,
      title: track?.title ?? null,
      details: details ?? null,
    });
  }

  async deleteOlderThan(date: Date): Promise<number> {
    const deleted = await this.db
      .delete(botEvents)
      .where(lt(botEvents.createdAt, date))
      .returning({ id: botEvents.id });
    return deleted.length;
  }
}
