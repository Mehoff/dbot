import { describe, expect, test } from "bun:test";
import { BotHeartbeatSchema, keys } from "@hovorylka/shared";
import pino from "pino";
import { FakeRedis } from "./__fixtures__/FakeRedis.ts";
import { BotHeartbeat } from "./BotHeartbeat.ts";

describe("BotHeartbeat", () => {
  test("writes a heartbeat with a TTL on start", async () => {
    const redis = new FakeRedis();
    const heartbeat = new BotHeartbeat(
      redis,
      { version: "1.2.3", now: () => 7_000 },
      pino({ level: "silent" }),
    );
    await heartbeat.start();
    await heartbeat.stop();

    expect(redis.ttls.get(keys.botHeartbeat())).toBe(15);
  });

  test("keeps beating until stopped, then removes the key", async () => {
    const redis = new FakeRedis();
    let now = 1_000;
    const heartbeat = new BotHeartbeat(
      redis,
      { version: "1.2.3", now: () => now, intervalMs: 5 },
      pino({ level: "silent" }),
    );
    await heartbeat.start();
    now = 2_000;
    await new Promise((resolve) => setTimeout(resolve, 20));

    const beat = BotHeartbeatSchema.parse(JSON.parse(redis.values.get(keys.botHeartbeat()) ?? ""));
    expect(beat).toEqual({ v: 1, startedAt: 1_000, at: 2_000, version: "1.2.3" });

    await heartbeat.stop();
    expect(redis.values.has(keys.botHeartbeat())).toBe(false);
  });
});
