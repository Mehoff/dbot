import { describe, expect, test } from "bun:test";
import { actor, GUILD_ID, item } from "./__fixtures__/samples.ts";
import {
  BRIDGE_ERROR_CODES,
  BRIDGE_ERROR_MESSAGES,
  BRIDGE_RESULT_SCHEMAS,
  type BridgeCommand,
  BridgeCommandSchema,
  type BridgeReply,
  BridgeReplySchema,
} from "./commands.ts";

const command: BridgeCommand = {
  v: 1,
  id: "0192f3a4-5b6c-7d8e-9f01-000000000001",
  guildId: GUILD_ID,
  actor,
  issuedAt: 1_761_000_000_000,
  expiresAt: 1_761_000_010_000,
  replyTo: "board-1",
  action: { type: "skip" },
};

const roundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("BridgeCommandSchema", () => {
  test("round-trips a command through JSON", () => {
    expect(BridgeCommandSchema.parse(roundTrip(command))).toEqual(command);
  });

  test("accepts play by query and by track", () => {
    const byQuery = { type: "play", input: { query: "rick astley" }, position: "next" };
    const byTrack = { type: "play", input: { track: { source: "youtube", sourceId: "x" } } };
    for (const action of [byQuery, byTrack]) {
      expect(BridgeCommandSchema.safeParse({ ...command, action }).success).toBe(true);
    }
  });

  test("rejects an unknown action", () => {
    const parsed = BridgeCommandSchema.safeParse({ ...command, action: { type: "seek" } });
    expect(parsed.success).toBe(false);
  });

  test("rejects a blank play query", () => {
    const action = { type: "play", input: { query: "   " } };
    expect(BridgeCommandSchema.safeParse({ ...command, action }).success).toBe(false);
  });

  test("rejects a queue edit that targets an index instead of an item id", () => {
    const action = { type: "queueRemove", itemId: "3" };
    expect(BridgeCommandSchema.safeParse({ ...command, action }).success).toBe(false);
  });

  test("rejects a search limit over the maximum", () => {
    const action = { type: "search", query: "x", limit: 100 };
    expect(BridgeCommandSchema.safeParse({ ...command, action }).success).toBe(false);
  });

  test("rejects a command without an actor", () => {
    const { actor: _, ...anonymous } = command;
    expect(BridgeCommandSchema.safeParse(anonymous).success).toBe(false);
  });
});

describe("BridgeReplySchema", () => {
  test("round-trips a success with data", () => {
    const reply: BridgeReply = { v: 1, commandId: command.id, ok: true, data: { cleared: 2 } };
    expect(BridgeReplySchema.parse(roundTrip(reply))).toEqual(reply);
  });

  test("round-trips a failure", () => {
    const reply: BridgeReply = {
      v: 1,
      commandId: command.id,
      ok: false,
      error: { code: "expired", message: BRIDGE_ERROR_MESSAGES.expired },
    };
    expect(BridgeReplySchema.parse(roundTrip(reply))).toEqual(reply);
  });

  test("rejects an unknown error code", () => {
    const reply = { v: 1, commandId: command.id, ok: false, error: { code: "x", message: "" } };
    expect(BridgeReplySchema.safeParse(reply).success).toBe(false);
  });
});

describe("BRIDGE_RESULT_SCHEMAS", () => {
  test("validates a play result", () => {
    const result = { added: 1, first: item, started: item, position: null };
    expect(BRIDGE_RESULT_SCHEMAS.play.parse(roundTrip(result))).toEqual(result);
  });
});

test("every bridge error code has a message", () => {
  for (const code of BRIDGE_ERROR_CODES) expect(BRIDGE_ERROR_MESSAGES[code]).toBeTruthy();
});
