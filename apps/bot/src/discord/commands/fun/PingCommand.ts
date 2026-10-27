import { SlashCommandBuilder } from "discord.js";
import { noticeCard } from "../../cards/card.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";

export class PingCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder().setName("ping").setDescription("Replies with Pong!");
  override readonly guildOnly = false;

  async execute(ctx: CommandContext): Promise<void> {
    await ctx.reply(noticeCard("brand", "🏓 Гена пидорас"));
  }
}
