import { keys } from "@hovorylka/shared";
import { z } from "zod";
import type { Logger } from "../../core/Logger.ts";
import type { KeyValueStore } from "../search/SearchCache.ts";
import { type Track, TrackSchema, type TrackSource } from "../Track.ts";
import { watchUrl } from "../watchUrl.ts";

const TTL_SECONDS = 2 * 60 * 60;

/** Only what can't be worked out again: the source is in the key, the URL follows from the id. */
const StoredTracks = z.array(
  TrackSchema.pick({
    sourceId: true,
    title: true,
    artists: true,
    durationMs: true,
    artworkUrl: true,
  }),
);

/**
 * Similar songs per track (F21), in Redis for two hours and shared by every guild. Empty lists are
 * kept too: "nothing similar" is an answer. When Redis fails, the lookup still goes through.
 */
export class RelatedCache {
  /** A new song makes every open dashboard ask at once: they share one lookup. */
  private readonly inFlight = new Map<string, Promise<Track[]>>();

  constructor(
    private readonly store: KeyValueStore,
    private readonly logger: Logger,
  ) {}

  getOrLoad(source: TrackSource, sourceId: string, load: () => Promise<Track[]>): Promise<Track[]> {
    const key = keys.relatedCache(source, sourceId);
    let running = this.inFlight.get(key);
    if (!running) {
      running = this.readOrLoad(key, source, load).finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, running);
    }
    return running;
  }

  private async readOrLoad(
    key: string,
    source: TrackSource,
    load: () => Promise<Track[]>,
  ): Promise<Track[]> {
    const cached = await this.read(key);
    if (cached) {
      return cached.map((track) => ({
        ...track,
        source,
        url: watchUrl(track.sourceId),
        isLive: false,
      }));
    }
    const tracks = await load();
    await this.store
      // Parsing drops the fields that aren't stored.
      .setWithTtl(key, JSON.stringify(StoredTracks.parse(tracks)), TTL_SECONDS)
      .catch((error: unknown) => this.logger.warn({ err: error }, "Related cache write failed"));
    return tracks;
  }

  private async read(key: string): Promise<z.infer<typeof StoredTracks> | null> {
    try {
      const raw = await this.store.get(key);
      if (!raw) return null;
      const parsed = StoredTracks.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      this.logger.warn({ err: error }, "Related cache read failed");
      return null;
    }
  }
}
