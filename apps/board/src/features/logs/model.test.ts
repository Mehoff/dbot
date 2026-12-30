import { describe, expect, test } from "bun:test";
import { PLAYER_ERROR_MESSAGES } from "@hovorylka/shared";
import { describeEntry } from "./model";

describe("describeEntry", () => {
  test("uses the shared text of a player error code", () => {
    expect(describeEntry({ type: "track_failed", code: "bot_check" })).toBe(
      PLAYER_ERROR_MESSAGES.bot_check,
    );
  });

  test("describes WARP resets, and falls back to the event type without a known code", () => {
    expect(describeEntry({ type: "warp_reset", code: "ok" })).toBe(
      "YouTube was reached through a new address.",
    );
    expect(describeEntry({ type: "warp_reset", code: "new" })).toBe("YouTube connection reset");
    expect(describeEntry({ type: "track_failed", code: null })).toBe("Track failed");
    expect(describeEntry({ type: "voice_left", code: "alone" })).toBe("Nobody was listening.");
    expect(describeEntry({ type: "stream_fallback", code: "bot_check" })).toContain("another one");
    expect(describeEntry({ type: "track_failed", code: "constructor" })).toBe("Track failed");
  });
});
