import { describe, expect, test } from "bun:test";
import pino from "pino";
import type { WarpResetState } from "./resetState.ts";
import { WarpSchedule } from "./WarpSchedule.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** 05:00 in Kyiv (UTC+2 in winter). */
const FIVE = Date.UTC(2026, 11, 21, 3, 0);

function setup(lastAt: number | null, results: boolean[] = [true]) {
  const clock = { now: FIVE };
  const room = { busy: false };
  const resets: number[] = [];
  let state: WarpResetState | null =
    lastAt === null
      ? null
      : { lastAt, nextAllowedAt: lastAt + 5 * MINUTE, step: 0, trigger: "on_demand" };
  const schedule = new WarpSchedule({
    warp: {
      state: async () => state,
      scheduled: async () => {
        resets.push(clock.now - FIVE);
        const { now } = clock;
        state = { lastAt: now, nextAllowedAt: now + 5 * MINUTE, step: 0, trigger: "scheduled" };
        return results.shift() ?? false;
      },
    },
    isBusy: () => room.busy,
    logger: pino({ level: "silent" }),
    now: () => clock.now,
  });
  /** Ticks every minute from `from` to `to` (ms after 05:00). */
  const run = async (from: number, to: number) => {
    for (let at = from; at < to; at += MINUTE) {
      clock.now = FIVE + at;
      await schedule.tick();
    }
  };
  return { run, resets, room };
}

describe("WarpSchedule", () => {
  test("resets once a night at 05:00 Kyiv time", async () => {
    const { run, resets } = setup(null, [true, true]);
    await run(-HOUR, 25 * HOUR);
    expect(resets).toEqual([0, 24 * HOUR]);
  });

  test("follows summer time", async () => {
    const { run, resets } = setup(null);
    const summerFive = Date.UTC(2027, 6, 1, 2, 0) - FIVE;
    await run(summerFive - 30 * MINUTE, summerFive + HOUR);
    expect(resets).toEqual([summerFive]);
  });

  test("skips the night when the last reset was less than 12 hours ago", async () => {
    const { run, resets } = setup(FIVE - 10 * HOUR);
    await run(0, 4 * HOUR);
    expect(resets).toEqual([]);
  });

  test("waits for the music to stop, until 08:00", async () => {
    const { run, resets, room } = setup(null);
    room.busy = true;
    await run(0, HOUR);
    room.busy = false;
    await run(HOUR, 2 * HOUR);
    expect(resets).toEqual([HOUR]);

    const late = setup(null);
    late.room.busy = true;
    await late.run(0, 3 * HOUR);
    late.room.busy = false;
    await late.run(3 * HOUR, 10 * HOUR);
    expect(late.resets).toEqual([]);
  });

  test("tries again after the pause when the new address is blocked, at most 3 times", async () => {
    const { run, resets } = setup(null, [false, false, false, true]);
    await run(0, 3 * HOUR);
    expect(resets).toEqual([0, 5 * MINUTE, 10 * MINUTE]);
  });
});
