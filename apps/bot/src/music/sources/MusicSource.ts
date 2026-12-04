import type { ResolvedInput, Track } from "../Track.ts";

export const PLAYLIST_CHOICES = ["all", "single"] as const;
/** For a URL that carries a playlist: the whole list, or just its video (a bare playlist link: its first track). */
export type PlaylistChoice = (typeof PLAYLIST_CHOICES)[number];

export interface ResolveOptions {
  /** Unset: a video link (even with `&list=`) plays the video, a playlist link the whole list. */
  playlist?: PlaylistChoice;
}

/** What a URL points at, read from the URL alone (no I/O). */
export type UrlShape = "track" | "track_in_playlist" | "playlist";

/** A provider of tracks (search, URL → metadata). Knows nothing about streams or voice. */
export interface MusicSource {
  readonly id: Track["source"];
  /** Null if `input` isn't a URL this source understands. */
  inspectUrl(input: string): UrlShape | null;
  resolve(input: string, options?: ResolveOptions): Promise<ResolvedInput>;
  /** Metadata for a known id (e.g. a dashboard search result). Throws `StreamUnavailableError`. */
  getTrack(sourceId: string): Promise<Track>;
  search(query: string, limit: number): Promise<Track[]>;
}
