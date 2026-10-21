import { describe, expect, test } from "bun:test";
import { pickAudioFormat, probeRange, streamUrlExpiry } from "./YoutubeiStreamResolver.ts";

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
