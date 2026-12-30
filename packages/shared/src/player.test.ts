import { describe, expect, test } from "bun:test";
import { item, snapshot } from "./__fixtures__/samples.ts";
import { PlayerSnapshotSchema } from "./player.ts";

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

  test("reads a snapshot stored before resumeAtMs existed", () => {
    const { resumeAtMs: _, ...old } = snapshot;
    expect(PlayerSnapshotSchema.parse(old).resumeAtMs).toBeNull();
  });

  test("reads a snapshot stored before currentStartedAt existed", () => {
    const { currentStartedAt: _, ...old } = snapshot;
    expect(PlayerSnapshotSchema.parse(old).currentStartedAt).toBeNull();
  });

  test("reads a snapshot stored before autoplay existed", () => {
    const { autoplay: _, ...old } = snapshot;
    expect(PlayerSnapshotSchema.parse(old).autoplay).toBe(false);
  });

  test("rejects a queue item without a uuid", () => {
    const queue = [{ ...item, id: "1" }];
    expect(PlayerSnapshotSchema.safeParse({ ...snapshot, queue }).success).toBe(false);
  });
});
