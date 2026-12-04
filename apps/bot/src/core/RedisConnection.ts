import { RedisClient } from "bun";
import type { Startable, Stoppable } from "./Lifecycle.ts";
import type { Logger } from "./Logger.ts";
import { parseStreamReply, type StreamEntry } from "./streamReply.ts";

export type { StreamEntry };

export interface ReadGroupOptions {
  group: string;
  consumer: string;
  count: number;
  /** ">" for new entries, "0" for this consumer's pending ones. */
  fromId: ">" | "0";
  /** Omit to return right away. */
  blockMs?: number;
}

/**
 * The only place that touches `Bun.redis`. One instance = one connection: blocking reads and
 * subscriptions each need their own, because they tie the connection up. Grows the commands it
 * needs, nothing more.
 */
export class RedisConnection implements Startable, Stoppable {
  private readonly client: RedisClient;

  constructor(
    url: string,
    private readonly logger: Logger,
  ) {
    this.client = new RedisClient(url, { autoReconnect: true, enableOfflineQueue: true });
    this.client.onclose = (error) => {
      this.logger.warn({ err: error }, "Redis connection closed");
    };
  }

  /** Fails startup if Redis is unreachable. */
  async start(): Promise<void> {
    await this.client.connect();
  }

  async stop(): Promise<void> {
    this.client.close();
  }

  get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string): Promise<void> {
    await this.client.set(key, value);
  }

  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, "EX", ttlSeconds);
  }

  /** One value per key, null where a key is missing. */
  async mget(keys: string[]): Promise<(string | null)[]> {
    // Bun's client has no typed MGET: the reply is an array of bulk strings and nulls.
    return (await this.client.send("MGET", keys)) as (string | null)[];
  }

  /** Sets every pair in one round trip. Like SET, it clears any TTL the keys had. */
  async mset(entries: [key: string, value: string][]): Promise<void> {
    await this.client.send("MSET", entries.flat());
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  smembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  async sadd(key: string, ...members: string[]): Promise<void> {
    await this.client.sadd(key, ...members);
  }

  async srem(key: string, ...members: string[]): Promise<void> {
    await this.client.srem(key, ...members);
  }

  async publish(channel: string, message: string): Promise<void> {
    await this.client.publish(channel, message);
  }

  /** After this the connection only takes (un)subscribe calls. */
  async subscribe(channel: string, listener: (message: string) => void): Promise<void> {
    await this.client.subscribe(channel, (message) => listener(message));
  }

  /** Appends to a stream capped at about `maxLen` entries (`~` lets Redis trim lazily). */
  async xadd(stream: string, fields: Record<string, string>, maxLen: number): Promise<string> {
    const id = await this.client.xadd(
      stream,
      "MAXLEN",
      "~",
      maxLen,
      "*",
      ...Object.entries(fields).flat(),
    );
    if (id === null) throw new Error(`XADD to ${stream} returned no id`);
    return id;
  }

  /** Creates the consumer group (and the stream) unless it already exists. */
  async ensureGroup(stream: string, group: string): Promise<void> {
    try {
      // "$": entries added before the group existed are old enough to have expired anyway.
      await this.client.xgroup("CREATE", stream, group, "$", "MKSTREAM");
    } catch (error) {
      if (!(error instanceof Error && error.message.includes("BUSYGROUP"))) throw error;
    }
  }

  async readGroup(stream: string, options: ReadGroupOptions): Promise<StreamEntry[]> {
    const block = options.blockMs === undefined ? [] : ["BLOCK", options.blockMs];
    const reply: unknown = await this.client.xreadgroup(
      "GROUP",
      options.group,
      options.consumer,
      "COUNT",
      options.count,
      ...block,
      "STREAMS",
      stream,
      options.fromId,
    );
    return parseStreamReply(reply);
  }

  async ack(stream: string, group: string, id: string): Promise<void> {
    await this.client.xack(stream, group, id);
  }
}
