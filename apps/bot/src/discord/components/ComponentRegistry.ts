import type { ButtonHandler } from "./ButtonHandler.ts";
import { isValidSegment, type ParsedCustomId, parseCustomId } from "./customId.ts";

export interface ResolvedButton {
  handler: ButtonHandler;
  id: ParsedCustomId;
}

export class ComponentRegistry {
  private readonly buttons = new Map<string, ButtonHandler>();

  register(handler: ButtonHandler): this {
    if (this.buttons.has(handler.prefix)) {
      throw new Error(`Button prefix "${handler.prefix}" is already registered`);
    }
    if (!isValidSegment(handler.prefix)) {
      throw new Error(`Invalid button prefix "${handler.prefix}"`);
    }
    this.buttons.set(handler.prefix, handler);
    return this;
  }

  /** Routes a button customId to its handler, or null if it's malformed or unknown. */
  resolveButton(customId: string): ResolvedButton | null {
    const id = parseCustomId(customId);
    if (!id) return null;
    const handler = this.buttons.get(id.prefix);
    return handler ? { handler, id } : null;
  }
}
