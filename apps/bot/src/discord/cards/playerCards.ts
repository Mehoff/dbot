import type { LoopMode } from "@hovorylka/shared";
import { bold, channelMention, hyperlink, subtext, userMention } from "discord.js";
import { formatTrack } from "../../music/Track.ts";
import type { EnqueueResult, SkipResult, StopResult } from "../../player/GuildPlayer.ts";
import type { QueueItem } from "../../player/TrackQueue.ts";
import { type Card, noticeCard } from "./card.ts";
import { countLabel, escapeText, formatDuration } from "./format.ts";

export const LOOP_LABELS: Record<LoopMode, string> = {
  off: "➡️ Loop off",
  track: "🔂 Repeating the track",
  queue: "🔁 Repeating the queue",
};

/** `Artist – Title` as a bold link. */
export function trackLink(item: QueueItem): string {
  return bold(hyperlink(escapeText(formatTrack(item.track)), item.track.url));
}

/**
 * `/play`'s public reply: one compact card saying who queued what. The Now Playing panel carries
 * the details, so this doesn't repeat them.
 */
/**
 * `waiting`: songs in a queue that isn't playing (F15 "add, don't start"), shown with a hint to start it.
 */
export function playResultCard(
  { added, started, position }: EnqueueResult,
  options: { waiting?: number } = {},
): Card {
  const lines: string[] = [];
  const queued = added.filter((item) => item !== started);
  if (started) {
    // Nothing new started: a queue kept from before the bot left voice plays first.
    const resumed = queued.length === added.length;
    lines.push(
      resumed
        ? `▶️ Resuming the queue with ${trackLink(started)}`
        : `▶️ Playing ${trackLink(started)}`,
    );
  }
  const [only] = queued;
  if (only && queued.length === 1) {
    lines.push(`➕ Added ${trackLink(only)}${position ? ` · #${position} in queue` : ""}`);
  } else if (queued.length > 1) {
    // Live tracks count as 0, like TrackQueue.totalDurationMs.
    const totalMs = queued.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);
    lines.push(`➕ Added ${bold(countLabel(queued.length, "track"))} · ${formatDuration(totalMs)}`);
  }
  if (options.waiting) {
    lines.push(subtext(`⏸️ ${countLabel(options.waiting, "song")} waiting · use /resume to start`));
  }
  const requester = added[0]?.requestedBy;
  if (requester) lines.push(subtext(`Requested by ${userMention(requester.userId)}`));
  return noticeCard("success", lines.join("\n"));
}

export function skipCard({ skipped, next, autoplay }: SkipResult): Card {
  const upNext = next
    ? `Up next: ${escapeText(formatTrack(next.track))}`
    : autoplay
      ? "♾️ Autoplay is picking the next song"
      : "The queue is empty";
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

export const pausedCard = (): Card => noticeCard("success", "⏸️ Paused");
export const resumedCard = (): Card => noticeCard("success", "▶️ Resumed");
export const leftCard = (): Card =>
  noticeCard("success", `👋 Left the voice channel\n${subtext("The queue is kept")}`);
export const joinedCard = (channelId: string): Card =>
  noticeCard("success", `🔈 Joined ${channelMention(channelId)}`);
export const volumeCard = (volume: number, changed: boolean): Card =>
  noticeCard(
    "success",
    `${volume === 0 ? "🔇" : "🔊"} Volume ${changed ? "set to " : ""}${bold(`${volume}%`)}`,
  );
export const loopCard = (mode: LoopMode): Card => noticeCard("success", LOOP_LABELS[mode]);
export const autoplayCard = (enabled: boolean): Card =>
  noticeCard(
    "success",
    enabled
      ? `♾️ Autoplay is on\n${subtext("Similar songs play when the queue runs out")}`
      : "♾️ Autoplay is off",
  );
export const shuffledCard = (count: number): Card =>
  noticeCard("success", `🔀 Shuffled ${countLabel(count, "track")}`);
export const clearedCard = (count: number): Card =>
  noticeCard("success", `🧹 Cleared ${countLabel(count, "track")} from the queue`);
export const removedCard = (item: QueueItem): Card =>
  noticeCard("success", `🗑️ Removed ${trackLink(item)}`);
export const movedCard = (item: QueueItem, position: number): Card =>
  noticeCard("success", `↕️ Moved ${trackLink(item)} to #${position}`);
export const panelMovedCard = (): Card => noticeCard("success", "📌 The player panel is now here");
