import { describe, expect, test } from "bun:test";
import pino from "pino";
import { InnertubeProvider } from "../sources/youtube/InnertubeProvider.ts";
import type { Track } from "../Track.ts";
import {
  pickAudioFormat,
  probeRange,
  streamUrlExpiry,
  YoutubeiStreamResolver,
} from "./YoutubeiStreamResolver.ts";

test("probeRange asks for the last KB (where PO-token enforcement shows up)", () => {
  expect(probeRange(3_445_462)).toBe("bytes=3444438-3445461");
  expect(probeRange(undefined)).toBe("bytes=0-");
  expect(probeRange(500)).toBe("bytes=0-");
});

const f = (itag: number, bitrate: number, video = false) => ({
  itag,
  bitrate,
  has_audio: true,
  has_video: video,
});

describe("pickAudioFormat", () => {
  test("prefers opus 251 over everything", () => {
    expect(pickAudioFormat([f(140, 130_000), f(251, 140_000), f(250, 70_000)])?.itag).toBe(251);
  });

  test("falls back through the preference list", () => {
    expect(pickAudioFormat([f(140, 130_000), f(249, 50_000)])?.itag).toBe(249);
    expect(pickAudioFormat([f(140, 130_000), f(139, 48_000)])?.itag).toBe(140);
  });

  test("ignores muxed formats and picks the best remaining bitrate", () => {
    expect(pickAudioFormat([f(18, 500_000, true), f(600, 30_000), f(599, 60_000)])?.itag).toBe(599);
  });

  test("undefined when there's no audio-only format", () => {
    expect(pickAudioFormat([f(18, 500_000, true)])).toBeUndefined();
  });
});

test("streamUrlExpiry reads the googlevideo expire param", () => {
  expect(streamUrlExpiry("https://rr1.googlevideo.com/videoplayback?expire=1792637758&ei=x")).toBe(
    1_792_637_758_000,
  );
  expect(streamUrlExpiry("https://example.com/manifest.m3u8")).toBeUndefined();
});

test("logs every failed client with its reason, even when a later client works", async () => {
  const lines: Record<string, unknown>[] = [];
  const logger = pino({ level: "warn" }, { write: (line) => lines.push(JSON.parse(line)) });
  const bodies: Record<string, unknown> = {
    BLOCKED: {
      playability_status: {
        status: "LOGIN_REQUIRED",
        reason: "Sign in to confirm you’re not a bot",
      },
      basic_info: {},
    },
    WORKING: {
      playability_status: { status: "OK" },
      basic_info: { is_live: true },
      streaming_data: { hls_manifest_url: "https://example.com/live.m3u8" },
    },
  };
  class FakeInnertube extends InnertubeProvider {
    override get(): ReturnType<InnertubeProvider["get"]> {
      const session = {
        getBasicInfo: async (_id: string, { client }: { client: string }) => bodies[client],
      };
      // Only getBasicInfo is used before a live stream is returned.
      return Promise.resolve(session as unknown as Awaited<ReturnType<InnertubeProvider["get"]>>);
    }
  }
  const resolver = new YoutubeiStreamResolver(
    new FakeInnertube({}, logger),
    ["BLOCKED", "WORKING"],
    logger,
  );
  const track: Track = {
    source: "youtube",
    sourceId: "abc",
    title: "t",
    artists: [],
    durationMs: null,
    url: "https://example.com",
    isLive: true,
  };

  const stream = await resolver.resolveStream(track, new AbortController().signal);

  expect(stream).toEqual({ kind: "url", url: "https://example.com/live.m3u8" });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({ client: "BLOCKED", sourceId: "abc", reason: "bot_check" });
});
