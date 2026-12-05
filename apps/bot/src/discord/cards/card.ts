import {
  ContainerBuilder,
  type InteractionEditReplyOptions,
  type InteractionReplyOptions,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from "discord.js";

export const CARD_TONES = ["brand", "success", "warning", "error"] as const;
export type CardTone = (typeof CARD_TONES)[number];

/** Container accent colors (the bar on the card's left edge). */
export const CARD_COLORS: Record<CardTone, number> = {
  brand: 0x7c5cff,
  success: 0x3ba55d,
  warning: 0xf0b232,
  error: 0xed4245,
};

/** The body of a Components V2 message: every bot reply is built from one. */
export type Card = readonly ContainerBuilder[];

export function container(tone: CardTone): ContainerBuilder {
  return new ContainerBuilder().setAccentColor(CARD_COLORS[tone]);
}

export function textDisplay(content: string): TextDisplayBuilder {
  return new TextDisplayBuilder().setContent(content);
}

export function divider(): SeparatorBuilder {
  return new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
}

/** Adds `content` to the container, next to a thumbnail when there's one. */
export function addBody(
  target: ContainerBuilder,
  content: string,
  thumbnailUrl?: string,
): ContainerBuilder {
  if (!thumbnailUrl) return target.addTextDisplayComponents(textDisplay(content));
  return target.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(textDisplay(content))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnailUrl)),
  );
}

/** A one-line card: confirmations and notices. */
export function noticeCard(tone: CardTone, content: string): Card {
  return [container(tone).addTextDisplayComponents(textDisplay(content))];
}

export function errorCard(message: string): Card {
  return noticeCard("error", `❌ ${message}`);
}

// Mentions render as name pills but never notify: card text includes user input (8-ball questions).
const NO_PINGS: { parse: [] } = { parse: [] };

export function cardReply(
  card: Card,
  options: { ephemeral?: boolean } = {},
): InteractionReplyOptions {
  return {
    components: [...card],
    flags: options.ephemeral
      ? [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
      : MessageFlags.IsComponentsV2,
    allowedMentions: NO_PINGS,
  };
}

/** For a deferred reply: still empty, so it can take the V2 flag. Ephemerality was fixed by the defer. */
export function cardEdit(card: Card): InteractionEditReplyOptions {
  return cardMessage(card);
}

export interface CardMessage {
  components: ContainerBuilder[];
  flags: MessageFlags.IsComponentsV2;
  allowedMentions: { parse: [] };
}

/**
 * A plain channel message (the Now Playing panel) or a button's in-place update. A V2 message
 * can't go back to `content`/`embeds`, so every edit sends the flag and the components again.
 */
export function cardMessage(card: Card): CardMessage {
  return { components: [...card], flags: MessageFlags.IsComponentsV2, allowedMentions: NO_PINGS };
}
