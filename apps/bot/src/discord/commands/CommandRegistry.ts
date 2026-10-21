import {
  InteractionContextType,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from "discord.js";
import type { SlashCommand } from "./SlashCommand.ts";

export class CommandRegistry {
  private readonly commands = new Map<string, SlashCommand>();

  register(command: SlashCommand): this {
    if (this.commands.has(command.name)) {
      throw new Error(`Slash command "${command.name}" is already registered`);
    }
    this.commands.set(command.name, command);
    return this;
  }

  get(name: string): SlashCommand | undefined {
    return this.commands.get(name);
  }

  all(): SlashCommand[] {
    return [...this.commands.values()];
  }

  /** Request body for the Discord "bulk overwrite commands" endpoint. */
  toJSON(): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
    return this.all().map((command) => {
      const json = command.data.toJSON();
      return command.guildOnly ? { ...json, contexts: [InteractionContextType.Guild] } : json;
    });
  }
}
