import { SlashCommandBuilder } from "discord.js";
import { queueCard } from "../../cards/panelCards.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class QueueCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("queue")
    .setDescription("Show the queue")
    .addIntegerOption((option) =>
      option.setName("page").setDescription("Page number").setMinValue(1),
    );

  async execute(ctx: CommandContext): Promise<void> {
    const snapshot = this.controller.getSnapshot(this.guildId(ctx));
    await ctx.reply(queueCard(snapshot, ctx.options.getInteger("page") ?? 1), { ephemeral: true });
  }
}
