import { type AutocompleteInteraction, SlashCommandBuilder } from "discord.js";
import { playerError } from "../../../player/playerError.ts";
import { removedCard } from "../../cards/playerCards.ts";
import { UserFacingError, unwrap } from "../../UserFacingError.ts";
import type { CommandContext } from "../CommandContext.ts";
import { queueChoices } from "./autocompleteChoices.ts";
import { MusicCommand } from "./MusicCommand.ts";

export class RemoveCommand extends MusicCommand {
  readonly data = new SlashCommandBuilder()
    .setName("remove")
    .setDescription("Remove a track from the queue")
    .addIntegerOption((option) =>
      option
        .setName("position")
        .setDescription("Position in the queue")
        .setRequired(true)
        .setMinValue(1)
        .setAutocomplete(true),
    );

  async execute(ctx: CommandContext): Promise<void> {
    const guildId = this.guildId(ctx);
    // Positions go stale as the queue moves on: resolve to the item id right away.
    const item =
      this.controller.getSnapshot(guildId).queue[ctx.options.getInteger("position", true) - 1];
    if (!item) throw new UserFacingError(playerError("item_not_found").message);
    unwrap(await this.controller.removeItem(ctx.actor, guildId, item.id));
    await ctx.reply(removedCard(item), { ephemeral: true });
  }

  override async autocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const queue = interaction.guildId ? this.controller.getSnapshot(interaction.guildId).queue : [];
    await interaction.respond(queueChoices(queue, String(interaction.options.getFocused())));
  }
}
