import { type ContainerBuilder, hyperlink, subtext, userMention } from "discord.js";
import { formatTrack } from "../../music/Track.ts";
import type { QueueItem } from "../../player/TrackQueue.ts";
import { addBody, type CardTone, container, divider, textDisplay } from "./card.ts";
import { countLabel, durationLabel, escapeText, formatDuration } from "./format.ts";

/** How many titles a list card shows before "…and N more". */
const LIST_PREVIEW_SIZE = 5;

export interface TrackCardOptions {
  tone: CardTone;
  /** Short label above the title, with its emoji: "▶️ Now playing". */
  heading: string;
  item: QueueItem;
  /** 1-based queue position, for an item that was queued rather than started. */
  position?: number | null;
}

export function trackCard({ tone, heading, item, position }: TrackCardOptions): ContainerBuilder {
  const { track } = item;
  const subtitle = [...(track.artists.length > 0 ? [track.artists.join(", ")] : []), track.album]
    .filter((part) => part !== undefined)
    .map(escapeText)
    .join(" · ");
  const body = [subtext(heading), `### ${hyperlink(escapeText(track.title), track.url)}`, subtitle]
    .filter((line) => line !== "")
    .join("\n");
  const meta = [
    `⏱ ${durationLabel(track)}`,
    ...(position ? [`#${position} in queue`] : []),
    `Requested by ${userMention(item.requestedBy.userId)}`,
  ];
  return addBody(container(tone), body, track.artworkUrl)
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(textDisplay(subtext(meta.join(" · "))));
}

export interface TrackListCardOptions {
  tone: CardTone;
  heading: string;
  items: readonly QueueItem[];
}

/** Several items at once (a playlist): the first few titles and the total duration. */
export function trackListCard({ tone, heading, items }: TrackListCardOptions): ContainerBuilder {
  const lines = items
    .slice(0, LIST_PREVIEW_SIZE)
    .map(
      (item, index) =>
        `${index + 1}. ${escapeText(formatTrack(item.track))} · ${durationLabel(item.track)}`,
    );
  if (items.length > LIST_PREVIEW_SIZE) {
    lines.push(subtext(`…and ${items.length - LIST_PREVIEW_SIZE} more`));
  }
  const body = [subtext(heading), `### ${countLabel(items.length, "track")}`, ...lines].join("\n");

  // Live tracks count as 0, like TrackQueue.totalDurationMs.
  const totalMs = items.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);
  const requester = items[0]?.requestedBy;
  const meta = [
    `⏱ ${formatDuration(totalMs)} total`,
    ...(requester ? [`Requested by ${userMention(requester.userId)}`] : []),
  ];
  return addBody(container(tone), body, items[0]?.track.artworkUrl)
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(textDisplay(subtext(meta.join(" · "))));
}
