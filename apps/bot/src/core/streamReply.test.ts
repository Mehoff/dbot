import { describe, expect, test } from "bun:test";
import { parseStreamReply } from "./streamReply.ts";

describe("parseStreamReply", () => {
  test("returns nothing for a block timeout", () => {
    expect(parseStreamReply(null)).toEqual([]);
  });

  test("reads the RESP3 map shape", () => {
    const reply = { "hovorylka:commands": [["1-0", ["command", "{}"]]] };
    expect(parseStreamReply(reply)).toEqual([{ id: "1-0", fields: { command: "{}" } }]);
  });

  test("reads the RESP2 array shape", () => {
    const reply = [["hovorylka:commands", [["1-0", ["command", "{}", "other", "x"]]]]];
    expect(parseStreamReply(reply)).toEqual([{ id: "1-0", fields: { command: "{}", other: "x" } }]);
  });

  test("keeps a pending entry that was trimmed from the stream", () => {
    const reply = { "hovorylka:commands": [["1-0", null]] };
    expect(parseStreamReply(reply)).toEqual([{ id: "1-0", fields: null }]);
  });

  test("throws on an unknown shape", () => {
    expect(() => parseStreamReply("OK")).toThrow();
  });
});
