import { type Client, DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { type Card, cardMessage } from "../cards/card.ts";

/** Where a panel message lives. */
export interface PanelRef {
  channelId: string;
  messageId: string;
}

/** The message or channel is gone, or the bot may no longer post there. */
export class PanelGoneError extends Error {
  override readonly name = "PanelGoneError";
}

/** The Discord calls the panel makes (tests fake them). */
export interface PanelMessenger {
  /** Throws PanelGoneError when the bot can't post in `channelId`. */
  send(channelId: string, card: Card): Promise<PanelRef>;
  /** Throws PanelGoneError when the message was deleted or became unreachable. */
  edit(ref: PanelRef, card: Card): Promise<void>;
  /** Already gone counts as done. */
  delete(ref: PanelRef): Promise<void>;
}

const GONE_CODES: ReadonlySet<number | string> = new Set([
  RESTJSONErrorCodes.UnknownChannel,
  RESTJSONErrorCodes.UnknownMessage,
  RESTJSONErrorCodes.MissingAccess,
  RESTJSONErrorCodes.MissingPermissions,
]);

export class DiscordPanelMessenger implements PanelMessenger {
  constructor(private readonly client: Client) {}

  async send(channelId: string, card: Card): Promise<PanelRef> {
    const channel = this.client.channels.cache.get(channelId);
    if (!channel?.isSendable()) throw new PanelGoneError(`Can't post in channel ${channelId}`);
    // Guild and DM channels return differently typed messages: only the id matters here.
    const message = await goneOnMissing<{ id: string }>(() => channel.send(cardMessage(card)));
    return { channelId, messageId: message.id };
  }

  async edit(ref: PanelRef, card: Card): Promise<void> {
    const channel = this.client.channels.cache.get(ref.channelId);
    if (!channel?.isTextBased()) throw new PanelGoneError(`Channel ${ref.channelId} is gone`);
    await goneOnMissing(() => channel.messages.edit(ref.messageId, cardMessage(card)));
  }

  async delete(ref: PanelRef): Promise<void> {
    const channel = this.client.channels.cache.get(ref.channelId);
    if (!channel?.isTextBased()) return;
    try {
      await goneOnMissing(() => channel.messages.delete(ref.messageId));
    } catch (error) {
      if (!(error instanceof PanelGoneError)) throw error;
    }
  }
}

/** Converts Discord's "unknown / no access" errors to PanelGoneError. */
async function goneOnMissing<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof DiscordAPIError && GONE_CODES.has(error.code)) {
      throw new PanelGoneError(error.message, { cause: error });
    }
    throw error;
  }
}
