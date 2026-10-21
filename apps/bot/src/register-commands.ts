/**
 * `bun run register`: overwrites the bot's slash commands without logging in.
 * Guild-scoped when DEV_GUILD_ID is set (instant), global otherwise (can take a while to show up).
 * Never both: that shows every command twice in the dev guild.
 *
 * `--clear-global` additionally removes all global commands, e.g. the ones the old
 * single-file bot registered, which would otherwise duplicate the dev guild's commands.
 */
import { REST, Routes } from "discord.js";
import { bootstrap } from "./bootstrap.ts";
import { buildApp } from "./main.ts";

const { config, logger } = await bootstrap();
const { commands } = buildApp(config, logger);
const { token, clientId, devGuildId } = config.discord;

const rest = new REST({ version: "10" }).setToken(token);
const body = commands.toJSON();

if (devGuildId) {
  await rest.put(Routes.applicationGuildCommands(clientId, devGuildId), { body });
  logger.info({ guildId: devGuildId, count: body.length }, "Registered guild commands");
} else {
  await rest.put(Routes.applicationCommands(clientId), { body });
  logger.info({ count: body.length }, "Registered global commands (may take a while to appear)");
}

if (process.argv.includes("--clear-global") && devGuildId) {
  await rest.put(Routes.applicationCommands(clientId), { body: [] });
  logger.info("Cleared global commands");
}
