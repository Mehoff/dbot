import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot, TrackDto } from "@hovorylka/shared";
import { suggestions } from "./suggestions.ts";

const track = (sourceId: string, title = sourceId, artist = "Band"): TrackDto => ({
  source: "youtube",
  sourceId,
  title,
  artists: [artist],
  durationMs: 1,
  url: `https://music.youtube.com/watch?v=${sourceId}`,
  isLive: false,
});
const snapshot = (current: TrackDto, queue: TrackDto[]) =>
  ({ current: { track: current }, queue: queue.map((t) => ({ track: t })) }) as PlayerSnapshot; // Only these are read.

describe("suggestions", () => {
  test("drops the current song and queued ones", () => {
    const related = [track("a"), track("b"), track("c")];
    expect(suggestions(related, snapshot(track("a"), [track("b")]))).toEqual([track("c")]);
  });

  test("drops the same song under another id, but not another artist's", () => {
    const related = [track("video", "HELLO", "Adele"), track("other", "Hello", "Lionel Richie")];
    const left = suggestions(related, snapshot(track("song", "Hello", "Adele"), []));
    expect(left.map((t) => t.sourceId)).toEqual(["other"]);
  });
});
