import { describe, expect, test } from "bun:test";
import { keys } from "@hovorylka/shared";
import pino from "pino";
import type { BotEvent } from "../../events-log/BotEventRepository.ts";
import type { ProbeResult } from "../streams/StreamResolverChain.ts";
import { WarpResetter } from "./WarpResetter.ts";

const MINUTE = 60_000;

/** `probes`: what the control video answers, in order; the last one repeats. */
function setup(probes: ProbeResult[], stored = new Map<string, string>()) {
  const events: BotEvent[] = [];
  const control = {
    calls: 0,
    broken: false,
    stateAtCall: undefined as string | undefined,
    async reconnect() {
      control.stateAtCall = stored.get(keys.warpReset());
      if (control.broken) throw new Error("WARP control answered 502");
      control.calls++;
      return { before: `ip${control.calls - 1}`, after: `ip${control.calls}` };
    },
  };
  const clock = { now: 1_000_000 };
  let reconnects = 0;
  const warp = new WarpResetter({
    control,
    store: {
      get: async (key) => stored.get(key) ?? null,
      set: async (key, value) => void stored.set(key, value),
    },
    probe: async () => (probes.length > 1 ? probes.shift() : probes[0]) ?? "unknown",
    onReconnect: () => reconnects++,
    record: (event) => events.push(event),
    logger: pino({ level: "silent" }),
    now: () => clock.now,
  });
  return { warp, control, clock, events, stored, reconnects: () => reconnects };
}

describe("WarpResetter", () => {
  test("a blocked address is replaced and the reset is recorded", async () => {
    const { warp, control, clock, events, reconnects } = setup(["blocked", "ok"]);
    expect(await warp.recover(clock.now)).toBe(true);
    expect(control.calls).toBe(1);
    expect(reconnects()).toBe(1);
    expect(events).toMatchObject([
      { guildId: null, type: "warp_reset", code: "ok", details: { addresses: ["ip0", "ip1"] } },
    ]);
    expect(events[0]?.message).not.toContain("ip1");
  });

  test.each(["ok", "unknown"] as const)("no reset when the control video is %s", async (result) => {
    const { warp, control, clock, events } = setup([result]);
    expect(await warp.recover(clock.now)).toBe(false);
    expect(control.calls).toBe(0);
    expect(events).toEqual([]);
  });

  test("tries several addresses in one reset, then gives up", async () => {
    const lucky = setup(["blocked", "blocked", "blocked", "ok"]);
    expect(await lucky.warp.recover(lucky.clock.now)).toBe(true);
    expect(lucky.control.calls).toBe(3);

    const unlucky = setup(["blocked"]);
    expect(await unlucky.warp.recover(unlucky.clock.now)).toBe(false);
    expect(unlucky.control.calls).toBe(4);
    expect(unlucky.events).toMatchObject([{ code: "still_blocked", level: "error" }]);
  });

  test("guilds failing at the same time share one reset", async () => {
    const { warp, control, clock } = setup(["blocked", "ok"]);
    const both = await Promise.all([warp.recover(clock.now), warp.recover(clock.now)]);
    expect(both).toEqual([true, true]);
    expect(control.calls).toBe(1);
  });

  test("a request from before the last reset just tries again", async () => {
    const { warp, control, clock } = setup(["blocked", "ok", "blocked"]);
    const before = clock.now;
    clock.now += 1_000;
    await warp.recover(clock.now);
    expect(warp.reconnectedSince(before)).toBe(true);
    expect(await warp.recover(before)).toBe(true);
    expect(control.calls).toBe(1);
  });

  test("the pause holds across a bot restart, and ends", async () => {
    const first = setup(["blocked"]);
    await first.warp.recover(first.clock.now);
    const second = setup(["blocked", "blocked", "blocked", "ok"], first.stored);
    second.clock.now = first.clock.now + 4 * MINUTE;
    expect(await second.warp.recover(second.clock.now)).toBe(false);
    expect(second.control.calls).toBe(0);
    // Recorded once, not for every track that runs into the pause.
    await second.warp.recover(second.clock.now);
    expect(second.events).toMatchObject([{ type: "warp_reset", code: "postponed" }]);

    second.clock.now += MINUTE;
    expect(await second.warp.recover(second.clock.now)).toBe(true);
  });

  test("the pause is stored before WARP is touched, and a broken WARP is recorded", async () => {
    const { warp, control, clock, events } = setup(["blocked"]);
    control.broken = true;
    expect(await warp.recover(clock.now)).toBe(false);
    expect(control.stateAtCall).toBeDefined();
    expect(events).toMatchObject([{ code: "failed" }]);
  });

  test("without Redis there is no reset", async () => {
    const { control, clock } = setup(["blocked"]);
    const warp = new WarpResetter({
      control,
      store: {
        get: () => Promise.reject(new Error("down")),
        set: () => Promise.reject(new Error("down")),
      },
      probe: async () => "blocked",
      onReconnect: () => {},
      record: () => {},
      logger: pino({ level: "silent" }),
    });
    expect(await warp.recover(clock.now)).toBe(false);
    expect(control.calls).toBe(0);
  });
});
