import { describe, expect, test } from "bun:test";
import { isHolidaySeason, nextGarlandMode } from "./season.ts";

describe("isHolidaySeason", () => {
  test("runs from 1 December through 14 January", () => {
    expect(isHolidaySeason(new Date(2026, 10, 30, 23, 59))).toBe(false);
    expect(isHolidaySeason(new Date(2026, 11, 1))).toBe(true);
    expect(isHolidaySeason(new Date(2027, 0, 14, 23, 59))).toBe(true);
    expect(isHolidaySeason(new Date(2027, 0, 15))).toBe(false);
  });
});

describe("nextGarlandMode", () => {
  test("cycles through every mode and back", () => {
    expect(nextGarlandMode("steady")).toBe("twinkle");
    expect(nextGarlandMode("twinkle")).toBe("wave");
    expect(nextGarlandMode("wave")).toBe("off");
    expect(nextGarlandMode("off")).toBe("steady");
  });
});
