import type { GuildDirectory } from "../GuildAccessService.ts";

const CHECKS = 12;
const DELAY_MS = 250;

/**
 * Discord sends the user back before the bot has published its new guild. Waits up to 3 seconds for
 * it, so the server list they land on already has it; if the bot is down, the list just comes without it.
 */
export async function waitForGuild(
  directory: Pick<GuildDirectory, "getBotGuildIds">,
  guildId: string,
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<void> {
  for (let check = 0; check < CHECKS; check++) {
    if ((await directory.getBotGuildIds()).includes(guildId)) return;
    await sleep(DELAY_MS);
  }
}
