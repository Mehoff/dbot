import { describe, expect, test } from "bun:test";
import pino from "pino";
import type { Track } from "../Track.ts";
import { type KeyValueStore, SearchCache } from "./SearchCache.ts";

const logger = pino({ level: "silent" });

const track: Track = {
  source: "youtube",
  sourceId: "lYBUbBu4W08",
  title: "Never Gonna Give You Up",
  artists: ["Rick Astley"],
  durationMs: 214_000,
  url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
  isLive: false,
};

class MapStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  ttl: number | undefined;
  async get(key: string) {
    return this.data.get(key) ?? null;
  }
  async setWithTtl(key: string, value: string, ttl: number) {
    this.data.set(key, value);
    this.ttl = ttl;
  }
}

describe("SearchCache", () => {
  test("loads once, then serves from the cache", async () => {
    const store = new MapStore();
    const cache = new SearchCache(store, logger);
    let loads = 0;
    const load = async () => {
      loads++;
      return [track];
    };
    expect(await cache.getOrLoad("youtube", "Rick Astley", 5, load)).toEqual([track]);
    expect(await cache.getOrLoad("youtube", "  rick   astley ", 5, load)).toEqual([track]);
    expect(loads).toBe(1);
    expect(store.ttl).toBe(600);
    expect([...store.data.keys()][0]).toStartWith("hovorylka:cache:search:");
  });

  test("different limits are cached separately", () => {
    expect(SearchCache.hash("youtube", "q", 1)).not.toBe(SearchCache.hash("youtube", "q", 5));
  });

  test("does not cache empty results", async () => {
    const store = new MapStore();
    await new SearchCache(store, logger).getOrLoad("youtube", "nothing", 5, async () => []);
    expect(store.data.size).toBe(0);
  });

  test("ignores corrupt entries and store failures", async () => {
    const corrupt = new MapStore();
    corrupt.get = async () => '[{"not":"a track"}]';
    expect(
      await new SearchCache(corrupt, logger).getOrLoad("y", "q", 1, async () => [track]),
    ).toEqual([track]);

    const broken: KeyValueStore = {
      get: async () => {
        throw new Error("redis down");
      },
      setWithTtl: async () => {
        throw new Error("redis down");
      },
    };
    expect(
      await new SearchCache(broken, logger).getOrLoad("y", "q", 1, async () => [track]),
    ).toEqual([track]);
  });
});
