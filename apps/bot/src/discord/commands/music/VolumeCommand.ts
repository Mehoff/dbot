import { MAX_VOLUME } from "@hovorylka/shared";
import { SlashCommandBuilder } from "discord.js";
import { volumeCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class VolumeCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("volume")
    .setDescription("Show or set the volume")
    .addIntegerOption((option) =>
      option
        .setName("level")
        .setDescription(`0–${MAX_VOLUME} (leave empty to see the current volume)`)
        .setMinValue(0)
        .setMaxValue(MAX_VOLUME),
    );

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    const level = ctx.options.getInteger("level");
    if (level === null) {
      await ctx.reply(volumeCard(this.controller.getSnapshot(guildId).volume, false), {
        ephemeral: true,
      });
      return;
    }
    const { volume } = unwrap(await this.controller.setVolume(ctx.actor, guildId, level));
    await ctx.reply(volumeCard(volume, true), { ephemeral: true });
  }
}
