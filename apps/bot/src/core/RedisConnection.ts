import { RedisClient } from "bun";
import type { Startable, Stoppable } from "./Lifecycle.ts";
import type { Logger } from "./Logger.ts";

/**
 * The only place that touches `Bun.redis`. One instance = one connection; F06 creates separate
 * instances for blocking reads and pub/sub. Grows the commands it needs, nothing more.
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

  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, "EX", ttlSeconds);
  }
}
