import { expect, test } from "bun:test";
import { keys } from "./keys.ts";

test("searchCache is namespaced", () => {
  expect(keys.searchCache("abc")).toBe("hovorylka:search:abc");
});
