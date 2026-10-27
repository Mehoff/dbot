import {
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  Events,
  type Interaction,
  type RepliableInteraction,
} from "discord.js";
import type { Logger } from "../../core/Logger.ts";
import { cardReply, errorCard } from "../cards/card.ts";
import { CommandContext } from "../commands/CommandContext.ts";
import type { CommandRegistry } from "../commands/CommandRegistry.ts";
import type { ComponentRegistry } from "../components/ComponentRegistry.ts";
import { UserFacingError } from "../UserFacingError.ts";
import { DiscordEvent } from "./DiscordEvent.ts";

const GENERIC_ERROR = "Something went wrong. Try again in a moment.";

/**
 * Routes interactions to commands and component handlers. Every handler runs inside a
 * try/catch, so one guild's failure only ever produces an ephemeral error for that user.
 */
export class InteractionCreateEvent extends DiscordEvent<Events.InteractionCreate> {
  readonly name = Events.InteractionCreate;

  constructor(
    private readonly commands: CommandRegistry,
    private readonly components: ComponentRegistry,
    private readonly logger: Logger,
  ) {
    super();
  }

  async execute(interaction: Interaction): Promise<void> {
    if (interaction.isChatInputCommand()) {
      await this.onCommand(interaction);
    } else if (interaction.isAutocomplete()) {
      await this.onAutocomplete(interaction);
    } else if (interaction.isButton()) {
      await this.onButton(interaction);
    }
  }

  private async onCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    const log = this.loggerFor(interaction, { command: interaction.commandName });
    const command = this.commands.get(interaction.commandName);
    if (!command) {
      log.warn("Unknown command (stale registration?)");
      await this.replyError(interaction, "This command no longer exists.", log);
      return;
    }
    if (command.guildOnly && !interaction.inGuild()) {
      await this.replyError(interaction, "This command only works in a server.", log);
      return;
    }
    try {
      await command.execute(new CommandContext(interaction, log));
    } catch (error) {
      await this.handleError(interaction, error, log);
    }
  }

  private async onAutocomplete(interaction: AutocompleteInteraction): Promise<void> {
    const log = this.loggerFor(interaction, { command: interaction.commandName });
    const command = this.commands.get(interaction.commandName);
    try {
      await command?.autocomplete?.(interaction);
    } catch (error) {
      log.error({ err: error }, "Autocomplete failed");
      if (!interaction.responded) {
        await interaction.respond([]).catch(() => {});
      }
    }
  }

  private async onButton(interaction: ButtonInteraction): Promise<void> {
    const log = this.loggerFor(interaction, { customId: interaction.customId });
    const resolved = this.components.resolveButton(interaction.customId);
    if (!resolved) {
      log.debug("No handler for button");
      await this.replyError(interaction, "This button is no longer active.", log);
      return;
    }
    try {
      await resolved.handler.handle(interaction, resolved.id);
    } catch (error) {
      await this.handleError(interaction, error, log);
    }
  }

  private async handleError(
    interaction: RepliableInteraction,
    error: unknown,
    log: Logger,
  ): Promise<void> {
    if (error instanceof UserFacingError) {
      await this.replyError(interaction, error.message, log);
      return;
    }
    log.error({ err: error }, "Interaction handler failed");
    await this.replyError(interaction, GENERIC_ERROR, log);
  }

  private async replyError(
    interaction: RepliableInteraction,
    content: string,
    log: Logger,
  ): Promise<void> {
    const options = cardReply(errorCard(content), { ephemeral: true });
    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(options);
      } else {
        await interaction.reply(options);
      }
    } catch (error) {
      // Usually the interaction token expired (> 3s without a defer). Nothing left to tell the user.
      log.warn({ err: error }, "Could not send error reply");
    }
  }

  private loggerFor(interaction: Interaction, extra: Record<string, string>): Logger {
    return this.logger.child({
      guildId: interaction.guildId ?? undefined,
      userId: interaction.user.id,
      ...extra,
    });
  }
}
