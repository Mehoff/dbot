import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { schema } from "@hovorylka/db";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { createDatabase, type Database } from "../core/Database.ts";
import { newId } from "../core/ids.ts";
import { track } from "../player/__fixtures__/fakes.ts";
import { BotEventRepository } from "./BotEventRepository.ts";

/** Integration: needs `TEST_DATABASE_URL`, see `PlayHistoryRepository.test.ts`. Skipped otherwise. */
const url = process.env.TEST_DATABASE_URL;
const GUILD = `6${Date.now()}`.padEnd(18, "0");

describe.skipIf(!url)("BotEventRepository (Postgres)", () => {
  let db: Database;
  let repo: BotEventRepository;

  beforeAll(async () => {
    db = createDatabase(url ?? "");
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../packages/db/migrations", import.meta.url),
      ),
    });
    repo = new BotEventRepository(db);
  });

  afterAll(async () => {
    await db?.delete(schema.botEvents).where(eq(schema.botEvents.guildId, GUILD));
    await db?.$client.close();
  });

  test("stores an event and deletes only the expired ones", async () => {
    const event = { guildId: GUILD, type: "track_failed", level: "warn", code: "unknown" } as const;
    const details = { ip: "172.18.0.5", tries: 2 };
    // Older than anything a real bot wrote, so the cleanup can't reach other rows.
    const old = new Date("2000-01-01T00:00:00Z");
    await repo.insert({ ...event, id: newId(), message: "old", createdAt: old });
    await repo.insert({
      ...event,
      id: newId(),
      message: "new",
      track: track("t1"),
      details,
      createdAt: new Date(),
    });
    expect(await repo.deleteOlderThan(new Date("2000-01-02T00:00:00Z"))).toBe(1);

    const rows = await db
      .select()
      .from(schema.botEvents)
      .where(eq(schema.botEvents.guildId, GUILD));
    expect(rows).toMatchObject([
      { message: "new", source: "youtube", sourceId: "t1", title: "t1", details },
    ]);
  });
});
