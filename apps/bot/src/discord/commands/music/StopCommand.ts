import { SlashCommandBuilder } from "discord.js";
import type { PlayerController } from "../../../player/PlayerController.ts";
import { stopCard } from "../../cards/playerCards.ts";
import { UserFacingError } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";

export class StopCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("stop")
    .setDescription("Stop playback and clear the queue");

  constructor(private readonly controller: PlayerController) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    const result = await this.controller.stop(ctx.actor, ctx.requireGuild().id);
    if (!result.ok) throw new UserFacingError(result.error.message);
    await ctx.reply(stopCard(result.value));
  }
}
