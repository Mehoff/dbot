import { keys, type UserGuild, UserGuildSchema } from "@hovorylka/shared";
import { z } from "zod";
import { AuthExpiredError } from "../errors.ts";

export interface DiscordTokens {
  /** A valid access token (refreshed if needed). Throws `AuthExpiredError` when that's impossible. */
  getAccessToken(userId: string): Promise<string>;
}

/** A small TTL cache (Redis in production). */
export interface JsonCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
}

export interface DiscordUserGuildsOptions {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  ttlSeconds?: number;
  apiBase?: string;
}

/** Discord's page size maximum for this endpoint. */
const PAGE_SIZE = 200;
const MAX_RATE_LIMIT_RETRIES = 3;
/** Longer waits than this fail the request instead of holding it open. */
const MAX_RETRY_WAIT_MS = 10_000;

const CachedGuildsSchema = z.array(UserGuildSchema);
const RateLimitBodySchema = z.object({ retry_after: z.number().nonnegative() });

/**
 * The user's guilds from Discord (`GET /users/@me/guilds` with their OAuth token), cached in Redis
 * for 2 minutes: Discord rate-limits this endpoint hard, so never call it per request.
 */
export class DiscordUserGuildsService {
  private readonly inFlight = new Map<string, Promise<UserGuild[]>>();
  private readonly fetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly ttlSeconds: number;
  private readonly apiBase: string;

  constructor(
    private readonly tokens: DiscordTokens,
    private readonly cache: JsonCache,
    options: DiscordUserGuildsOptions = {},
  ) {
    this.fetch = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.ttlSeconds = options.ttlSeconds ?? 120;
    this.apiBase = options.apiBase ?? "https://discord.com/api/v10";
  }

  /** `refresh` skips the cache (the "refresh" button, and right after login). */
  async list(userId: string, options: { refresh?: boolean } = {}): Promise<UserGuild[]> {
    if (!options.refresh) {
      const cached = await this.cache.get(keys.userGuilds(userId));
      const parsed = cached === null ? null : readCached(cached);
      if (parsed) return parsed;
    }
    // Concurrent requests of one user (several tabs, RSC + route) share one Discord call.
    let running = this.inFlight.get(userId);
    if (!running) {
      running = this.load(userId).finally(() => this.inFlight.delete(userId));
      this.inFlight.set(userId, running);
    }
    return running;
  }

  /** On logout. */
  forget(userId: string): Promise<void> {
    return this.cache.del(keys.userGuilds(userId));
  }

  private async load(userId: string): Promise<UserGuild[]> {
    const token = await this.tokens.getAccessToken(userId);
    const guilds: UserGuild[] = [];
    let after: string | undefined;
    for (;;) {
      const page = await this.page(token, after);
      guilds.push(...page);
      const last = page.at(-1);
      if (page.length < PAGE_SIZE || !last) break;
      after = last.id;
    }
    await this.cache.set(keys.userGuilds(userId), JSON.stringify(guilds), this.ttlSeconds);
    return guilds;
  }

  private async page(token: string, after: string | undefined): Promise<UserGuild[]> {
    const url = new URL(`${this.apiBase}/users/@me/guilds`);
    url.searchParams.set("limit", String(PAGE_SIZE));
    if (after) url.searchParams.set("after", after);

    for (let attempt = 0; ; attempt++) {
      const response = await this.fetch(url, { headers: { authorization: `Bearer ${token}` } });
      if (response.status === 401) throw new AuthExpiredError();
      if (response.status === 429) {
        const waitMs = await retryAfterMs(response);
        if (attempt >= MAX_RATE_LIMIT_RETRIES || waitMs > MAX_RETRY_WAIT_MS) {
          throw new Error(`Discord rate-limited /users/@me/guilds (retry after ${waitMs}ms)`);
        }
        await this.sleep(waitMs);
        continue;
      }
      if (!response.ok)
        throw new Error(`Discord /users/@me/guilds failed: HTTP ${response.status}`);
      // Discord sends more fields than we keep: pick ours.
      return z
        .array(UserGuildSchema.loose())
        .parse(await response.json())
        .map(pick);
    }
  }
}

/** A corrupt entry counts as a miss. */
function readCached(raw: string): UserGuild[] | null {
  try {
    const parsed = CachedGuildsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function pick({ id, name, icon, owner, permissions }: UserGuild): UserGuild {
  return { id, name, icon, owner, permissions };
}

async function retryAfterMs(response: Response): Promise<number> {
  const body = RateLimitBodySchema.safeParse(await response.json().catch(() => null));
  const seconds = body.success
    ? body.data.retry_after
    : Number(response.headers.get("retry-after") ?? 1);
  return Math.ceil((Number.isFinite(seconds) ? seconds : 1) * 1000);
}
