import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot, QueueItemDto } from "@hovorylka/shared";
import { ComponentType } from "discord.js";
import { idleSnapshot } from "../../player/GuildPlayer.ts";
import type { Card } from "./card.ts";
import { keptQueuePromptCard, playlistPromptCard } from "./promptCards.ts";

const item = (title: string, n: number): QueueItemDto => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  track: {
    source: "youtube",
    sourceId: `t${n}`,
    title,
    artists: ["Queen"],
    durationMs: 354_000,
    url: `https://music.youtube.com/watch?v=t${n}`,
    isLive: false,
  },
  requestedBy: { userId: "123456789012345678", displayName: "Illia" },
  addedAt: 0,
});

type Json = {
  type: number;
  content?: string;
  components?: Json[];
  custom_id?: string;
  label?: string;
};
const all = (c: Json): Json[] => [c, ...(c.components ?? []).flatMap(all)];
const flat = (card: Card) => card.flatMap((c) => all(c.toJSON() as Json));

describe("prompt cards", () => {
  test("the kept-queue question names the head, where it stopped, and the rest", () => {
    const snapshot: PlayerSnapshot = {
      ...idleSnapshot("876543210987654321", 50, 0),
      queue: [item("Bohemian Rhapsody", 1), ...[2, 3, 4, 5].map((n) => item(`Song ${n}`, n))],
      resumeAtMs: 151_000,
    };
    const parts = flat(keptQueuePromptCard("p1", snapshot));
    const text = parts.find((c) => c.type === ComponentType.TextDisplay)?.content ?? "";
    expect(text.split("\n")[0]).toBe(
      "📜 There are 5 songs left from before: **Queen – Bohemian Rhapsody** (stopped at 2:31) and 4 more.",
    );
    expect(parts.filter((c) => c.type === ComponentType.Button).map((b) => b.custom_id)).toEqual([
      "play:resume:p1",
      "play:replace:p1",
      "play:add:p1",
    ]);
  });

  test("a bare playlist link offers its first track instead of 'this video'", () => {
    const labels = (card: Card) =>
      flat(card)
        .filter((c) => c.type === ComponentType.Button)
        .map((b) => b.label);
    expect(labels(playlistPromptCard("p", "playlist"))).toEqual([
      "Whole playlist",
      "Just the first track",
    ]);
    expect(labels(playlistPromptCard("p", "track_in_playlist"))[1]).toBe("Just this video");
  });
});
