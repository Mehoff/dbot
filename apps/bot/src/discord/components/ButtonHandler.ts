import type { ButtonInteraction } from "discord.js";
import type { ParsedCustomId } from "./customId.ts";

/** Handles every button whose customId starts with `<prefix>:`. */
export abstract class ButtonHandler {
  abstract readonly prefix: string;
  abstract handle(interaction: ButtonInteraction, id: ParsedCustomId): Promise<void>;
}
