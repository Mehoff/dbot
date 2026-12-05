import { SlashCommandBuilder } from "discord.js";
import { resumedCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class ResumeCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("resume")
    .setDescription("Resume playback, or start the kept queue");

  async execute(ctx: CommandContext): Promise<void> {
    unwrap(await this.controller.resume(ctx.actor, this.guildId(ctx)));
    await ctx.reply(resumedCard(), { ephemeral: true });
  }
}
