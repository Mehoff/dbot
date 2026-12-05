import { BRIDGE_PROTOCOL_VERSION, type BotHeartbeat as Heartbeat, keys } from "@hovorylka/shared";
import type { Startable, Stoppable } from "../core/Lifecycle.ts";
import type { Logger } from "../core/Logger.ts";

export interface HeartbeatStore {
  setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
}

export interface BotHeartbeatOptions {
  version: string;
  now?: () => number;
  intervalMs?: number;
}

const INTERVAL_MS = 5_000;
/** Three missed beats before the board calls the bot offline. */
const TTL_SECONDS = 15;

/** Keeps `keys.botHeartbeat()` alive while the bot runs. The board treats a missing key as offline. */
export class BotHeartbeat implements Startable, Stoppable {
  private readonly now: () => number;
  private readonly intervalMs: number;
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly store: HeartbeatStore,
    private readonly options: BotHeartbeatOptions,
    private readonly logger: Logger,
  ) {
    this.now = options.now ?? Date.now;
    this.intervalMs = options.intervalMs ?? INTERVAL_MS;
  }

  async start(): Promise<void> {
    this.startedAt = this.now();
    await this.beat();
    this.timer = setInterval(() => {
      this.beat().catch((error: unknown) => this.logger.warn({ err: error }, "Heartbeat failed"));
    }, this.intervalMs);
  }

  /** Clears the key, so the board sees a clean shutdown right away instead of after the TTL. */
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.store.del(keys.botHeartbeat());
  }

  private async beat(): Promise<void> {
    const heartbeat: Heartbeat = {
      v: BRIDGE_PROTOCOL_VERSION,
      startedAt: this.startedAt,
      at: this.now(),
      version: this.options.version,
    };
    await this.store.setWithTtl(keys.botHeartbeat(), JSON.stringify(heartbeat), TTL_SECONDS);
  }
}
