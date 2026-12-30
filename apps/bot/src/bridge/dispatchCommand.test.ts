import { describe, expect, test } from "bun:test";
import { BRIDGE_RESULT_SCHEMAS, type BridgeAction, type BridgeCommand } from "@hovorylka/shared";
import { FakeController } from "./__fixtures__/FakeController.ts";
import { type BridgeController, dispatchCommand } from "./dispatchCommand.ts";

const GUILD_ID = "876543210987654321";
const actor = { userId: "123456789012345678", displayName: "Illia" };
/** dispatchCommand marks every bridge actor as coming from the dashboard (F11 `via`). */
const fromDashboard = { ...actor, origin: "dashboard" };
const ITEM_ID = "0192f3a4-5b6c-7d8e-9f01-23456789abcd";

const command = (action: BridgeAction): BridgeCommand => ({
  v: 1,
  id: "0192f3a4-5b6c-7d8e-9f01-000000000099",
  guildId: GUILD_ID,
  actor,
  issuedAt: 0,
  expiresAt: 10_000,
  replyTo: "cli",
  action,
});

describe("dispatchCommand", () => {
  const routes: [BridgeAction, keyof BridgeController, unknown[]][] = [
    [{ type: "pause" }, "pause", []],
    [{ type: "resume" }, "resume", []],
    [{ type: "skip" }, "skip", []],
    [{ type: "stop" }, "stop", []],
    [{ type: "leave" }, "leave", []],
    [{ type: "join", voiceChannelId: "111111111111111111" }, "join", ["111111111111111111"]],
    [{ type: "setVolume", volume: 80 }, "setVolume", [80]],
    [{ type: "setLoop", mode: "queue" }, "setLoop", ["queue"]],
    [{ type: "setAutoplay", enabled: true }, "setAutoplay", [true]],
    [{ type: "queueRemove", itemId: ITEM_ID }, "removeItem", [ITEM_ID]],
    [{ type: "queueMove", itemId: ITEM_ID, toIndex: 2 }, "moveItem", [ITEM_ID, 2]],
    [{ type: "queueShuffle" }, "shuffle", []],
    [{ type: "queueClear" }, "clear", []],
    [{ type: "search", query: "rick", limit: 5 }, "search", ["rick", 5]],
    [
      { type: "related", track: { source: "youtube", sourceId: "a" } },
      "related",
      [{ source: "youtube", sourceId: "a" }],
    ],
  ];

  for (const [action, method, args] of routes) {
    test(`routes ${action.type} to PlayerController.${method}`, async () => {
      const controller = new FakeController();
      await dispatchCommand(controller, command(action));
      expect(controller.calls).toEqual([{ method, args: [fromDashboard, GUILD_ID, ...args] }]);
    });
  }

  test("passes play input and options through", async () => {
    const controller = new FakeController();
    await dispatchCommand(
      controller,
      command({ type: "play", input: { query: "rick" }, position: "next", playlist: true }),
    );
    expect(controller.calls[0]?.args).toEqual([
      fromDashboard,
      GUILD_ID,
      { query: "rick" },
      { voiceChannelId: undefined, position: "next", playlist: "all" },
    ]);
  });

  test("maps playlist false to just the video, and unset to the default", async () => {
    const controller = new FakeController();
    await dispatchCommand(
      controller,
      command({ type: "play", input: { query: "a" }, playlist: false }),
    );
    await dispatchCommand(controller, command({ type: "play", input: { query: "b" } }));
    expect(controller.calls.map((call) => call.args[3])).toMatchObject([
      { playlist: "single" },
      { playlist: undefined },
    ]);
  });

  test("returns the result shapes the shared schemas describe", async () => {
    const controller = new FakeController();
    const checks = [
      [BRIDGE_RESULT_SCHEMAS.play, { type: "play", input: { query: "rick" } }],
      [BRIDGE_RESULT_SCHEMAS.skip, { type: "skip" }],
      [BRIDGE_RESULT_SCHEMAS.stop, { type: "stop" }],
      [BRIDGE_RESULT_SCHEMAS.search, { type: "search", query: "rick", limit: 5 }],
      [
        BRIDGE_RESULT_SCHEMAS.related,
        { type: "related", track: { source: "youtube", sourceId: "a" } },
      ],
    ] as const;
    for (const [schema, action] of checks) {
      const result = await dispatchCommand(controller, command(action));
      if (!result.ok) throw new Error(`${action.type} failed`);
      expect(schema.safeParse(JSON.parse(JSON.stringify(result.value))).success).toBe(true);
    }
  });

  test("summarizes a multi-item play as a count and the first item", async () => {
    const result = await dispatchCommand(
      new FakeController(),
      command({ type: "play", input: { query: "a playlist" } }),
    );
    expect(result.ok && result.value).toMatchObject({ added: 2, position: 1 });
  });

  test("passes a player error through", async () => {
    const controller = new FakeController();
    controller.failNext("nothing_playing");
    const result = await dispatchCommand(controller, command({ type: "skip" }));
    expect(result.ok ? null : result.error.code).toBe("nothing_playing");
  });
});
