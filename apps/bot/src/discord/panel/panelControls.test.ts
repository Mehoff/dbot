import { describe, expect, test } from "bun:test";
import { nextLoopMode, stepVolume } from "./panelControls.ts";

describe("panel controls", () => {
  test("loop cycles off → track → queue → off", () => {
    expect(nextLoopMode("off")).toBe("track");
    expect(nextLoopMode("track")).toBe("queue");
    expect(nextLoopMode("queue")).toBe("off");
  });

  test("volume steps stay within 0..150", () => {
    expect(stepVolume(50, 10)).toBe(60);
    expect(stepVolume(5, -10)).toBe(0);
    expect(stepVolume(145, 10)).toBe(150);
  });
});
