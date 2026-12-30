import type { RelatedCache } from "../related/RelatedCache.ts";
import type { SearchCache } from "../search/SearchCache.ts";
import type { ResolvedInput, Track, TrackSource } from "../Track.ts";
import type { MusicSource, ResolveOptions, UrlShape } from "./MusicSource.ts";

/**
 * Picks a source for user input: a URL goes to the source that recognises it, free text goes
 * to the default source's search. (A `ytm:`/`yt:` prefix to force a source can be added here.)
 */
export class MusicSourceRegistry {
  private readonly sources = new Map<TrackSource, MusicSource>();

  constructor(
    sources: MusicSource[],
    private readonly defaultSource: TrackSource,
    private readonly cache?: SearchCache,
    private readonly relatedCache?: RelatedCache,
  ) {
    for (const source of sources) {
      if (this.sources.has(source.id)) throw new Error(`Duplicate music source "${source.id}"`);
      this.sources.set(source.id, source);
    }
    if (!this.sources.has(defaultSource)) {
      throw new Error(`Default music source "${defaultSource}" is not registered`);
    }
  }

  forUrl(input: string): MusicSource | null {
    for (const source of this.sources.values()) {
      if (source.inspectUrl(input)) return source;
    }
    return null;
  }

  /** What a URL points at (no I/O), or null for free text and unknown URLs. */
  inspectUrl(input: string): UrlShape | null {
    return this.forUrl(input)?.inspectUrl(input) ?? null;
  }

  /** URL → its track/playlist. Free text → the first search result, or null if none. */
  async resolveQuery(query: string, options?: ResolveOptions): Promise<ResolvedInput | null> {
    const source = this.forUrl(query);
    if (source) return source.resolve(query, options);
    const [first] = await this.search(query, 1);
    return first ? { kind: "track", track: first } : null;
  }

  getTrack(ref: { source: TrackSource; sourceId: string }): Promise<Track> {
    return this.get(ref.source).getTrack(ref.sourceId);
  }

  search(
    query: string,
    limit: number,
    sourceId: TrackSource = this.defaultSource,
  ): Promise<Track[]> {
    const source = this.get(sourceId);
    const load = () => source.search(query, limit);
    return this.cache ? this.cache.getOrLoad(sourceId, query, limit, load) : load();
  }

  related({ source, sourceId }: { source: TrackSource; sourceId: string }): Promise<Track[]> {
    const load = () => this.get(source).related(sourceId);
    return this.relatedCache ? this.relatedCache.getOrLoad(source, sourceId, load) : load();
  }

  private get(sourceId: TrackSource): MusicSource {
    const source = this.sources.get(sourceId);
    if (!source) throw new Error(`Unknown music source "${sourceId}"`);
    return source;
  }
}
