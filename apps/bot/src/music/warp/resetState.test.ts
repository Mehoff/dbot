import { describe, expect, test } from "bun:test";
import { afterReset, type WarpResetState } from "./resetState.ts";

const MINUTE = 60_000;

describe("afterReset", () => {
  test("the pause grows from 5 minutes to 4 hours and stays there", () => {
    let now = 0;
    let state: WarpResetState | null = null;
    const pauses: number[] = [];
    for (let i = 0; i < 6; i++) {
      state = afterReset(state, now, "on_demand");
      pauses.push((state.nextAllowedAt - now) / MINUTE);
      now = state.nextAllowedAt;
    }
    expect(pauses).toEqual([5, 15, 60, 240, 240, 240]);
  });

  test("starts over after 6 hours without a reset", () => {
    const state = {
      lastAt: 0,
      nextAllowedAt: 240 * MINUTE,
      step: 3,
      trigger: "on_demand",
    } as const;
    expect(afterReset(state, 359 * MINUTE, "on_demand").step).toBe(3);
    expect(afterReset(state, 360 * MINUTE, "scheduled")).toMatchObject({
      step: 0,
      trigger: "scheduled",
    });
  });
});
