import { SlashCommandBuilder } from "discord.js";
import { leftCard } from "../../cards/playerCards.ts";
import { unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class LeaveCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("leave")
    .setDescription("Leave the voice channel (the queue is kept)");

  async execute(ctx: CommandContext): Promise<void> {
    unwrap(await this.controller.leave(ctx.actor, this.guildId(ctx)));
    await ctx.reply(leftCard(), { ephemeral: true });
  }
}
