import { z } from "zod";

/**
 * An immutable, serializable description of something playable. Never holds a stream URL:
 * those are resolved at play time (they expire and are bound to the resolving IP).
 * F06 mirrors this as `TrackDto` in @hovorylka/shared.
 */
export const TrackSchema = z.object({
  source: z.enum(["youtube"]),
  /** videoId for YouTube. */
  sourceId: z.string().min(1),
  title: z.string(),
  artists: z.array(z.string()),
  album: z.string().optional(),
  /** null for live streams. */
  durationMs: z.number().int().nonnegative().nullable(),
  artworkUrl: z.url().optional(),
  url: z.url(),
  isLive: z.boolean(),
});
export type Track = Readonly<z.infer<typeof TrackSchema>>;
export type TrackSource = Track["source"];

export type ResolvedInput =
  | { kind: "track"; track: Track }
  | { kind: "playlist"; name: string; tracks: Track[]; truncated: boolean };

export function formatTrack(track: Track): string {
  return track.artists.length > 0 ? `${track.artists.join(", ")} – ${track.title}` : track.title;
}
