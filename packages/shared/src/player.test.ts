import { describe, expect, test } from "bun:test";
import { type PlayerSnapshot, PlayerSnapshotSchema } from "./player.ts";

const item = {
  id: "0192f3a4-5b6c-7d8e-9f01-23456789abcd",
  track: {
    source: "youtube",
    sourceId: "lYBUbBu4W08",
    title: "Never Gonna Give You Up",
    artists: ["Rick Astley"],
    durationMs: 213_000,
    url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
    isLive: false,
  },
  requestedBy: { userId: "123456789012345678", displayName: "Illia" },
  addedAt: 1_761_000_000_000,
} as const;

const snapshot: PlayerSnapshot = {
  v: 1,
  guildId: "876543210987654321",
  version: 3,
  updatedAt: 1_761_000_001_000,
  status: "playing",
  voiceChannelId: "111111111111111111",
  textChannelId: null,
  current: { ...item, track: { ...item.track, artists: [...item.track.artists] } },
  positionMs: 12_345,
  positionUpdatedAt: 1_761_000_001_000,
  queue: [],
  loop: "off",
  volume: 50,
  pausedReason: null,
  lastError: { code: "age_restricted", message: "x", at: 1_761_000_000_500 },
};

describe("PlayerSnapshotSchema", () => {
  test("round-trips a snapshot through JSON", () => {
    expect(PlayerSnapshotSchema.parse(JSON.parse(JSON.stringify(snapshot)))).toEqual(snapshot);
  });

  test("rejects another protocol version", () => {
    expect(PlayerSnapshotSchema.safeParse({ ...snapshot, v: 2 }).success).toBe(false);
  });

  test("rejects a volume above the ceiling", () => {
    expect(PlayerSnapshotSchema.safeParse({ ...snapshot, volume: 151 }).success).toBe(false);
  });

  test("rejects a queue item without a uuid", () => {
    const queue = [{ ...item, id: "1" }];
    expect(PlayerSnapshotSchema.safeParse({ ...snapshot, queue }).success).toBe(false);
  });
});
