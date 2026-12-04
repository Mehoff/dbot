import { SlashCommandBuilder } from "discord.js";
import { skipCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class SkipCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Skip the current track");

  async execute(ctx: CommandContext): Promise<void> {
    const result = await this.controller.skip(ctx.actor, this.guildId(ctx));
    await ctx.reply(skipCard(unwrap(result)), { ephemeral: true });
  }
}
