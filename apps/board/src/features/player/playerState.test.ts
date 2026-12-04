import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot, QueueItemDto } from "@hovorylka/shared";
import {
  applyStreamEvent,
  formatTime,
  isNewer,
  moveItem,
  nextLoopMode,
  type PlayerView,
  positionAt,
} from "./playerState";

const snap = (fields: Partial<PlayerSnapshot> = {}): PlayerSnapshot =>
  ({
    version: 1,
    updatedAt: 1_000,
    status: "playing",
    positionMs: 10_000,
    positionUpdatedAt: 1_000,
    current: { track: { durationMs: 60_000 } },
    ...fields,
  }) as PlayerSnapshot; // Only the fields under test.

const view: PlayerView = { snapshot: snap(), meta: null, botOnline: true, clockOffsetMs: 0 };

describe("snapshot freshness", () => {
  test("a higher version or a later update wins; an echo of the same state doesn't", () => {
    expect(isNewer(snap({ version: 2 }), snap())).toBe(true);
    expect(isNewer(snap(), snap())).toBe(false);
    expect(isNewer(snap({ version: 0, updatedAt: 1 }), snap({ version: 5, updatedAt: 2 }))).toBe(
      false,
    );
    // After a bot restart: version 0 again, but later.
    expect(isNewer(snap({ version: 0, updatedAt: 9_000 }), snap({ version: 5 }))).toBe(true);
  });

  test("stale snapshot events are dropped; hello always replaces and sets the clock offset", () => {
    const stale = applyStreamEvent(
      view,
      { type: "snapshot", snapshot: snap({ updatedAt: 500, version: 0 }) },
      0,
    );
    expect(stale).toBe(view);
    const hello = applyStreamEvent(
      view,
      { type: "hello", serverNow: 5_000, snapshot: null, meta: null, botOnline: false },
      4_000,
    );
    expect(hello).toEqual({ snapshot: null, meta: null, botOnline: false, clockOffsetMs: 1_000 });
  });

  test("status events toggle the offline state", () => {
    expect(applyStreamEvent(view, { type: "status", botOnline: false }, 0).botOnline).toBe(false);
  });
});

describe("positionAt", () => {
  test("moves while playing, freezes on pause, stops at the end", () => {
    expect(positionAt(snap(), 3_500)).toBe(12_500);
    expect(positionAt(snap({ status: "paused" }), 3_500)).toBe(10_000);
    expect(positionAt(snap(), 1_000_000)).toBe(60_000);
    // A server clock slightly behind the snapshot never goes backwards.
    expect(positionAt(snap(), 900)).toBe(10_000);
  });
});

describe("moveItem", () => {
  const q = ["a", "b", "c", "d"].map((id) => ({ id }) as QueueItemDto); // Ids only.
  const ids = (items: QueueItemDto[]) => items.map((item) => item.id);

  test("moves like the bot's TrackQueue.move (clamped, unknown ids ignored)", () => {
    expect(ids(moveItem(q, "a", 2))).toEqual(["b", "c", "a", "d"]);
    expect(ids(moveItem(q, "d", 0))).toEqual(["d", "a", "b", "c"]);
    expect(ids(moveItem(q, "b", 99))).toEqual(["a", "c", "d", "b"]);
    expect(moveItem(q, "zz", 0)).toBe(q);
  });
});

test("loop cycle and time format", () => {
  expect([nextLoopMode("off"), nextLoopMode("queue"), nextLoopMode("track")]).toEqual([
    "queue",
    "track",
    "off",
  ]);
  expect([formatTime(65_000), formatTime(3_725_000)]).toEqual(["1:05", "1:02:05"]);
});
