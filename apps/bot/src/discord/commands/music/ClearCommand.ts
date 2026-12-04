import { SlashCommandBuilder } from "discord.js";
import { clearedCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class ClearCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("clear")
    .setDescription("Clear the queue (the current track keeps playing)");

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    const count = this.controller.getSnapshot(guildId).queue.length;
    unwrap(await this.controller.clear(ctx.actor, guildId));
    await ctx.reply(clearedCard(count), { ephemeral: true });
  }
}
