import { type ContainerBuilder, hyperlink, subtext, userMention } from "discord.js";
import type { QueueItem } from "../../player/TrackQueue.ts";
import { addBody, type CardTone, container, divider, textDisplay } from "./card.ts";
import { durationLabel, escapeText } from "./format.ts";

export interface TrackCardOptions {
  tone: CardTone;
  /** Short label above the title, with its emoji: "▶️ Now playing". */
  heading: string;
  item: QueueItem;
  /** Extra meta parts shown between the duration and the requester. */
  meta?: readonly string[];
}

/** One track: artwork, linked title, artists/album, then a meta line. */
export function trackCard({ tone, heading, item, meta = [] }: TrackCardOptions): ContainerBuilder {
  const { track } = item;
  const subtitle = [...(track.artists.length > 0 ? [track.artists.join(", ")] : []), track.album]
    .filter((part) => part !== undefined)
    .map(escapeText)
    .join(" · ");
  const body = [subtext(heading), `### ${hyperlink(escapeText(track.title), track.url)}`, subtitle]
    .filter((line) => line !== "")
    .join("\n");
  const parts = [
    `⏱ ${durationLabel(track)}`,
    ...meta,
    item.requestedBy.origin === "autoplay"
      ? "♾️ Autoplay"
      : `Requested by ${userMention(item.requestedBy.userId)}`,
  ];
  return addBody(container(tone), body, track.artworkUrl)
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(textDisplay(subtext(parts.join(" · "))));
}
