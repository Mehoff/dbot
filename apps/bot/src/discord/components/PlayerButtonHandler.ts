import type { ButtonInteraction } from "discord.js";
import type { PlayerController } from "../../player/PlayerController.ts";
import { actorOf } from "../actor.ts";
import { cardReply } from "../cards/card.ts";
import { PANEL_PREFIX, queueCard } from "../cards/panelCards.ts";
import { nextLoopMode, stepVolume } from "../panel/panelControls.ts";
import { UserFacingError, unwrap } from "../UserFacingError.ts";
import { ButtonHandler } from "./ButtonHandler.ts";
import type { ParsedCustomId } from "./customId.ts";

/**
 * The Now Playing panel's buttons (`player:<action>[:<arg>]`). They acknowledge with
 * deferUpdate(): the panel redraws itself from the state event, and errors go to an ephemeral
 * follow-up through the interaction handler's edge catch.
 */
export class PlayerButtonHandler extends ButtonHandler {
  readonly prefix = PANEL_PREFIX;

  constructor(private readonly controller: PlayerController) {
    super();
  }

  async handle(interaction: ButtonInteraction, id: ParsedCustomId): Promise<void> {
    const { guildId } = interaction;
    if (!guildId) throw new UserFacingError("This button only works in a server.");
    const actor = actorOf(interaction);
    const snapshot = this.controller.getSnapshot(guildId);

    if (id.action === "queue") {
      await interaction.reply(cardReply(queueCard(snapshot, 1), { ephemeral: true }));
      return;
    }
    await interaction.deferUpdate();
    switch (id.action) {
      case "toggle":
        unwrap(
          snapshot.status === "playing"
            ? await this.controller.pause(actor, guildId)
            : await this.controller.resume(actor, guildId),
        );
        return;
      case "skip":
        unwrap(await this.controller.skip(actor, guildId));
        return;
      case "stop":
        unwrap(await this.controller.stop(actor, guildId));
        return;
      case "vol":
        unwrap(
          await this.controller.setVolume(
            actor,
            guildId,
            stepVolume(snapshot.volume, Number(id.arg)),
          ),
        );
        return;
      case "loop":
        unwrap(await this.controller.setLoop(actor, guildId, nextLoopMode(snapshot.loop)));
        return;
      case "autoplay":
        unwrap(await this.controller.setAutoplay(actor, guildId, !snapshot.autoplay));
        return;
      default:
        throw new UserFacingError("This button is no longer active.");
    }
  }
}
