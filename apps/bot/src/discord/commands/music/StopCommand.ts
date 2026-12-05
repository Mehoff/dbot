import { SlashCommandBuilder } from "discord.js";
import { stopCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class StopCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("stop")
    .setDescription("Stop playback and clear the queue");

  async execute(ctx: CommandContext): Promise<void> {
    const result = await this.controller.stop(ctx.actor, this.guildId(ctx));
    await ctx.reply(stopCard(unwrap(result)), { ephemeral: true });
  }
}
