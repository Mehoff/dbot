import { describe, expect, test } from "bun:test";
import { buildFfmpegArgs } from "./ffmpegArgs.ts";

const OUTPUT = ["-vn", "-f", "s16le", "-ar", "48000", "-ac", "2", "pipe:1"];
const RECONNECT = [
  "-reconnect",
  "1",
  "-reconnect_streamed",
  "1",
  "-reconnect_on_network_error",
  "1",
  "-reconnect_delay_max",
  "5",
];

describe("buildFfmpegArgs", () => {
  test("http URL input gets reconnect flags", () => {
    expect(buildFfmpegArgs({ input: { kind: "url", url: "https://x/a" } })).toEqual([
      "-hide_banner",
      "-nostdin",
      "-loglevel",
      "error",
      ...RECONNECT,
      "-i",
      "https://x/a",
      ...OUTPUT,
    ]);
  });

  test("pipe input reads stdin, without reconnect flags", () => {
    const args = buildFfmpegArgs({ input: { kind: "pipe" } });
    expect(args).toContain("pipe:0");
    expect(args).not.toContain("-reconnect");
    expect(args.slice(-OUTPUT.length)).toEqual(OUTPUT);
  });

  test("seeks before -i, in seconds", () => {
    const args = buildFfmpegArgs({ input: { kind: "url", url: "https://x/a" }, startAtMs: 61_500 });
    expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"));
    expect(args[args.indexOf("-ss") + 1]).toBe("61.500");
  });

  test("no -ss at position 0", () => {
    expect(buildFfmpegArgs({ input: { kind: "pipe" }, startAtMs: 0 })).not.toContain("-ss");
  });

  test("passes the user agent and other headers", () => {
    const args = buildFfmpegArgs({
      input: { kind: "url", url: "https://x/a", headers: { "User-Agent": "UA/1", Referer: "r" } },
    });
    expect(args[args.indexOf("-user_agent") + 1]).toBe("UA/1");
    expect(args[args.indexOf("-headers") + 1]).toBe("Referer: r\r\n");
  });

  test("reads a URL through the proxy, as an input option", () => {
    const args = buildFfmpegArgs({
      input: { kind: "url", url: "https://x/a", proxyUrl: "http://warp:1080" },
    });
    expect(args[args.indexOf("-http_proxy") + 1]).toBe("http://warp:1080");
    expect(args.indexOf("-http_proxy")).toBeLessThan(args.indexOf("-i"));
  });
});
