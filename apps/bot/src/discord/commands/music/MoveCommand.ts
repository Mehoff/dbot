import { type AutocompleteInteraction, SlashCommandBuilder } from "discord.js";
import { playerError } from "../../../player/playerError.ts";
import { movedCard } from "../../cards/playerCards.ts";
import { UserFacingError, unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { queueChoices } from "./autocompleteChoices.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class MoveCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("move")
    .setDescription("Move a track to another place in the queue")
    .addIntegerOption((option) =>
      option
        .setName("from")
        .setDescription("The track's position")
        .setRequired(true)
        .setMinValue(1)
        .setAutocomplete(true),
    )
    .addIntegerOption((option) =>
      option.setName("to").setDescription("Its new position").setRequired(true).setMinValue(1),
    );

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    const { queue } = this.controller.getSnapshot(guildId);
    const item = queue[ctx.options.getInteger("from", true) - 1];
    if (!item) throw new UserFacingError(playerError("item_not_found").message);
    const to = Math.min(ctx.options.getInteger("to", true), queue.length);
    unwrap(await this.controller.moveItem(ctx.actor, guildId, item.id, to - 1));
    await ctx.reply(movedCard(item, to), { ephemeral: true });
  }

  override async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const queue = interaction.guildId ? this.controller.getSnapshot(interaction.guildId).queue : [];
    await interaction.respond(queueChoices(queue, String(interaction.options.getFocused())));
  }
}
