import "server-only";
import { randomUUID } from "node:crypto";
import { env } from "../env.ts";
import { discordTokens } from "./auth/session.ts";
import { BridgeClient } from "./bridge/BridgeClient.ts";
import { DiscordUserGuildsService } from "./discord/DiscordUserGuildsService.ts";
import { GuildAccessService } from "./GuildAccessService.ts";
import { GuildOverviewService } from "./GuildOverviewService.ts";
import { PlayerCommandService } from "./player/PlayerCommandService.ts";
import { bridgeRedis, bridgeSubscriber, jsonCache } from "./redis.ts";

function create() {
  const bridge = new BridgeClient(bridgeRedis, bridgeSubscriber, {
    instanceId: `board-${randomUUID()}`,
    newId: randomUUID,
  });
  const userGuilds = new DiscordUserGuildsService(discordTokens, jsonCache);
  const guildAccess = new GuildAccessService(userGuilds, bridge);
  const overview = new GuildOverviewService(guildAccess, bridge, env().DISCORD_CLIENT_ID);
  const commands = new PlayerCommandService(guildAccess, bridge);
  return { bridge, userGuilds, guildAccess, overview, commands };
}

const store = globalThis as typeof globalThis & { __hovorylkaServices?: ReturnType<typeof create> };

/** The board's composition root: one instance of each per Node process (survives dev HMR). */
export function services() {
  store.__hovorylkaServices ??= create();
  return store.__hovorylkaServices;
}
