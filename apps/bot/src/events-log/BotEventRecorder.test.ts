import { describe, expect, test } from "bun:test";
import pino from "pino";
import {
  actor,
  CHANNEL_ID,
  createPlayer,
  GUILD_ID,
  settle,
  track,
} from "../player/__fixtures__/fakes.ts";
import { BotEventRecorder } from "./BotEventRecorder.ts";
import type { BotEventStore, StoredBotEvent } from "./BotEventRepository.ts";

class FakeStore implements BotEventStore {
  readonly rows: StoredBotEvent[] = [];
  down = false;
  attempts = 0;
  deletedBefore: Date | null = null;
  async insert(event: StoredBotEvent) {
    this.attempts++;
    if (this.down) throw new Error("connection refused");
    this.rows.push(event);
  }
  async deleteOlderThan(date: Date) {
    if (this.down) throw new Error("connection refused");
    this.deletedBefore = date;
    return 1;
  }
}

const NOW = Date.UTC(2026, 11, 20);

function setup() {
  const store = new FakeStore();
  const warnings: unknown[] = [];
  const logger = pino({ level: "silent" });
  logger.warn = ((obj: unknown) => void warnings.push(obj)) as typeof logger.warn; // Capture only.
  let id = 0;
  const recorder = new BotEventRecorder(store, logger, {
    newId: () => `event-${++id}`,
    now: () => NOW,
    sleep: async () => {},
    retryDelaysMs: [1, 1],
  });
  const ctx = createPlayer();
  recorder.attach(ctx.player);
  return { store, recorder, warnings, ...ctx };
}

describe("BotEventRecorder", () => {
  test("three failed tracks: a row each, then one for the stopped player", async () => {
    const { store, recorder, player, audio } = setup();
    await player.join(CHANNEL_ID);
    await player.enqueue([track("a"), track("b"), track("c"), track("d")], actor);
    for (let i = 0; i < 3; i++) {
      audio.unavailable("bot_check");
      await settle();
    }
    await recorder.stop();
    expect(store.rows.map((row) => [row.type, row.code, row.track?.sourceId])).toEqual([
      ["track_failed", "bot_check", "a"],
      ["track_failed", "bot_check", "b"],
      ["track_failed", "bot_check", "c"],
      ["playback_stopped", "too_many_errors", undefined],
    ]);
    expect(store.rows[0]).toMatchObject({ guildId: GUILD_ID, message: "nope" });
  });

  test("a failed voice connection is recorded", async () => {
    const { store, recorder, player, voice } = setup();
    voice.failNextJoin = true;
    await player.join(CHANNEL_ID);
    await recorder.stop();
    expect(store.rows).toMatchObject([
      { type: "voice_failed", code: "voice_connect_failed", message: "timed out" },
    ]);
  });

  test("messages are sanitized, details are kept as they are", async () => {
    const { store, recorder } = setup();
    recorder.record({
      guildId: null,
      type: "warp_reset",
      level: "info",
      code: "ok",
      message: "now 172.18.0.5",
      details: { ip: "172.18.0.5" },
    });
    await recorder.stop();
    expect(store.rows).toMatchObject([{ message: "now [ip]", details: { ip: "172.18.0.5" } }]);
  });

  test("a database outage retries, logs once and never throws", async () => {
    const { store, recorder, warnings } = setup();
    store.down = true;
    for (let i = 0; i < 2; i++) {
      recorder.record({
        guildId: GUILD_ID,
        type: "track_failed",
        level: "warn",
        code: "unknown",
        message: null,
      });
    }
    await recorder.stop();
    expect(store.attempts).toBe(6);
    expect(warnings).toHaveLength(1);
  });

  test("start deletes events older than 30 days, and survives a down database", async () => {
    const { store, recorder } = setup();
    await recorder.start();
    expect(store.deletedBefore).toEqual(new Date(Date.UTC(2026, 10, 20)));
    await recorder.stop();
    store.down = true;
    await expect(recorder.start()).resolves.toBeUndefined();
    await recorder.stop();
  });
});
