import type { ButtonInteraction } from "discord.js";
import type { PlayerController } from "../../player/PlayerController.ts";
import { actorOf } from "../actor.ts";
import { cardEdit, cardMessage, cardReply, errorCard } from "../cards/card.ts";
import { playResultCard } from "../cards/playerCards.ts";
import { addingCard, PROMPT_PREFIX } from "../cards/promptCards.ts";
import type { PanelControl } from "../panel/NowPlayingPanelManager.ts";
import { applyAnswer, type PlayPrompts } from "../prompts/PlayPrompts.ts";
import { UserFacingError } from "../UserFacingError.ts";
import { ButtonHandler } from "./ButtonHandler.ts";
import type { ParsedCustomId } from "./customId.ts";

/**
 * Answers to `/play`'s questions (`play:<answer>:<promptId>`). The ephemeral prompt turns into
 * "Adding…", the result is posted publicly (so the channel sees who queued what), and the prompt
 * goes away. A play error replaces the prompt instead.
 */
export class PlayPromptButton extends ButtonHandler {
  readonly prefix = PROMPT_PREFIX;

  constructor(
    private readonly controller: PlayerController,
    private readonly prompts: PlayPrompts,
    private readonly panels: PanelControl,
  ) {
    super();
  }

  async handle(interaction: ButtonInteraction, id: ParsedCustomId): Promise<void> {
    // take() first: a double click finds nothing the second time.
    const taken = this.prompts.take(id.arg ?? "", interaction.user.id);
    if (!taken) throw new UserFacingError("This choice has expired. Run /play again.");
    const prompt = applyAnswer(taken, id.action);
    if (!prompt) throw new UserFacingError("This button is no longer active.");

    await interaction.update(cardMessage(addingCard()));
    // The voice channel is picked now: the user may have moved since /play.
    const result = await this.controller.play(
      actorOf(interaction),
      prompt.guildId,
      { query: prompt.query },
      prompt.options,
    );
    if (!result.ok) {
      await interaction.editReply(cardEdit(errorCard(result.error.message)));
      return;
    }
    this.panels.follow(prompt.guildId, prompt.textChannelId);
    await interaction.followUp(cardReply(playResultCard(result.value)));
    await interaction.deleteReply();
  }
}
