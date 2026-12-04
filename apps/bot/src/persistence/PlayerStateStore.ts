import {
  keys,
  type PlayerSnapshot,
  PlayerSnapshotSchema,
  type PlayerStatus,
} from "@hovorylka/shared";
import type { Startable, Stoppable } from "../core/Lifecycle.ts";
import type { Logger } from "../core/Logger.ts";
import { realTimers, type Timers } from "../player/IdleWatcher.ts";

/** The RedisConnection calls the store makes. */
export interface StateRedis {
  set(key: string, value: string): Promise<void>;
  setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  mget(keys: string[]): Promise<(string | null)[]>;
  mset(entries: [key: string, value: string][]): Promise<void>;
  smembers(key: string): Promise<string[]>;
  sadd(key: string, ...members: string[]): Promise<void>;
  srem(key: string, ...members: string[]): Promise<void>;
}

/** What the store reads from each live player (GuildPlayer). */
export interface PersistedPlayer {
  readonly status: PlayerStatus;
  toSnapshot(): PlayerSnapshot;
}

export interface PlayerStateStoreOptions {
  checkpointIntervalMs?: number;
  timers?: Timers;
}

/** An idle player's kept queue (e.g. it left an empty channel) outlives a restart by this much. */
export const IDLE_QUEUE_TTL_SECONDS = 86_400;
/** Also the most position a `kill -9` can lose. */
const CHECKPOINT_INTERVAL_MS = 5_000;

/**
 * Persists `PlayerSnapshot`s under `keys.player(g)`: the same key the board reads, written on the
 * same `stateChanged` path that publishes. Tracks which guilds have one in `keys.activePlayers()`,
 * so a boot can restore them all. While a track plays, a single 5s tick re-saves every playing
 * guild's position in one MSET, without publishing (clients interpolate the position themselves).
 */
export class PlayerStateStore implements Startable, Stoppable {
  private readonly checkpointIntervalMs: number;
  private readonly timers: Timers;
  private cancelTick: (() => void) | null = null;

  constructor(
    private readonly redis: StateRedis,
    private readonly players: () => Iterable<PersistedPlayer>,
    private readonly logger: Logger,
    options: PlayerStateStoreOptions = {},
  ) {
    this.checkpointIntervalMs = options.checkpointIntervalMs ?? CHECKPOINT_INTERVAL_MS;
    this.timers = options.timers ?? realTimers;
  }

  async start(): Promise<void> {
    this.scheduleTick();
  }

  /** Shutdown: one last save of every player, so a restart resumes at the exact position. */
  async stop(): Promise<void> {
    this.cancelTick?.();
    this.cancelTick = null;
    const snapshots = [...this.players()].map((player) => player.toSnapshot());
    await Promise.all(snapshots.map((snapshot) => this.save(snapshot)));
    this.logger.info({ players: snapshots.length }, "Player states saved");
  }

  /**
   * In voice: kept with no TTL. Idle with a queue: kept for a day. Idle and empty: deleted, since
   * there's nothing to restore (the board reads a missing key as idle).
   */
  async save(snapshot: PlayerSnapshot): Promise<void> {
    const { guildId } = snapshot;
    const key = keys.player(guildId);
    const json = JSON.stringify(snapshot);
    if (snapshot.status !== "idle") {
      await Promise.all([
        this.redis.set(key, json),
        this.redis.sadd(keys.activePlayers(), guildId),
      ]);
    } else if (snapshot.queue.length > 0) {
      await Promise.all([
        this.redis.setWithTtl(key, json, IDLE_QUEUE_TTL_SECONDS),
        this.redis.sadd(keys.activePlayers(), guildId),
      ]);
    } else {
      await this.remove(guildId);
    }
  }

  /** Re-saves the position of every playing guild. */
  async checkpoint(): Promise<void> {
    const entries: [string, string][] = [];
    for (const player of this.players()) {
      if (player.status !== "playing") continue;
      const snapshot = player.toSnapshot();
      entries.push([keys.player(snapshot.guildId), JSON.stringify(snapshot)]);
    }
    if (entries.length > 0) await this.redis.mset(entries);
  }

  /** Every stored snapshot. Expired, corrupt or outdated entries are dropped from Redis. */
  async loadAll(): Promise<PlayerSnapshot[]> {
    const guildIds = await this.redis.smembers(keys.activePlayers());
    if (guildIds.length === 0) return [];
    const values = await this.redis.mget(guildIds.map((guildId) => keys.player(guildId)));

    const snapshots: PlayerSnapshot[] = [];
    const stale: string[] = [];
    guildIds.forEach((guildId, i) => {
      const raw = values[i];
      if (raw === null || raw === undefined) {
        stale.push(guildId); // the idle TTL ran out
        return;
      }
      const snapshot = parseSnapshot(raw);
      if (snapshot?.guildId !== guildId) {
        this.logger.warn({ guildId }, "Dropping an unreadable player snapshot");
        stale.push(guildId);
        return;
      }
      snapshots.push(snapshot);
    });
    await Promise.all(stale.map((guildId) => this.remove(guildId)));
    return snapshots;
  }

  async remove(guildId: string): Promise<void> {
    await Promise.all([
      this.redis.del(keys.player(guildId)),
      this.redis.srem(keys.activePlayers(), guildId),
    ]);
  }

  private scheduleTick(): void {
    this.cancelTick = this.timers.schedule(() => {
      this.checkpoint()
        .catch((error: unknown) => {
          this.logger.warn({ err: error }, "Position checkpoint failed");
        })
        .finally(() => {
          if (this.cancelTick) this.scheduleTick();
        });
    }, this.checkpointIntervalMs);
  }
}

/** Snapshots from an older protocol version or a broken write fail here, not later. */
function parseSnapshot(raw: string): PlayerSnapshot | null {
  try {
    return PlayerSnapshotSchema.parse(JSON.parse(raw));
  } catch {
    return null;
  }
}
