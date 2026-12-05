import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot } from "@hovorylka/shared";
import { BOT_PERMISSIONS, botInviteUrl, toGuildCard } from "./model.ts";

const guild = { id: "100000000000000001", name: "Guild", iconUrl: null };
const snap = (fields: Partial<PlayerSnapshot>) =>
  ({ status: "idle", voiceChannelId: null, current: null, queue: [], ...fields }) as PlayerSnapshot; // Card reads only these.

describe("toGuildCard", () => {
  test("no snapshot yet is idle", () => {
    expect(toGuildCard(guild, null, null, true)).toMatchObject({ status: "idle", track: null });
  });

  test("connected without a track reads as idle, keeping queue and channel id lookups safe", () => {
    const card = toGuildCard(
      guild,
      snap({ status: "connected", voiceChannelId: "200000000000000001" }),
      null,
      true,
    );
    expect(card).toMatchObject({ status: "idle", voiceChannelName: null, queueLength: 0 });
  });

  test("a kept queue after leaving shows its length", () => {
    const queue = [{}, {}, {}] as PlayerSnapshot["queue"]; // Length only.
    expect(toGuildCard(guild, snap({ queue }), null, true).queueLength).toBe(3);
  });
});

describe("botInviteUrl", () => {
  test("locked to a guild, with the bot's scopes and permissions", () => {
    const url = new URL(botInviteUrl("999999999999999999", guild.id));
    expect(url.searchParams.get("scope")).toBe("bot applications.commands");
    expect(url.searchParams.get("permissions")).toBe("3165184");
    expect(url.searchParams.get("disable_guild_select")).toBe("true");
    expect(BOT_PERMISSIONS).toBe(3165184n);
  });
});
