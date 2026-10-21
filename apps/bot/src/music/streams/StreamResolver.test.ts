import { describe, expect, test } from "bun:test";
import {
  classifyUnavailableReason,
  mostSpecific,
  StreamUnavailableError,
  toStreamUnavailable,
} from "./StreamResolver.ts";

describe("classifyUnavailableReason", () => {
  // Real messages from YouTube (playability_status.reason) and yt-dlp stderr.
  test.each([
    ["Sign in to confirm your age", "age_restricted"],
    [
      "ERROR: [youtube] 07FYdnEawAQ: Sign in to confirm your age. Use --cookies-from-browser",
      "age_restricted",
    ],
    ["This video may be inappropriate for some users.", "age_restricted"],
    ["Sign in to confirm you’re not a bot", "bot_check"],
    ["ERROR: [youtube] x: Sign in to confirm you're not a bot. Use --cookies", "bot_check"],
    ["Private video", "private"],
    ["ERROR: [youtube] x: Private video. Sign in if you've been granted access", "private"],
    ["The uploader has not made this video available in your country", "region_blocked"],
    ["This video is unavailable", "removed"],
    ["ERROR: [youtube] aaaaaaaaaaa: This video is unavailable", "removed"],
    ["This video has been removed by the uploader", "removed"],
    [
      "This video is no longer available because the YouTube account has been terminated.",
      "removed",
    ],
    ["Request failed with status 500", "unknown"],
  ])("%s → %s", (message, reason) => {
    expect(classifyUnavailableReason(message)).toBe(reason as never);
  });
});

describe("mostSpecific", () => {
  test("prefers a known reason over unknown", () => {
    const unknown = new StreamUnavailableError("unknown", "timeout");
    const age = new StreamUnavailableError("age_restricted", "age");
    expect(mostSpecific([unknown, age])).toBe(age);
  });

  test("falls back to the first error, or a generic one", () => {
    const first = new StreamUnavailableError("unknown", "a");
    expect(mostSpecific([first, new StreamUnavailableError("unknown", "b")])).toBe(first);
    expect(mostSpecific([]).reason).toBe("unknown");
  });
});

test("toStreamUnavailable classifies plain errors and keeps the cause", () => {
  const cause = new Error("Private video");
  const error = toStreamUnavailable(cause);
  expect(error.reason).toBe("private");
  expect(error.cause).toBe(cause);
});
