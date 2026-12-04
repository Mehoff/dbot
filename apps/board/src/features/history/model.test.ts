import { describe, expect, test } from "bun:test";
import { decodeCursor, encodeCursor } from "./model";

describe("history cursor", () => {
  test("round-trips and rejects anything else", () => {
    const cursor = { startedAt: 1_764_000_000_000, id: "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a50" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
    expect(decodeCursor("not a cursor")).toBeNull();
    expect(decodeCursor(Buffer.from('{"t":-1,"id":"x"}').toString("base64url"))).toBeNull();
  });
});
