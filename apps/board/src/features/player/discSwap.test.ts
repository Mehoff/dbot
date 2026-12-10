import { describe, expect, test } from "bun:test";
import type { QueueItemDto } from "@hovorylka/shared";
import {
  ARM_REST_DEG,
  type Disc,
  initialDiscs,
  settleDisc,
  swapDiscs,
  tonearmAngle,
} from "./discSwap";

const item = (id: string): QueueItemDto => ({ id, track: { title: id } }) as QueueItemDto; // Only the fields the turntable reads.

const phases = (discs: Disc[]) => discs.map((disc) => `${disc.id}:${disc.phase}`);

describe("record swaps", () => {
  test("the current record starts on the platter, without an animation", () => {
    expect(phases(initialDiscs(item("a")))).toEqual(["a:on"]);
    expect(initialDiscs(null)).toEqual([]);
  });

  test("a new song takes the old record off and puts the new one on after it", () => {
    const discs = swapDiscs(initialDiscs(item("a")), item("b"));
    expect(phases(discs)).toEqual(["a:leaving", "b:entering"]);
    expect(discs[1]?.delayed).toBe(true);
  });

  test("the first record on an empty platter goes on right away", () => {
    const [disc] = swapDiscs([], item("a"));
    expect(disc?.phase).toBe("entering");
    expect(disc?.delayed).toBe(false);
  });

  test("an empty queue only takes the record off", () => {
    expect(phases(swapDiscs(initialDiscs(item("a")), null))).toEqual(["a:leaving"]);
  });

  test("switching back to a record that is still leaving puts it on again, once", () => {
    const leaving = swapDiscs(initialDiscs(item("a")), item("b"));
    expect(phases(swapDiscs(leaving, item("a")))).toEqual(["b:leaving", "a:entering"]);
  });

  test("a finished animation removes the record that left and settles the one that entered", () => {
    const discs = swapDiscs(initialDiscs(item("a")), item("b"));
    expect(phases(settleDisc(settleDisc(discs, "a"), "b"))).toEqual(["b:on"]);
  });
});

describe("tonearm", () => {
  test("rests off the record, and moves inward as the song plays", () => {
    expect(tonearmAngle(false, 0.5)).toBe(ARM_REST_DEG);
    const start = tonearmAngle(true, 0);
    const end = tonearmAngle(true, 1);
    expect(start).toBeGreaterThan(ARM_REST_DEG);
    expect(end).toBeGreaterThan(start);
    expect(tonearmAngle(true, 7)).toBe(end);
  });

  test("a live stream (no progress) still puts the stylus on the record", () => {
    expect(tonearmAngle(true, null)).toBeGreaterThan(tonearmAngle(true, 0));
  });
});
