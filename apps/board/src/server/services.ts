import "server-only";
import { randomUUID } from "node:crypto";
import { env } from "../env.ts";
import { discordTokens } from "./auth/session.ts";
import { BridgeClient } from "./bridge/BridgeClient.ts";
import { db } from "./db.ts";
import { DiscordUserGuildsService } from "./discord/DiscordUserGuildsService.ts";
import { ErrorLogService } from "./errorLog/ErrorLogService.ts";
import { GuildAccessService } from "./GuildAccessService.ts";
import { GuildOverviewService } from "./GuildOverviewService.ts";
import { HistoryService } from "./history/HistoryService.ts";
import { PlayerCommandService } from "./player/PlayerCommandService.ts";
import { bridgeRedis, bridgeSubscriber, jsonCache } from "./redis.ts";

function create() {
  const bridge = new BridgeClient(bridgeRedis, bridgeSubscriber, {
    instanceId: `board-${randomUUID()}`,
    newId: randomUUID,
  });
  const userGuilds = new DiscordUserGuildsService(discordTokens, jsonCache);
  const guildAccess = new GuildAccessService(userGuilds, bridge);
  const overview = new GuildOverviewService(
    guildAccess,
    bridge,
    env().DISCORD_CLIENT_ID,
    new URL("/api/guilds/added", env().BETTER_AUTH_URL).href,
  );
  const commands = new PlayerCommandService(guildAccess, bridge);
  const history = new HistoryService(db());
  const errorLog = new ErrorLogService(db());
  return { bridge, userGuilds, guildAccess, overview, commands, history, errorLog };
}

const store = globalThis as typeof globalThis & { __hovorylkaServices?: ReturnType<typeof create> };

/** The board's composition root: one instance of each per Node process (survives dev HMR). */
export function services() {
  store.__hovorylkaServices ??= create();
  return store.__hovorylkaServices;
}
