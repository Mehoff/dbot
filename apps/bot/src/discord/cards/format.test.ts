import { describe, expect, test } from "bun:test";
import { countLabel, escapeText, formatDuration } from "./format.ts";

describe("formatDuration", () => {
  test("formats minutes and padded seconds", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(225_999)).toBe("3:45");
  });

  test("adds hours from an hour up", () => {
    expect(formatDuration(3_723_000)).toBe("1:02:03");
  });
});

describe("escapeText", () => {
  test("escapes markdown and brackets so a title can sit inside a masked link", () => {
    expect(escapeText("Song [Live] *remix* _x_")).toBe("Song \\[Live\\] \\*remix\\* \\_x\\_");
  });

  test("escapes a leading heading or list marker", () => {
    expect(escapeText("# 1")).toBe("\\# 1");
    expect(escapeText("- intro")).toBe("\\- intro");
  });
});

describe("countLabel", () => {
  test("pluralises everything but one", () => {
    expect(countLabel(1, "track")).toBe("1 track");
    expect(countLabel(0, "track")).toBe("0 tracks");
    expect(countLabel(12, "track")).toBe("12 tracks");
  });
});
