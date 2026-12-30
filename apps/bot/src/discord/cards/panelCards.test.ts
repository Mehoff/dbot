import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot, QueueItemDto } from "@hovorylka/shared";
import { ComponentType } from "discord.js";
import { idleSnapshot } from "../../player/GuildPlayer.ts";
import type { Card } from "./card.ts";
import { nowPlayingCard, queueCard } from "./panelCards.ts";

const GUILD_ID = "876543210987654321";
const USER_ID = "123456789012345678";

const item = (n: number, durationMs: number | null = 180_000): QueueItemDto => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a${String(n).padStart(2, "0")}`,
  track: {
    source: "youtube",
    sourceId: `t${n}`,
    title: `Title ${n}`,
    artists: ["Artist"],
    durationMs,
    url: `https://music.youtube.com/watch?v=t${n}`,
    isLive: durationMs === null,
  },
  requestedBy: { userId: USER_ID, displayName: "Illia" },
  addedAt: 0,
});

const snapshot = (overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot => ({
  ...idleSnapshot(GUILD_ID, 80, 1_000),
  status: "playing",
  voiceChannelId: "111111111111111111",
  current: item(1),
  queue: [item(2), item(3), item(4), item(5)],
  // 1:00 into a 3:00 track at t=1000s: it ends at t=1120s.
  positionMs: 60_000,
  positionUpdatedAt: 1_000_000,
  loop: "queue",
  ...overrides,
});

type Json = {
  type: number;
  content?: string;
  components?: Json[];
  custom_id?: string;
  disabled?: boolean;
  url?: string;
};

const render = (card: Card) => card.map((container) => container.toJSON() as Json);

function all(component: Json): Json[] {
  return [component, ...(component.components ?? []).flatMap(all)];
}
const texts = (card: Card) =>
  render(card)
    .flatMap(all)
    .filter((c) => c.type === ComponentType.TextDisplay)
    .map((c) => c.content ?? "");
const buttons = (card: Card) =>
  render(card)
    .flatMap(all)
    .filter((c) => c.type === ComponentType.Button);

describe("nowPlayingCard", () => {
  test("shows the track, when it ends, the player settings and what's next", () => {
    const lines = texts(nowPlayingCard(snapshot()));
    expect(lines[0]).toStartWith("-# ▶️ Now playing\n### [Title 1](");
    expect(lines[1]).toBe(`-# ⏱ 3:00 · ends <t:1120:R> · Requested by <@${USER_ID}>`);
    expect(lines[2]).toBe("-# 🔊 80% · 🔁 Repeating the queue · 📜 4 tracks · 12:00");
    expect(lines[3]?.split("\n")).toEqual([
      "**Up next**",
      "1. Artist – Title 2 · 3:00",
      "2. Artist – Title 3 · 3:00",
      "3. Artist – Title 4 · 3:00",
      "-# …and 1 more",
    ]);
  });

  test("a paused track has no end time and says why it's paused", () => {
    const paused = texts(nowPlayingCard(snapshot({ status: "paused", pausedReason: "user" })));
    expect(paused[0]).toStartWith("-# ⏸️ Paused\n");
    expect(paused[1]).not.toContain("ends");
    const alone = texts(nowPlayingCard(snapshot({ status: "paused", pausedReason: "alone" })));
    expect(alone[0]).toStartWith("-# ⏸️ Paused: nobody is listening\n");
  });

  test("a live track has no end time", () => {
    expect(texts(nowPlayingCard(snapshot({ current: item(1, null) })))[1]).not.toContain("ends");
  });

  test("says when autoplay is on, and who picked the song", () => {
    const current = item(1);
    current.requestedBy = { ...current.requestedBy, origin: "autoplay" };
    const lines = texts(nowPlayingCard(snapshot({ autoplay: true, current })));
    expect(lines[1]).toEndWith("· ♾️ Autoplay");
    expect(lines[2]).toContain(" · ♾️ Autoplay · ");
  });

  test("shows the last error", () => {
    const lastError = { code: "removed" as const, message: "Gone.", at: 0 };
    expect(texts(nowPlayingCard(snapshot({ lastError }))).at(-1)).toBe("-# ⚠️ Gone.");
  });

  test("buttons carry player actions; the toggle follows the status", () => {
    const ids = buttons(nowPlayingCard(snapshot())).map((b) => b.custom_id);
    expect(ids).toEqual([
      "player:toggle",
      "player:skip",
      "player:stop",
      "player:loop",
      "player:queue",
      "player:vol:-10",
      "player:vol:+10",
      "player:autoplay",
    ]);
    expect(buttons(nowPlayingCard(snapshot())).every((b) => !b.disabled)).toBe(true);
  });

  test("links the dashboard when it has a URL", () => {
    const link = buttons(nowPlayingCard(snapshot(), { boardUrl: "https://hovo.example/" })).at(-1);
    expect(link?.url).toBe(`https://hovo.example/guilds/${GUILD_ID}`);
  });

  test("in voice with nothing playing, it points at the kept queue", () => {
    const card = nowPlayingCard(snapshot({ status: "connected", current: null }));
    expect(texts(card)[0]).toBe(
      "-# 🔈 In voice\n### Nothing playing\n-# 4 tracks kept in the queue: press ▶️ to start",
    );
    const skip = buttons(card).find((b) => b.custom_id === "player:skip");
    expect(skip?.disabled).toBe(true);
  });

  test("idle disables every button but the dashboard link", () => {
    const card = nowPlayingCard(snapshot({ status: "idle", current: null, queue: [] }), {
      boardUrl: "https://hovo.example",
    });
    expect(texts(card)).toEqual(["-# ⏹️ Not playing\n### Nothing playing\n-# Use /play to start"]);
    const [link, ...rest] = buttons(card).reverse();
    expect(link?.disabled).toBeFalsy();
    expect(rest.every((b) => b.disabled)).toBe(true);
  });
});

describe("queueCard", () => {
  const long = snapshot({ queue: Array.from({ length: 23 }, (_, i) => item(i + 2)) });

  test("shows one page of ten with positions and the total", () => {
    const lines = texts(queueCard(long, 2));
    expect(lines[1]?.split("\n")[0]).toBe("11. Artist – Title 12 · 3:00");
    expect(lines[1]?.split("\n")).toHaveLength(10);
    expect(lines[2]).toBe("-# 23 tracks · 1:09:00 total · page 2/3");
  });

  test("pages are clamped and the edge buttons disabled", () => {
    const last = queueCard(long, 99);
    expect(texts(last)[2]).toEndWith("page 3/3");
    expect(buttons(last).map((b) => [b.custom_id, b.disabled])).toEqual([
      ["queue:page:2", false],
      ["queue:page:4", true],
    ]);
  });

  test("a short queue has no paging", () => {
    const card = queueCard(snapshot(), 1);
    expect(buttons(card)).toEqual([]);
    expect(texts(card)[2]).toBe("-# 4 tracks · 12:00 total");
  });

  test("an empty queue says so", () => {
    const lines = texts(queueCard(snapshot({ current: null, queue: [] }), 1));
    expect(lines[0]).toBe("-# 📜 Queue\nNothing playing");
    expect(lines[1]).toBe("-# The queue is empty");
  });
});
