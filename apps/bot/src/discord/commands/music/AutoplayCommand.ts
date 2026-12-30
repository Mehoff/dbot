import { SlashCommandBuilder } from "discord.js";
import { autoplayCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class AutoplayCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("autoplay")
    .setDescription("Keep playing similar songs when the queue runs out")
    .addBooleanOption((option) =>
      option.setName("enabled").setDescription("On or off").setRequired(true),
    );

  async execute(ctx: CommandContext): Promise<void> {
    const enabled = ctx.options.getBoolean("enabled", true);
    const result = await this.controller.setAutoplay(ctx.actor, this.guildId(ctx), enabled);
    await ctx.reply(autoplayCard(unwrap(result).enabled), { ephemeral: true });
  }
}
