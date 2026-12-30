import { describe, expect, test } from "bun:test";
import { sanitizeMessage } from "./sanitizeMessage.ts";

describe("sanitizeMessage", () => {
  test("keeps an ordinary yt-dlp error, without its links", () => {
    expect(
      sanitizeMessage(
        "ERROR: [youtube] IuRzy_k0tQk: Sign in to confirm you’re not a bot. See  https://github.com/yt-dlp/yt-dlp/wiki/FAQ  for more",
      ),
    ).toBe("ERROR: [youtube] IuRzy_k0tQk: Sign in to confirm you’re not a bot. See [url] for more");
  });

  test("removes stream URLs, with and without a scheme", () => {
    const query = "videoplayback?expire=1797&ip=2a09%3Abac5%3A%3Aff&sig=AJfQ";
    const text = sanitizeMessage(
      `[in#0 @ 0x55d0] Error opening input https://rr3---sn-5go7.googlevideo.com/${query}: 403\nrr3.googlevideo.com/${query}`,
    );
    expect(text).toBe("[in#0 @ 0x55d0] Error opening input [url] 403 [url]");
    expect(text).not.toMatch(/bac5|sig=|googlevideo/);
  });

  test("removes IPv4 and IPv6 addresses", () => {
    expect(sanitizeMessage("connect to 172.18.0.5:1080 failed")).toBe(
      "connect to [ip]:1080 failed",
    );
    expect(sanitizeMessage("ip=2a09:bac5:526d:38aa::5a5:f loc=SE")).toBe("ip=[ip] loc=SE");
    expect(sanitizeMessage("from 2a09:bac5::80:ff: refused")).toBe("from [ip]: refused");
    expect(sanitizeMessage("bound to ::ffff:10.0.0.1")).not.toContain("10.0.0.1");
  });

  test("leaves times alone", () => {
    expect(sanitizeMessage("failed at 12:34:56")).toBe("failed at 12:34:56");
  });

  test("is one line of at most 1000 characters", () => {
    expect(sanitizeMessage("a\r\n\u0000b\tc")).toBe("a b c");
    expect(sanitizeMessage("x".repeat(1_900))).toHaveLength(1_000);
  });
});
