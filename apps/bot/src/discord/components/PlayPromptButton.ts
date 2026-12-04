import type { ButtonInteraction } from "discord.js";
import type { PlayerController } from "../../player/PlayerController.ts";
import { actorOf } from "../actor.ts";
import { cardEdit, cardMessage, cardReply, errorCard } from "../cards/card.ts";
import { playResultCard } from "../cards/playerCards.ts";
import { addingCard, PROMPT_PREFIX, questionCard } from "../cards/promptCards.ts";
import { toPlayInput } from "../commands/music/autocompleteChoices.ts";
import type { PanelControl } from "../panel/NowPlayingPanelManager.ts";
import { applyAnswer, type PlayPrompts, waitingCount } from "../prompts/PlayPrompts.ts";
import { UserFacingError } from "../UserFacingError.ts";
import { ButtonHandler } from "./ButtonHandler.ts";
import type { ParsedCustomId } from "./customId.ts";

/**
 * Answers to `/play`'s questions (`play:<answer>:<promptId>`). With another question left, the
 * same ephemeral message asks it. Otherwise the prompt turns into "Adding…", the result is posted
 * publicly (so the channel sees who queued what), and the prompt goes away. A play error replaces
 * the prompt instead (and leaves a kept queue untouched).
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
    const promptId = id.arg ?? "";
    // take() first: a double click finds nothing the second time.
    const taken = this.prompts.take(promptId, interaction.user.id);
    if (!taken) throw new UserFacingError("This choice has expired. Run /play again.");
    const prompt = applyAnswer(taken, id.action);
    if (!prompt) throw new UserFacingError("This button is no longer active.");

    const [next] = prompt.pending;
    if (next) {
      this.prompts.reopen(promptId, prompt);
      const snapshot = this.controller.getSnapshot(prompt.guildId);
      const shape = this.controller.inspectQuery(prompt.query);
      await interaction.update(cardMessage(questionCard(next, promptId, { snapshot, shape })));
      return;
    }

    await interaction.update(cardMessage(addingCard()));
    // Applied to the state at press time, and the voice channel is picked now (the user may have moved).
    const result = await this.controller.play(
      actorOf(interaction),
      prompt.guildId,
      toPlayInput(prompt.query),
      prompt.options,
    );
    if (!result.ok) {
      await interaction.editReply(cardEdit(errorCard(result.error.message)));
      return;
    }
    this.panels.follow(prompt.guildId, prompt.textChannelId);
    const waiting = waitingCount(this.controller.getSnapshot(prompt.guildId));
    await interaction.followUp(cardReply(playResultCard(result.value, { waiting })));
    await interaction.deleteReply();
  }
}
