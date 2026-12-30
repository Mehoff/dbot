import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { schema } from "@hovorylka/db";
import { inArray } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { LogService } from "./LogService.ts";

/**
 * Integration: needs a throwaway Postgres (`bun run dev:infra`) and
 * `TEST_DATABASE_URL=postgres://hovorylka:hovorylka@localhost:5432/hovorylka`. Skipped otherwise.
 */
const url = process.env.TEST_DATABASE_URL;
const A = `8${Date.now()}`.padEnd(18, "0");
const B = `7${Date.now()}`.padEnd(18, "0");

describe.skipIf(!url)("LogService (Postgres)", () => {
  let db: NodePgDatabase<typeof schema>;
  let service: LogService;
  const ids: string[] = [];

  // In the future, so leftovers in the database can't be newer.
  const base = Date.now() + 60_000;
  const add = async (
    guildId: string | null,
    n: number,
    title: string | null,
    level: "info" | "warn" = "warn",
  ) => {
    const id = randomUUID();
    ids.push(id);
    await db.insert(schema.botEvents).values({
      id,
      guildId,
      type: guildId ? "track_failed" : "warp_reset",
      level,
      code: "bot_check",
      ...(title ? { source: "youtube", sourceId: "x", title } : {}),
      details: { ip: "172.18.0.5" },
      createdAt: new Date(base + n),
    });
    return id;
  };

  beforeAll(async () => {
    db = drizzle(url ?? "", { schema });
    await migrate(db, {
      migrationsFolder: fileURLToPath(
        new URL("../../../../../packages/db/migrations", import.meta.url),
      ),
    });
    service = new LogService(db);
  });

  afterAll(async () => {
    if (ids.length) await db.delete(schema.botEvents).where(inArray(schema.botEvents.id, ids));
  });

  test("shows a guild its own and the global events, paged, filtered and without details", async () => {
    const a1 = await add(A, 1, "A1");
    const b1 = await add(B, 2, "B1");
    const global = await add(null, 3, null);
    const a2 = await add(A, 3, "A2");

    const first = await service.list(A, { limit: 2 });
    const second = await service.list(A, { limit: 1, cursor: first.nextCursor });
    expect(new Set(first.entries.map((e) => e.id))).toEqual(new Set([global, a2]));
    expect(second.entries.map((e) => e.id)).toEqual([a1]);
    expect(JSON.stringify([first, second])).not.toContain("172.18.0.5");
    expect(first.entries.find((e) => e.id === global)).toMatchObject({
      everyGuild: true,
      track: null,
    });

    const info = await add(A, 4, "A3", "info");
    const problems = await service.list(A, { type: "problems", limit: 3 });
    expect(problems.entries.map((e) => e.id)).not.toContain(info);
    expect(problems.entries).toHaveLength(3);

    const failed = await service.list(A, { type: "track_failed" });
    expect(failed.entries.map((e) => e.id)).toEqual([info, a2, a1]);
    const other = await service.list(B, { type: "track_failed" });
    expect(other.entries.map((e) => e.id)).toEqual([b1]);
  });
});
