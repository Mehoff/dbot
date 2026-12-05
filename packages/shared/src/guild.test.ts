import { describe, expect, test } from "bun:test";
import { GUILD_ID } from "./__fixtures__/samples.ts";
import { type GuildMeta, GuildMetaSchema } from "./guild.ts";

const meta: GuildMeta = {
  v: 1,
  guildId: GUILD_ID,
  name: "Friends",
  iconUrl: null,
  voiceChannels: [
    {
      id: "111111111111111111",
      name: "General",
      position: 0,
      userLimit: 0,
      canJoin: true,
      members: 2,
    },
  ],
  updatedAt: 1_761_000_000_000,
};

describe("GuildMetaSchema", () => {
  test("round-trips guild meta through JSON", () => {
    expect(GuildMetaSchema.parse(JSON.parse(JSON.stringify(meta)))).toEqual(meta);
  });

  test("rejects a negative member count", () => {
    const voiceChannels = meta.voiceChannels.map((channel) => ({ ...channel, members: -1 }));
    expect(GuildMetaSchema.safeParse({ ...meta, voiceChannels }).success).toBe(false);
  });
});
