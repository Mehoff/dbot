import { describe, expect, test } from "bun:test";
import { GUILD_ID, snapshot } from "./__fixtures__/samples.ts";
import { NOTICE_MESSAGES, type PlayerEvent, PlayerEventSchema } from "./events.ts";

describe("PlayerEventSchema", () => {
  test("round-trips a snapshot event", () => {
    const event: PlayerEvent = { v: 1, type: "snapshot", snapshot };
    expect(PlayerEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(event);
  });

  test("round-trips a notice", () => {
    const event: PlayerEvent = {
      v: 1,
      type: "notice",
      guildId: GUILD_ID,
      level: "info",
      code: "left_idle",
      message: NOTICE_MESSAGES.left_idle,
      at: 1_761_000_000_000,
    };
    expect(PlayerEventSchema.parse(JSON.parse(JSON.stringify(event)))).toEqual(event);
  });

  test("rejects an event with an invalid snapshot", () => {
    const event = { v: 1, type: "snapshot", snapshot: { ...snapshot, status: "buffering" } };
    expect(PlayerEventSchema.safeParse(event).success).toBe(false);
  });
});
