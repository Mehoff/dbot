import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import type { HistoryEndReason } from "@hovorylka/db";
import pino from "pino";
import type { TrackEndReason } from "../music/audio/AudioPipeline.ts";
import type { QueueItem } from "../player/TrackQueue.ts";
import { PlayHistoryRecorder } from "./PlayHistoryRecorder.ts";
import type { HistoryStart, PlayHistoryStore } from "./PlayHistoryRepository.ts";

const GUILD = "876543210987654321";

const item = (n: number, origin?: "discord" | "dashboard"): QueueItem => ({
  id: `item-${n}`,
  track: {
    source: "youtube",
    sourceId: `t${n}`,
    title: `Title ${n}`,
    artists: ["A"],
    durationMs: 1,
    url: `https://music.youtube.com/watch?v=t${n}`,
    isLive: false,
  },
  requestedBy: {
    userId: "123456789012345678",
    displayName: "Illia",
    ...(origin ? { origin } : {}),
  },
  addedAt: 0,
});

class FakeStore implements PlayHistoryStore {
  readonly rows = new Map<
    string,
    HistoryStart & { endReason?: HistoryEndReason; playCount: number }
  >();
  down = false;
  attempts = 0;
  async insert(start: HistoryStart) {
    this.attempts++;
    if (this.down) throw new Error("connection refused");
    this.rows.set(start.id, { ...start, playCount: 1 });
  }
  async finish(id: string, reason: HistoryEndReason) {
    this.attempts++;
    if (this.down) throw new Error("connection refused");
    const row = this.rows.get(id);
    if (row) row.endReason = reason;
  }
  async repeat(id: string) {
    this.attempts++;
    if (this.down) throw new Error("connection refused");
    const row = this.rows.get(id);
    if (!row) return;
    row.playCount++;
    row.endReason = undefined;
  }
  async closeOpen() {
    if (this.down) throw new Error("connection refused");
    return 2;
  }
}

/** Just the two events the recorder listens to. */
class FakePlayer extends EventEmitter {
  readonly guildId = GUILD;
  start(it: QueueItem, restored = false) {
    this.emit("trackStarted", it, { restored });
  }
  end(it: QueueItem, reason: TrackEndReason) {
    this.emit("trackEnded", it, reason);
  }
}

function setup() {
  const store = new FakeStore();
  const warnings: unknown[] = [];
  const logger = pino({ level: "silent" });
  logger.warn = ((obj: unknown) => void warnings.push(obj)) as typeof logger.warn; // Capture only.
  let id = 0;
  let now = 0;
  const recorder = new PlayHistoryRecorder(store, logger, {
    newId: () => `row-${++id}`,
    now: () => now,
    sleep: async () => {},
    retryDelaysMs: [1, 1],
    logWindowMs: 60_000,
  });
  const player = new FakePlayer();
  // The recorder only uses guildId and on(); the EventEmitter is a structural stand-in.
  recorder.attach(player as unknown as Parameters<PlayHistoryRecorder["attach"]>[0]);
  return { store, recorder, player, warnings, advance: (ms: number) => (now += ms) };
}

const reasons = (store: FakeStore) =>
  [...store.rows.values()].map((r) => `${r.item.track.sourceId}:${r.via}:${r.endReason}`);

describe("PlayHistoryRecorder", () => {
  test("play, skip, stop: one row each with its reason, requester origin and guild", async () => {
    const { store, recorder, player } = setup();
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(item(2, "dashboard"));
    player.end(item(2), "skipped");
    player.start(item(3), true);
    player.end(item(3), "interrupted");
    await recorder.stop();
    expect(reasons(store)).toEqual([
      "t1:discord:finished",
      "t2:dashboard:skipped",
      "t3:restore:interrupted",
    ]);
    expect([...store.rows.values()].every((r) => r.guildId === GUILD)).toBe(true);
  });

  test("an end for another item than the open row is ignored", async () => {
    const { store, recorder, player } = setup();
    player.start(item(1));
    player.end(item(9), "finished");
    await recorder.stop();
    expect(reasons(store)).toEqual(["t1:discord:undefined"]);
  });

  test("a track repeating back to back stays one row and counts its plays", async () => {
    const { store, recorder, player } = setup();
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(item(1));
    player.end(item(1), "skipped");
    await recorder.stop();
    expect(reasons(store)).toEqual(["t1:discord:skipped"]);
    expect([...store.rows.values()].map((r) => r.playCount)).toEqual([3]);
  });

  test("the same track queued again (another item) or after a skip gets a new row", async () => {
    const { store, recorder, player } = setup();
    const again = { ...item(1), id: "item-1b" };
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(again);
    player.end(again, "skipped");
    player.start(again);
    await recorder.stop();
    expect(reasons(store)).toEqual([
      "t1:discord:finished",
      "t1:discord:skipped",
      "t1:discord:undefined",
    ]);
  });

  test("a repeat is never merged across a track in between or a restart", async () => {
    const { store, recorder, player } = setup();
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(item(2));
    player.end(item(2), "finished");
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(item(1), true);
    await recorder.stop();
    expect(reasons(store)).toEqual([
      "t1:discord:finished",
      "t2:discord:finished",
      "t1:discord:finished",
      "t1:restore:undefined",
    ]);
  });

  test("a database outage retries, logs once per window, never throws, and recovers", async () => {
    const { store, recorder, player, warnings, advance } = setup();
    store.down = true;
    player.start(item(1));
    player.end(item(1), "finished");
    player.start(item(2));
    await recorder.stop();
    expect(store.attempts).toBe(6); // 2 inserts × 3 attempts; the failed insert skips its finish.
    expect(warnings).toHaveLength(1);

    store.down = false;
    advance(1);
    player.start(item(3));
    player.end(item(3), "stopped");
    await recorder.stop();
    expect(reasons(store)).toEqual(["t3:discord:stopped"]);
  });

  test("start closes rows a crash left open, and survives a down database", async () => {
    const { store, recorder } = setup();
    await recorder.start();
    store.down = true;
    await expect(recorder.start()).resolves.toBeUndefined();
  });
});
