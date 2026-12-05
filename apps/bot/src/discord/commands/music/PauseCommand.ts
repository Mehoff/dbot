import { SlashCommandBuilder } from "discord.js";
import { pausedCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class PauseCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder().setName("pause").setDescription("Pause playback");

  async execute(ctx: CommandContext): Promise<void> {
    unwrap(await this.controller.pause(ctx.actor, this.guildId(ctx)));
    await ctx.reply(pausedCard(), { ephemeral: true });
  }
}
