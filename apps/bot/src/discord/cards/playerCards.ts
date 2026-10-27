import { bold, type ContainerBuilder, subtext } from "discord.js";
import { formatTrack } from "../../music/Track.ts";
import type { EnqueueResult, SkipResult, StopResult } from "../../player/GuildPlayer.ts";
import type { QueueItem } from "../../player/TrackQueue.ts";
import { type Card, noticeCard } from "./card.ts";
import { countLabel, escapeText } from "./format.ts";
import { trackCard, trackListCard } from "./trackCards.ts";

const ADDED_HEADING = "➕ Added to the queue";

export function playResultCard({ added, started, position }: EnqueueResult): Card {
  if (!started) return [addedCard(added, position)];
  const queued = added.filter((item) => item !== started);
  // Nothing new started: a queue kept from before the bot left voice plays first.
  const resumed = queued.length === added.length;
  const nowPlaying = trackCard({
    tone: "brand",
    heading: resumed ? "▶️ Resuming the queue" : "▶️ Now playing",
    item: started,
  });
  return queued.length > 0 ? [nowPlaying, addedCard(queued, position)] : [nowPlaying];
}

function addedCard(items: readonly QueueItem[], position: number | null): ContainerBuilder {
  const [only] = items;
  if (only && items.length === 1) {
    return trackCard({ tone: "success", heading: ADDED_HEADING, item: only, position });
  }
  return trackListCard({ tone: "success", heading: ADDED_HEADING, items });
}

export function skipCard({ skipped, next }: SkipResult): Card {
  const upNext = next ? `Up next: ${escapeText(formatTrack(next.track))}` : "The queue is empty";
  return noticeCard(
    "success",
    `⏭️ Skipped ${bold(escapeText(formatTrack(skipped.track)))}\n${subtext(upNext)}`,
  );
}

export function stopCard({ cleared }: StopResult): Card {
  const detail =
    cleared > 0
      ? `Cleared ${countLabel(cleared, "track")} from the queue`
      : "The queue was already empty";
  return noticeCard("success", `⏹️ Stopped playback\n${subtext(detail)}`);
}
