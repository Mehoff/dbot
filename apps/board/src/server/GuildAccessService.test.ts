import { describe, expect, test } from "bun:test";
import type { GuildMeta, UserGuild } from "@hovorylka/shared";
import { ForbiddenError } from "./errors.ts";
import {
  canManage,
  GuildAccessService,
  type GuildDirectory,
  type SessionUser,
} from "./GuildAccessService.ts";

const user: SessionUser = { id: "u1", discordId: "123456789012345678", name: "Illia", image: null };

const A = "100000000000000001";
const B = "100000000000000002";
const C = "100000000000000003";
const D = "100000000000000004";

const mine: UserGuild[] = [
  { id: A, name: "Zeta (old name)", icon: "abc", owner: false, permissions: "0" },
  { id: B, name: "Alpha", icon: null, owner: false, permissions: "0" },
  { id: C, name: "Managed", icon: "a_anim", owner: false, permissions: String(1 << 5) },
  { id: D, name: "Just a member", icon: null, owner: false, permissions: "104320577" },
];

function setup(botIds: string[], metas: Record<string, GuildMeta> = {}) {
  const directory: GuildDirectory = {
    getBotGuildIds: async () => botIds,
    getGuildMetas: async (ids) => ids.map((id) => metas[id] ?? null),
  };
  return new GuildAccessService({ list: async () => mine }, directory);
}

describe("GuildAccessService", () => {
  test("accessible = my guilds ∩ the bot's, with the bot's fresher name, sorted", async () => {
    const meta: GuildMeta = {
      v: 1,
      guildId: A,
      name: "Zeta",
      iconUrl: "https://cdn/x.png",
      voiceChannels: [],
      updatedAt: 0,
    };
    const service = setup([A, B, "999999999999999999"], { [A]: meta });
    expect(await service.listAccessibleGuilds(user)).toEqual([
      { id: B, name: "Alpha", iconUrl: null, meta: null },
      { id: A, name: "Zeta", iconUrl: "https://cdn/x.png", meta },
    ]);
  });

  test("invitable = guilds I can manage where the bot isn't", async () => {
    const service = setup([A]);
    expect(await service.listInvitableGuilds(user)).toEqual([
      { id: C, name: "Managed", iconUrl: `https://cdn.discordapp.com/icons/${C}/a_anim.gif` },
    ]);
  });

  test("control needs both memberships", async () => {
    const service = setup([A, "999999999999999999"]);
    await expect(service.assertCanControl(user, A)).resolves.toBeUndefined();
    // I'm in B but the bot isn't; the bot is in 999… but I'm not.
    await expect(service.assertCanControl(user, B)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.assertCanControl(user, "999999999999999999")).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  test("the actor is the Discord identity from the session", () => {
    expect(
      setup([]).toActor({ ...user, image: "https://cdn.discordapp.com/avatars/1/a.png" }),
    ).toEqual({
      userId: "123456789012345678",
      displayName: "Illia",
      avatarUrl: "https://cdn.discordapp.com/avatars/1/a.png",
      origin: "dashboard",
    });
    expect(setup([]).toActor(user)).not.toHaveProperty("avatarUrl");
  });

  test("owner, administrator and manage-guild can manage", () => {
    const base = { id: A, name: "", icon: null, owner: false };
    expect(canManage({ ...base, owner: true, permissions: "0" })).toBe(true);
    expect(canManage({ ...base, permissions: "8" })).toBe(true);
    expect(canManage({ ...base, permissions: "32" })).toBe(true);
    expect(canManage({ ...base, permissions: "104320577" })).toBe(false);
  });
});
