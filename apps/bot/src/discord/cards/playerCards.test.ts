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
  test("a started track is a brand 'Now playing' card with artwork, link and requester", () => {
    const started = item("a", { album: "Album", artworkUrl: "https://i.ytimg.com/a.jpg" });
    const [card, ...rest] = render(playResultCard({ added: [started], started, position: null }));

    expect(rest).toEqual([]);
    expect(card?.accent_color).toBe(CARD_COLORS.brand);
    expect(card?.components?.[0]?.type).toBe(ComponentType.Section);
    const [body, meta] = texts(card as Json);
    expect(body).toBe(
      "-# ▶️ Now playing\n### [Title a](https://music.youtube.com/watch?v=a)\nArtist · Album",
    );
    expect(meta).toBe(`-# ⏱ 3:45 · Requested by <@${USER_ID}>`);
  });

  test("a track without artwork has no thumbnail section", () => {
    const started = item("a");
    const [card] = render(playResultCard({ added: [started], started, position: null }));
    expect(card?.components?.[0]?.type).toBe(ComponentType.TextDisplay);
  });

  test("a queued track is a success card with its queue position", () => {
    const [card] = render(playResultCard({ added: [item("a")], started: null, position: 3 }));
    expect(card?.accent_color).toBe(CARD_COLORS.success);
    const [body, meta] = texts(card as Json);
    expect(body).toStartWith("-# ➕ Added to the queue\n");
    expect(meta).toBe(`-# ⏱ 3:45 · #3 in queue · Requested by <@${USER_ID}>`);
  });

  test("a live track shows Live instead of a duration", () => {
    const started = item("a", { durationMs: null, isLive: true });
    const [card] = render(playResultCard({ added: [started], started, position: null }));
    expect(texts(card as Json)[1]).toStartWith("-# ⏱ 🔴 Live ·");
  });

  test("a playlist shows the started track, then the rest as a capped list", () => {
    const added = Array.from({ length: 8 }, (_, i) => item(`t${i + 1}`));
    const cards = render(playResultCard({ added, started: added[0] ?? null, position: 1 }));

    expect(cards.map((card) => card.accent_color)).toEqual([
      CARD_COLORS.brand,
      CARD_COLORS.success,
    ]);
    const [body, meta] = texts(cards[1] as Json);
    expect(body?.split("\n")).toEqual([
      "-# ➕ Added to the queue",
      "### 7 tracks",
      "1. Artist – Title t2 · 3:45",
      "2. Artist – Title t3 · 3:45",
      "3. Artist – Title t4 · 3:45",
      "4. Artist – Title t5 · 3:45",
      "5. Artist – Title t6 · 3:45",
      "-# …and 2 more",
    ]);
    expect(meta).toBe(`-# ⏱ 26:15 total · Requested by <@${USER_ID}>`);
  });

  test("a resumed queue says so and lists what was added", () => {
    const kept = item("old");
    const cards = render(playResultCard({ added: [item("new")], started: kept, position: 2 }));
    expect(texts(cards[0] as Json)[0]).toStartWith("-# ▶️ Resuming the queue\n");
    expect(texts(cards[1] as Json)[1]).toContain("#2 in queue");
  });

  test("titles are escaped inside the link", () => {
    const started = item("a", { title: "Song [Live]" });
    const [card] = render(playResultCard({ added: [started], started, position: null }));
    expect(texts(card as Json)[0]).toContain(
      "### [Song \\[Live\\]](https://music.youtube.com/watch?v=a)",
    );
  });
});

describe("skipCard / stopCard", () => {
  test("skip names the skipped track and what's next", () => {
    const [card] = render(skipCard({ skipped: item("a"), next: item("b") }));
    expect(texts(card as Json)).toEqual([
      "⏭️ Skipped **Artist – Title a**\n-# Up next: Artist – Title b",
    ]);
  });

  test("skip on the last track says the queue is empty", () => {
    const [card] = render(skipCard({ skipped: item("a"), next: null }));
    expect(texts(card as Json)[0]).toEndWith("-# The queue is empty");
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
