import { SlashCommandBuilder } from "discord.js";
import { shuffledCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class ShuffleCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder().setName("shuffle").setDescription("Shuffle the queue");

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    unwrap(await this.controller.shuffle(ctx.actor, guildId));
    await ctx.reply(shuffledCard(this.controller.getSnapshot(guildId).queue.length), {
      ephemeral: true,
    });
  }
}
