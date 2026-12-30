import { describe, expect, test } from "bun:test";
import pino from "pino";
import type { KeyValueStore } from "../search/SearchCache.ts";
import type { Track } from "../Track.ts";
import { RelatedCache } from "./RelatedCache.ts";

const track: Track = {
  source: "youtube",
  sourceId: "HzdD8kbDzZA",
  title: "Take on Me",
  artists: ["a-ha"],
  durationMs: 226_000,
  artworkUrl: "https://yt3.googleusercontent.com/x=w544-h544",
  url: "https://music.youtube.com/watch?v=HzdD8kbDzZA",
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

function setup(store: KeyValueStore, tracks: Track[] = [track]) {
  const cache = new RelatedCache(store, pino({ level: "silent" }));
  let loads = 0;
  const get = () =>
    cache.getOrLoad("youtube", "seed", async () => {
      loads++;
      return tracks;
    });
  return { get, loads: () => loads };
}

describe("RelatedCache", () => {
  test("loads once, then rebuilds the same tracks from Redis for two hours", async () => {
    const store = new MapStore();
    const { get, loads } = setup(store);
    expect(await get()).toEqual([track]);
    expect(await get()).toEqual([track]);
    expect(loads()).toBe(1);
    expect(store.ttl).toBe(7_200);
  });

  test("stores only what can't be derived", async () => {
    const store = new MapStore();
    await setup(store, [{ ...track, album: "Hunting High and Low" }]).get();
    const [stored] = JSON.parse(store.data.get("hovorylka:cache:related:youtube:seed") ?? "[]");
    expect(Object.keys(stored).sort()).toEqual([
      "artists",
      "artworkUrl",
      "durationMs",
      "sourceId",
      "title",
    ]);
  });

  test("remembers that there is nothing similar", async () => {
    const { get, loads } = setup(new MapStore(), []);
    await get();
    expect(await get()).toEqual([]);
    expect(loads()).toBe(1);
  });

  test("concurrent requests share one lookup", async () => {
    const { get, loads } = setup(new MapStore());
    await Promise.all([get(), get(), get()]);
    expect(loads()).toBe(1);
  });

  test("still answers when Redis is down, and doesn't cache a failed lookup", async () => {
    const broken: KeyValueStore = {
      get: async () => Promise.reject(new Error("down")),
      setWithTtl: async () => Promise.reject(new Error("down")),
    };
    expect(await setup(broken).get()).toEqual([track]);

    const store = new MapStore();
    const cache = new RelatedCache(store, pino({ level: "silent" }));
    const failing = cache.getOrLoad("youtube", "seed", async () => {
      throw new Error("bot check");
    });
    await expect(failing).rejects.toThrow("bot check");
    expect(store.data.size).toBe(0);
  });
});
