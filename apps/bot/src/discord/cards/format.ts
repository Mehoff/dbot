import { escapeMarkdown } from "discord.js";
import type { Track } from "../../music/Track.ts";

/** `3:45`, or `1:02:03` from an hour up. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

export function durationLabel(track: Track): string {
  return track.durationMs === null ? "🔴 Live" : formatDuration(track.durationMs);
}

/** Makes text from YouTube (titles, artists) render literally inside card markdown. */
export function escapeText(text: string): string {
  // escapeMarkdown leaves brackets alone, and a `]` in a title would end a masked link early.
  return escapeMarkdown(text, { heading: true, bulletedList: true, numberedList: true }).replace(
    /[[\]]/g,
    "\\$&",
  );
}

/** `1 track`, `3 tracks`. */
export function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
