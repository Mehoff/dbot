import { describe, expect, test } from "bun:test";
import { ComponentType, MessageFlags } from "discord.js";
import type { Track } from "../../music/Track.ts";
import type { QueueItem } from "../../player/TrackQueue.ts";
import { CARD_COLORS, type Card, cardEdit, cardReply, errorCard } from "./card.ts";
import { playResultCard, skipCard, stopCard } from "./playerCards.ts";

const USER_ID = "123456789012345678";

function item(sourceId: string, overrides: Partial<Track> = {}): QueueItem {
  return {
    id: `item-${sourceId}`,
    track: {
      source: "youtube",
      sourceId,
      title: `Title ${sourceId}`,
      artists: ["Artist"],
      durationMs: 225_000,
      url: `https://music.youtube.com/watch?v=${sourceId}`,
      isLive: false,
      ...overrides,
    },
    requestedBy: { userId: USER_ID, displayName: "Illia" },
    addedAt: 0,
  };
}

type Json = { type: number; content?: string; components?: Json[]; accent_color?: number };

/** Every text display's content in a container, in order (sections included). */
function texts(component: Json): string[] {
  if (component.type === ComponentType.TextDisplay) return [component.content ?? ""];
  return (component.components ?? []).flatMap(texts);
}

const render = (card: Card) => card.map((container) => container.toJSON() as Json);

describe("playResultCard", () => {
  const link = (id: string) =>
    `**[Artist – Title ${id}](https://music.youtube.com/watch?v=${id})**`;
  const requested = `-# Requested by <@${USER_ID}>`;

  test("a started track is one compact success line with the requester", () => {
    const started = item("a", { artworkUrl: "https://i.ytimg.com/a.jpg" });
    const cards = render(playResultCard({ added: [started], started, position: null }));

    expect(cards).toHaveLength(1);
    expect(cards[0]?.accent_color).toBe(CARD_COLORS.success);
    expect(texts(cards[0] as Json)).toEqual([`▶️ Playing ${link("a")}\n${requested}`]);
  });

  test("a queued track shows its queue position", () => {
    const [card] = render(playResultCard({ added: [item("a")], started: null, position: 3 }));
    expect(texts(card as Json)).toEqual([`➕ Added ${link("a")} · #3 in queue\n${requested}`]);
  });

  test("a playlist shows the started track and the count of the rest", () => {
    const added = Array.from({ length: 8 }, (_, i) => item(`t${i + 1}`));
    const [card] = render(playResultCard({ added, started: added[0] ?? null, position: 1 }));
    expect(texts(card as Json)).toEqual([
      `▶️ Playing ${link("t1")}\n➕ Added **7 tracks** · 26:15\n${requested}`,
    ]);
  });

  test("a resumed queue says so before what was added", () => {
    const kept = item("old");
    const [card] = render(playResultCard({ added: [item("new")], started: kept, position: 2 }));
    expect(texts(card as Json)[0]).toBe(
      `▶️ Resuming the queue with ${link("old")}\n➕ Added ${link("new")} · #2 in queue\n${requested}`,
    );
  });

  test("titles are escaped inside the link", () => {
    const started = item("a", { title: "Song [Live]" });
    const [card] = render(playResultCard({ added: [started], started, position: null }));
    expect(texts(card as Json)[0]).toContain("[Artist – Song \\[Live\\]](");
  });

  test("songs added without starting say how to start them", () => {
    const result = { added: [item("a")], started: null, position: 6 };
    const [card] = render(playResultCard(result, { waiting: 6 }));
    expect(texts(card as Json)[0]?.split("\n")).toEqual([
      `➕ Added ${link("a")} · #6 in queue`,
      "-# ⏸️ 6 songs waiting · use /resume to start",
      requested,
    ]);
  });
});

describe("skipCard / stopCard", () => {
  test("skip names the skipped track and what's next", () => {
    const [card] = render(skipCard({ skipped: item("a"), next: item("b"), autoplay: false }));
    expect(texts(card as Json)).toEqual([
      "⏭️ Skipped **Artist – Title a**\n-# Up next: Artist – Title b",
    ]);
  });

  test("skip on the last track says the queue is empty", () => {
    const [card] = render(skipCard({ skipped: item("a"), next: null, autoplay: false }));
    expect(texts(card as Json)[0]).toEndWith("-# The queue is empty");
  });

  test("skip on the last track with autoplay on says a song is coming", () => {
    const [card] = render(skipCard({ skipped: item("a"), next: null, autoplay: true }));
    expect(texts(card as Json)[0]).toEndWith("-# ♾️ Autoplay is picking the next song");
  });

  test("stop says how many tracks were cleared", () => {
    expect(texts(render(stopCard({ cleared: 1 }))[0] as Json)[0]).toBe(
      "⏹️ Stopped playback\n-# Cleared 1 track from the queue",
    );
    expect(texts(render(stopCard({ cleared: 0 }))[0] as Json)[0]).toEndWith(
      "The queue was already empty",
    );
  });
});

describe("card payloads", () => {
  test("replies are V2, never ping, and ephemeral on request", () => {
    const card = errorCard("Nope.");
    expect(cardReply(card)).toMatchObject({
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    expect(cardReply(card, { ephemeral: true }).flags).toEqual([
      MessageFlags.IsComponentsV2,
      MessageFlags.Ephemeral,
    ]);
    expect(cardEdit(card).flags).toBe(MessageFlags.IsComponentsV2);
    expect(render(card)[0]).toMatchObject({ accent_color: CARD_COLORS.error });
    expect(texts(render(card)[0] as Json)).toEqual(["❌ Nope."]);
  });
});
