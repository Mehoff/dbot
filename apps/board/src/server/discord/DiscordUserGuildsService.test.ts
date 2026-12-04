import { describe, expect, test } from "bun:test";
import { keys, type UserGuild } from "@hovorylka/shared";
import { AuthExpiredError } from "../errors.ts";
import { DiscordUserGuildsService, type JsonCache } from "./DiscordUserGuildsService.ts";

const USER = "user-1";

const guild = (n: number): UserGuild => ({
  id: String(100000000000000000n + BigInt(n)),
  name: `Guild ${n}`,
  icon: null,
  owner: false,
  permissions: "0",
});

class MemoryCache implements JsonCache {
  readonly values = new Map<string, { value: string; ttl: number }>();
  async get(key: string) {
    return this.values.get(key)?.value ?? null;
  }
  async set(key: string, value: string, ttl: number) {
    this.values.set(key, { value, ttl });
  }
  async del(key: string) {
    this.values.delete(key);
  }
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

function setup(responses: Array<(url: URL) => Response>) {
  const cache = new MemoryCache();
  const urls: URL[] = [];
  const waits: number[] = [];
  let tokenCalls = 0;
  const service = new DiscordUserGuildsService(
    {
      getAccessToken: async () => {
        tokenCalls++;
        return "token";
      },
    },
    cache,
    {
      fetch: (async (input: URL) => {
        urls.push(input);
        const next = responses.shift();
        if (!next) throw new Error("unexpected fetch");
        return next(input);
      }) as typeof fetch, // Only the (URL, init) form is used.
      sleep: async (ms) => {
        waits.push(ms);
      },
    },
  );
  return { service, cache, urls, waits, tokenCalls: () => tokenCalls };
}

describe("DiscordUserGuildsService", () => {
  test("fetches once, keeps only our fields, and caches for 120s", async () => {
    const { service, cache, urls } = setup([() => json(200, [{ ...guild(1), features: ["X"] }])]);
    expect(await service.list(USER)).toEqual([guild(1)]);
    expect(await service.list(USER)).toEqual([guild(1)]);
    expect(urls).toHaveLength(1);
    expect(cache.values.get(keys.userGuilds(USER))?.ttl).toBe(120);
  });

  test("follows pages of 200 with `after`", async () => {
    const first = Array.from({ length: 200 }, (_, i) => guild(i));
    const { service, urls } = setup([() => json(200, first), () => json(200, [guild(500)])]);
    expect(await service.list(USER)).toHaveLength(201);
    expect(urls[1]?.searchParams.get("after")).toBe(guild(199).id);
  });

  test("waits out a 429 and retries", async () => {
    const { service, waits } = setup([
      () => json(429, { retry_after: 1.5, global: false }),
      () => json(200, [guild(1)]),
    ]);
    expect(await service.list(USER)).toEqual([guild(1)]);
    expect(waits).toEqual([1500]);
  });

  test("a long rate limit fails instead of hanging", async () => {
    const { service } = setup([() => json(429, { retry_after: 60 })]);
    await expect(service.list(USER)).rejects.toThrow(/rate-limited/);
  });

  test("401 means log in again", async () => {
    const { service } = setup([() => json(401, { message: "401: Unauthorized" })]);
    await expect(service.list(USER)).rejects.toBeInstanceOf(AuthExpiredError);
  });

  test("refresh bypasses the cache; concurrent loads share one call; forget clears it", async () => {
    const { service, cache, urls } = setup([
      () => json(200, [guild(1)]),
      () => json(200, [guild(2)]),
    ]);
    await Promise.all([service.list(USER), service.list(USER)]);
    expect(urls).toHaveLength(1);
    expect(await service.list(USER, { refresh: true })).toEqual([guild(2)]);
    await service.forget(USER);
    expect(cache.values.size).toBe(0);
  });

  test("a corrupt cache entry is a miss", async () => {
    const { service, cache } = setup([() => json(200, [guild(1)])]);
    await cache.set(keys.userGuilds(USER), "{oops", 120);
    expect(await service.list(USER)).toEqual([guild(1)]);
  });
});
