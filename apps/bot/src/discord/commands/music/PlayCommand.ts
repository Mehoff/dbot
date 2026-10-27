import { SlashCommandBuilder } from "discord.js";
import type { PlayerController } from "../../../player/PlayerController.ts";
import { playResultCard } from "../../cards/playerCards.ts";
import { UserFacingError } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { SlashCommand } from "../SlashCommand.ts";

/** Minimal for now: F07 adds autocomplete, `next`/`playlist` options and the panel. */
export class PlayCommand extends SlashCommand {
  readonly data = new SlashCommandBuilder()
    .setName("play")
    .setDescription("Play a song, or add it to the queue")
    .addStringOption((option) =>
      option
        .setName("query")
        .setDescription("Search text or a YouTube / YouTube Music URL")
        .setRequired(true),
    );

  constructor(private readonly controller: PlayerController) {
    super();
  }

  async execute(ctx: CommandContext): Promise<void> {
    const guild = ctx.requireGuild();
    // Resolving the query (and joining voice) can take a few seconds.
    await ctx.defer();
    const result = await this.controller.play(
      ctx.actor,
      guild.id,
      { query: ctx.options.getString("query", true) },
      { textChannelId: ctx.interaction.channelId },
    );
    if (!result.ok) throw new UserFacingError(result.error.message);
    await ctx.reply(playResultCard(result.value));
  }
}
