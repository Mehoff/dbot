import { SlashCommandBuilder } from "discord.js";
import type { PlayerController } from "../../../player/PlayerController.ts";
import { skipCard } from "../../cards/playerCards.ts";
import { UserFacingError } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";

export class SkipCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("skip")
    .setDescription("Skip the current track");

  constructor(private readonly controller: PlayerController) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    const result = await this.controller.skip(ctx.actor, ctx.requireGuild().id);
    if (!result.ok) throw new UserFacingError(result.error.message);
    await ctx.reply(skipCard(result.value));
  }
}
