import type { TrackDto } from "./player.ts";

/**
 * Same song, whatever its id or version: YouTube lists a song, its video, "(Live)" and
 * "(2022 Remaster)" separately. For suggestions only (F21, F22), where hiding a different song that
 * shares its name ("Intro (Part 2)") costs nothing.
 */
export function songKey({ title, artists }: Pick<TrackDto, "title" | "artists">): string {
  const name = title.replace(/\([^)]*\)|\[[^\]]*\]/g, "").trim() || title.trim();
  return `${name}\0${(artists[0] ?? "").trim()}`.replace(/\s+/g, " ").toLowerCase();
}
