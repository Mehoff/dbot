import type { ResolvedInput, Track } from "../Track.ts";

export interface ResolveOptions {
  /** For a `watch?v=X&list=Y` URL: enqueue the whole list instead of just X. */
  playlist?: boolean;
}

/** A provider of tracks (search, URL → metadata). Knows nothing about streams or voice. */
export interface MusicSource {
  readonly id: Track["source"];
  /** True if `input` is a URL this source understands. */
  canHandle(input: string): boolean;
  resolve(input: string, options?: ResolveOptions): Promise<ResolvedInput>;
  /** Metadata for a known id (e.g. a dashboard search result). Throws `StreamUnavailableError`. */
  getTrack(sourceId: string): Promise<Track>;
  search(query: string, limit: number): Promise<Track[]>;
}
