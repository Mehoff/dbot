import { describe, expect, test } from "bun:test";
import type { QueueItemDto } from "@hovorylka/shared";
import type { Track } from "../../../music/Track.ts";
import { queueChoices, searchChoices, toPlayInput, wantsSearch } from "./autocompleteChoices.ts";

const track = (sourceId: string, overrides: Partial<Track> = {}): Track => ({
  source: "youtube",
  sourceId,
  title: `Song ${sourceId}`,
  artists: ["Artist", "Feat"],
  durationMs: 225_000,
  url: `https://music.youtube.com/watch?v=${sourceId}`,
  isLive: false,
  ...overrides,
});

describe("/play autocomplete", () => {
  test("a picked choice plays exactly that video", () => {
    expect(toPlayInput("ytm:dQw4w9WgXcQ")).toEqual({
      track: { source: "youtube", sourceId: "dQw4w9WgXcQ" },
    });
  });

  test("anything else is a query", () => {
    expect(toPlayInput("rick astley")).toEqual({ query: "rick astley" });
    expect(toPlayInput("ytm:")).toEqual({ query: "ytm:" });
  });

  test("short input and URLs don't search", () => {
    expect(wantsSearch("a")).toBe(false);
    expect(wantsSearch(" ab ")).toBe(true);
    expect(wantsSearch("https://youtu.be/x")).toBe(false);
  });

  test("choices read Title · Artist · duration and carry the video id", () => {
    expect(searchChoices([track("a"), track("b", { isLive: true, durationMs: null })])).toEqual([
      { name: "Song a · Artist · 3:45", value: "ytm:a" },
      { name: "Song b · Artist · 🔴 Live", value: "ytm:b" },
    ]);
  });

  test("long names are cut to Discord's 100 chars", () => {
    const [choice] = searchChoices([track("a", { title: "x".repeat(200) })]);
    expect(choice?.name).toHaveLength(100);
    expect(choice?.name.endsWith("…")).toBe(true);
  });
});

describe("queue position autocomplete", () => {
  const queue = ["Alpha", "Beta", "Gamma"].map(
    (title, i): QueueItemDto => ({
      id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${i}`,
      track: track(`q${i}`, { title, artists: ["Band"] }),
      requestedBy: { userId: "123456789012345678", displayName: "Illia" },
      addedAt: 0,
    }),
  );

  test("lists positions with titles", () => {
    expect(queueChoices(queue, "")).toEqual([
      { name: "1. Band – Alpha", value: 1 },
      { name: "2. Band – Beta", value: 2 },
      { name: "3. Band – Gamma", value: 3 },
    ]);
  });

  test("filters by typed text or number", () => {
    expect(queueChoices(queue, "gam").map((c) => c.value)).toEqual([3]);
    expect(queueChoices(queue, "2").map((c) => c.value)).toEqual([2]);
  });
});
