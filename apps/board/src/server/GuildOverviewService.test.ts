import { describe, expect, test } from "bun:test";
import type { GuildMeta, PlayerSnapshot } from "@hovorylka/shared";
import type { AccessibleGuild, SessionUser } from "./GuildAccessService.ts";
import { GuildOverviewService } from "./GuildOverviewService.ts";

const user: SessionUser = { id: "u1", discordId: "123456789012345678", name: "Illia", image: null };
const A = "100000000000000001";
const C = "100000000000000003";

const meta: GuildMeta = {
  v: 1,
  guildId: A,
  name: "A",
  iconUrl: null,
  voiceChannels: [
    {
      id: "200000000000000001",
      name: "Music",
      position: 0,
      userLimit: 0,
      canJoin: true,
      members: 2,
    },
  ],
  updatedAt: 0,
};

const snapshot = {
  status: "playing",
  voiceChannelId: "200000000000000001",
  current: { track: { title: "Song", artists: ["Band"], artworkUrl: "https://i.ytimg.com/a.jpg" } },
  queue: [{}, {}],
} as unknown as PlayerSnapshot; // Only the fields the card reads.

function setup(botOnline: boolean) {
  const accessible: AccessibleGuild[] = [{ id: A, name: "A", iconUrl: null, meta }];
  const calls: string[] = [];
  const service = new GuildOverviewService(
    {
      listAccessibleGuilds: async (_user, options) => {
        calls.push(`accessible refresh=${Boolean(options?.refresh)}`);
        return accessible;
      },
      listInvitableGuilds: async () => {
        calls.push("invitable");
        return [{ id: C, name: "C", iconUrl: null }];
      },
    },
    { isBotOnline: async () => botOnline, getSnapshots: async (ids) => ids.map(() => snapshot) },
    "999999999999999999",
  );
  return { service, calls };
}

describe("GuildOverviewService", () => {
  test("cards from snapshots + meta, invites per guild, accessible loaded first", async () => {
    const { service, calls } = setup(true);
    const overview = await service.load(user, { refresh: true });
    expect(overview.guilds).toEqual([
      {
        id: A,
        name: "A",
        iconUrl: null,
        status: "playing",
        track: { title: "Song", artists: ["Band"], artworkUrl: "https://i.ytimg.com/a.jpg" },
        voiceChannelName: "Music",
        queueLength: 2,
      },
    ]);
    expect(overview.invitable[0]?.inviteUrl).toContain(`guild_id=${C}`);
    expect(overview.inviteUrl).not.toContain("guild_id");
    expect(calls).toEqual(["accessible refresh=true", "invitable"]);
  });

  test("bot offline marks every card offline", async () => {
    const { service } = setup(false);
    const overview = await service.load(user);
    expect(overview.botOnline).toBe(false);
    expect(overview.guilds[0]).toMatchObject({ status: "offline", track: null, queueLength: 0 });
  });
});
