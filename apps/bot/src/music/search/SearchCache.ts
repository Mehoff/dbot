import { createHash } from "node:crypto";
import { keys } from "@hovorylka/shared";
import { z } from "zod";
import type { Logger } from "../../core/Logger.ts";
import { type Track, TrackSchema } from "../Track.ts";

/** The subset of RedisConnection this needs (so tests can pass a Map-backed fake). */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void>;
}

const CachedTracks = z.array(TrackSchema);
const DEFAULT_TTL_SECONDS = 600;

/**
 * Search results cached in Redis (shared with autocomplete and dashboard search later).
 * The cache is an optimisation: when Redis fails, searches still go through.
 */
export class SearchCache {
  constructor(
    private readonly store: KeyValueStore,
    private readonly logger: Logger,
    private readonly ttlSeconds = DEFAULT_TTL_SECONDS,
  ) {}

  async getOrLoad(
    sourceId: string,
    query: string,
    limit: number,
    load: () => Promise<Track[]>,
  ): Promise<Track[]> {
    const key = keys.searchCache(SearchCache.hash(sourceId, query, limit));
    const cached = await this.read(key);
    if (cached) return cached;

    const tracks = await load();
    if (tracks.length > 0) {
      await this.store
        .setWithTtl(key, JSON.stringify(tracks), this.ttlSeconds)
        .catch((error: unknown) => this.logger.warn({ err: error }, "Search cache write failed"));
    }
    return tracks;
  }

  /** Case/whitespace-insensitive, so "Rick  Astley" and "rick astley" share an entry. */
  static hash(sourceId: string, query: string, limit: number): string {
    const normalized = query.trim().toLowerCase().replace(/\s+/g, " ");
    return createHash("sha1").update(`${sourceId}\0${limit}\0${normalized}`).digest("hex");
  }

  private async read(key: string): Promise<Track[] | null> {
    try {
      const raw = await this.store.get(key);
      if (!raw) return null;
      const parsed = CachedTracks.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : null;
    } catch (error) {
      this.logger.warn({ err: error }, "Search cache read failed");
      return null;
    }
  }
}
