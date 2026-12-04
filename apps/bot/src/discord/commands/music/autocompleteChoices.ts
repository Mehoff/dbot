import type { QueueItemDto } from "@hovorylka/shared";
import type { ApplicationCommandOptionChoiceData } from "discord.js";
import { formatTrack, type Track } from "../../../music/Track.ts";
import type { PlayInput } from "../../../player/PlayerController.ts";
import { durationLabel } from "../../cards/format.ts";

/** `/play` autocomplete values: `ytm:<videoId>` plays exactly the song that was picked. */
const PICKED_PREFIX = "ytm:";
/** Discord's limit for a choice's name and value. */
const CHOICE_MAX_LENGTH = 100;
/** Discord shows at most 25 choices. */
const MAX_CHOICES = 25;
export const MIN_SEARCH_LENGTH = 2;

/** What `/play`'s query option means: a picked autocomplete choice, or text / a URL to resolve. */
export function toPlayInput(query: string): PlayInput {
  const videoId = query.startsWith(PICKED_PREFIX) ? query.slice(PICKED_PREFIX.length) : "";
  return videoId ? { track: { source: "youtube", sourceId: videoId } } : { query };
}

/** A URL resolves on its own: searching for it would only show unrelated songs. */
export function wantsSearch(query: string): boolean {
  const trimmed = query.trim();
  return trimmed.length >= MIN_SEARCH_LENGTH && !/^https?:\/\//i.test(trimmed);
}

/** `Title · Artist · 3:45`, cut to Discord's limit. */
export function searchChoices(
  tracks: readonly Track[],
): ApplicationCommandOptionChoiceData<string>[] {
  return tracks.slice(0, MAX_CHOICES).map((track) => ({
    name: truncate([track.title, ...track.artists.slice(0, 1), durationLabel(track)].join(" · ")),
    value: `${PICKED_PREFIX}${track.sourceId}`,
  }));
}

/** `/remove` and `/move` positions: `3. Artist – Title`, filtered by what's typed (a number or text). */
export function queueChoices(
  queue: readonly QueueItemDto[],
  typed: string,
): ApplicationCommandOptionChoiceData<number>[] {
  const needle = typed.trim().toLowerCase();
  return queue
    .map((item, i) => ({ name: truncate(`${i + 1}. ${formatTrack(item.track)}`), value: i + 1 }))
    .filter((choice) => needle === "" || choice.name.toLowerCase().includes(needle))
    .slice(0, MAX_CHOICES);
}

function truncate(text: string): string {
  return text.length <= CHOICE_MAX_LENGTH ? text : `${text.slice(0, CHOICE_MAX_LENGTH - 1)}…`;
}
