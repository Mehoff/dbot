import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { schema } from "@hovorylka/db";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { createDatabase, type Database } from "../core/Database.ts";
import { newId } from "../core/ids.ts";
import type { QueueItem } from "../player/TrackQueue.ts";
import { PlayHistoryRepository } from "./PlayHistoryRepository.ts";

/**
 * Integration: needs a throwaway Postgres (`bun run dev:infra`) and
 * `TEST_DATABASE_URL=postgres://hovorylka:hovorylka@localhost:5432/hovorylka`. Skipped otherwise.
 */
const url = process.env.TEST_DATABASE_URL;
const GUILD = `9${Date.now()}`.padEnd(18, "0");

const item: QueueItem = {
  id: "item-1",
  track: {
    source: "youtube",
    sourceId: "dQw4w9WgXcQ",
    title: "Never Gonna Give You Up",
    artists: ["Rick Astley"],
    durationMs: 213_000,
    url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    isLive: false,
  },
  requestedBy: { userId: "123456789012345678", displayName: "Illia", origin: "dashboard" },
  addedAt: 0,
};

describe.skipIf(!url)("PlayHistoryRepository (Postgres)", () => {
  let db: Database;
  let repo: PlayHistoryRepository;

  beforeAll(async () => {
    db = createDatabase(url ?? "");
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../packages/db/migrations", import.meta.url),
      ),
    });
    repo = new PlayHistoryRepository(db);
  });

  afterAll(async () => {
    await db?.delete(schema.playHistory).where(eq(schema.playHistory.guildId, GUILD));
    await db?.$client.close();
  });

  test("insert, finish once, and close what a crash left open", async () => {
    const finished = newId();
    const open = newId();
    await repo.insert({
      id: finished,
      guildId: GUILD,
      item,
      via: "dashboard",
      startedAt: new Date(),
    });
    await repo.insert({ id: open, guildId: GUILD, item, via: "restore", startedAt: new Date() });
    await repo.finish(finished, "skipped", new Date());
    // A second finish never overwrites the first.
    await repo.finish(finished, "error", new Date());
    expect(await repo.closeOpen(new Date())).toBeGreaterThanOrEqual(1);

    const rows = await db
      .select()
      .from(schema.playHistory)
      .where(eq(schema.playHistory.guildId, GUILD));
    const byId = new Map(rows.map((row) => [row.id, row]));
    expect(byId.get(finished)).toMatchObject({
      endReason: "skipped",
      via: "dashboard",
      artists: ["Rick Astley"],
    });
    expect(byId.get(open)).toMatchObject({ endReason: "interrupted", via: "restore" });
  });

  test("repeat adds a play and reopens the row until the next finish", async () => {
    const id = newId();
    await repo.insert({ id, guildId: GUILD, item, via: "discord", startedAt: new Date() });
    await repo.finish(id, "finished", new Date());
    await repo.repeat(id);
    const [reopened] = await db
      .select()
      .from(schema.playHistory)
      .where(eq(schema.playHistory.id, id));
    expect(reopened).toMatchObject({ playCount: 2, endedAt: null, endReason: null });

    await repo.finish(id, "skipped", new Date());
    const [done] = await db.select().from(schema.playHistory).where(eq(schema.playHistory.id, id));
    expect(done).toMatchObject({ playCount: 2, endReason: "skipped" });
  });
});
