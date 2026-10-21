import { expect, test } from "bun:test";
import { BRIDGE_PROTOCOL_VERSION } from "./index.ts";

test("exposes the bridge protocol version", () => {
  expect(BRIDGE_PROTOCOL_VERSION).toBe(1);
});
