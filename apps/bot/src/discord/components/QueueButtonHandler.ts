import type { ButtonInteraction } from "discord.js";
import type { PlayerController } from "../../player/PlayerController.ts";
import { cardMessage } from "../cards/card.ts";
import { QUEUE_PREFIX, queueCard } from "../cards/panelCards.ts";
import { UserFacingError } from "../UserFacingError.ts";
import { ButtonHandler } from "./ButtonHandler.ts";
import type { ParsedCustomId } from "./customId.ts";

/** `/queue`'s paging buttons (`queue:page:<n>`): redraws the same ephemeral message. */
export class QueueButtonHandler extends ButtonHandler {
  readonly prefix = QUEUE_PREFIX;

  constructor(private readonly controller: PlayerController) {
    super();
  }

  async handle(interaction: ButtonInteraction, id: ParsedCustomId): Promise<void> {
    const { guildId } = interaction;
    if (!guildId) throw new UserFacingError("This button only works in a server.");
    const page = Number(id.arg);
    if (id.action !== "page" || !Number.isInteger(page)) {
      throw new UserFacingError("This button is no longer active.");
    }
    await interaction.update(cardMessage(queueCard(this.controller.getSnapshot(guildId), page)));
  }
}
