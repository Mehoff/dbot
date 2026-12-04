import "server-only";
import { randomUUID } from "node:crypto";
import { discordTokens } from "./auth/session.ts";
import { BridgeClient } from "./bridge/BridgeClient.ts";
import { DiscordUserGuildsService } from "./discord/DiscordUserGuildsService.ts";
import { GuildAccessService } from "./GuildAccessService.ts";
import { bridgeRedis, bridgeSubscriber, jsonCache } from "./redis.ts";

function create() {
  const bridge = new BridgeClient(bridgeRedis, bridgeSubscriber, {
    instanceId: `board-${randomUUID()}`,
    newId: randomUUID,
  });
  const userGuilds = new DiscordUserGuildsService(discordTokens, jsonCache);
  return { bridge, userGuilds, guildAccess: new GuildAccessService(userGuilds, bridge) };
}

const store = globalThis as typeof globalThis & { __hovorylkaServices?: ReturnType<typeof create> };

/** The board's composition root: one instance of each per Node process (survives dev HMR). */
export function services() {
  store.__hovorylkaServices ??= create();
  return store.__hovorylkaServices;
}
