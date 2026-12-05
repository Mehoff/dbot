import { LOOP_MODES, type LoopMode } from "@hovorylka/shared";
import { SlashCommandBuilder } from "discord.js";
import { LOOP_LABELS, loopCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class LoopCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("loop")
    .setDescription("Repeat the track or the queue")
    .addStringOption((option) =>
      option
        .setName("mode")
        .setDescription("What to repeat")
        .setRequired(true)
        .addChoices(LOOP_MODES.map((mode) => ({ name: LOOP_LABELS[mode], value: mode }))),
    );

  async execute(ctx: CommandContext): Promise<void> {
    // Discord only sends one of the registered choices.
    const mode = ctx.options.getString("mode", true) as LoopMode;
    const result = await this.controller.setLoop(ctx.actor, this.guildId(ctx), mode);
    await ctx.reply(loopCard(unwrap(result).mode), { ephemeral: true });
  }
}
