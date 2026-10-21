import type {
  AutocompleteInteraction,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from "discord.js";
import type { CommandContext } from "./CommandContext.ts";

export type SlashCommandData =
  | SlashCommandBuilder
  | SlashCommandOptionsOnlyBuilder
  | SlashCommandSubcommandsOnlyBuilder;

export abstract class SlashCommand {
  abstract readonly data: SlashCommandData;
  /** Guild-only commands are hidden in DMs and rejected there at runtime. */
  readonly guildOnly: boolean = true;

  get name(): string {
    return this.data.name;
  }

  abstract execute(ctx: CommandContext): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}
