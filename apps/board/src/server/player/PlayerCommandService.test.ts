import { describe, expect, test } from "bun:test";
import type { Actor, BridgeAction, BridgeReply, TrackDto } from "@hovorylka/shared";
import { ForbiddenError } from "../errors.ts";
import type { SessionUser } from "../GuildAccessService.ts";
import { PlayerCommandService } from "./PlayerCommandService.ts";

const GUILD = "876543210987654321";
const OTHER = "111111111111111111";
const user: SessionUser = { id: "u1", discordId: "123456789012345678", name: "Illia", image: null };
const ITEM = "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a50";

function setup(reply: Partial<BridgeReply> = {}) {
  const sent: Array<{ guildId: string; actor: Actor; action: BridgeAction }> = [];
  const service = new PlayerCommandService(
    {
      assertCanControl: async (_user, guildId) => {
        if (guildId !== GUILD) throw new ForbiddenError();
      },
      toActor: (u) => ({ userId: u.discordId, displayName: u.name }),
    },
    {
      send: async (guildId, actor, action) => {
        sent.push({ guildId, actor, action });
        return { v: 1, commandId: "c", ok: true, ...reply } as BridgeReply; // Tests set ok/error/data.
      },
    },
  );
  return { service, sent };
}

describe("PlayerCommandService.control", () => {
  test("sends a valid action with the session's actor", async () => {
    const { service, sent } = setup();
    expect(
      await service.control(user, GUILD, { type: "queueMove", itemId: ITEM, toIndex: 2 }),
    ).toEqual({
      ok: true,
      data: null,
    });
    expect(sent).toEqual([
      {
        guildId: GUILD,
        actor: { userId: user.discordId, displayName: "Illia" },
        action: { type: "queueMove", itemId: ITEM, toIndex: 2 },
      },
    ]);
  });

  test("hand-crafted input is rejected before anything is sent", async () => {
    const { service, sent } = setup();
    for (const [guildId, action] of [
      ["not-a-snowflake", { type: "pause" }],
      [GUILD, { type: "rm -rf" }],
      [GUILD, { type: "queueMove", itemId: "1", toIndex: -1 }],
      [GUILD, { type: "search", query: "x" }],
      [GUILD, { type: "related", track: { source: "youtube", sourceId: "x" } }],
    ] as const) {
      expect(await service.control(user, guildId, action)).toMatchObject({
        ok: false,
        code: "invalid",
      });
    }
    expect(sent).toHaveLength(0);
  });

  test("another guild is forbidden; no session is unauthenticated", async () => {
    const { service, sent } = setup();
    expect(await service.control(user, OTHER, { type: "skip" })).toMatchObject({
      ok: false,
      code: "forbidden",
    });
    expect(await service.control(null, GUILD, { type: "skip" })).toMatchObject({
      ok: false,
      code: "unauthenticated",
    });
    expect(sent).toHaveLength(0);
  });

  test("the bot's error comes back with its code and message", async () => {
    const { service } = setup({
      ok: false,
      error: { code: "nothing_playing", message: "Nothing is playing." },
    });
    expect(await service.control(user, GUILD, { type: "skip" })).toEqual({
      ok: false,
      code: "nothing_playing",
      message: "Nothing is playing.",
    });
  });
});

describe("PlayerCommandService.search", () => {
  test("returns the tracks; bad bot data is invalid", async () => {
    const track: TrackDto = {
      source: "youtube",
      sourceId: "abc",
      title: "T",
      artists: [],
      durationMs: 1,
      url: "https://music.youtube.com/watch?v=abc",
      isLive: false,
    };
    expect(
      await setup({ data: { tracks: [track] } }).service.search(user, GUILD, { query: "t" }),
    ).toEqual({
      ok: true,
      data: [track],
    });
    expect(
      await setup({ data: { nope: 1 } }).service.search(user, GUILD, { query: "t" }),
    ).toMatchObject({
      ok: false,
      code: "invalid",
    });
  });

  test("search sends a bounded limit", async () => {
    const { service, sent } = setup({ data: { tracks: [] } });
    await service.search(user, GUILD, { query: " q " });
    expect(sent[0]?.action).toEqual({ type: "search", query: "q", limit: 10 });
    expect(await service.search(user, GUILD, { query: "q", limit: 999 })).toMatchObject({
      code: "invalid",
    });
  });
});

describe("PlayerCommandService.related", () => {
  test("asks for one track and checks access", async () => {
    const { service, sent } = setup({ data: { tracks: [] } });
    const track = { source: "youtube", sourceId: "lYBUbBu4W08" } as const;
    expect(await service.related(user, GUILD, track)).toEqual({ ok: true, data: [] });
    expect(sent[0]?.action).toEqual({ type: "related", track });
    expect(await service.related(user, OTHER, track)).toMatchObject({ code: "forbidden" });
  });

  test("rejects ids that can't be a video", async () => {
    const { service, sent } = setup();
    for (const sourceId of ["", "a:b", "x".repeat(65)]) {
      expect(await service.related(user, GUILD, { source: "youtube", sourceId })).toMatchObject({
        code: "invalid",
      });
    }
    expect(sent).toHaveLength(0);
  });
});
