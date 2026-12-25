import type { HistoryEndReason, HistoryVia } from "@hovorylka/db";
import type { Logger } from "../core/Logger.ts";
import type { GuildPlayer } from "../player/GuildPlayer.ts";
import type { QueueItem } from "../player/TrackQueue.ts";
import type { PlayHistoryStore } from "./PlayHistoryRepository.ts";

export interface RecorderOptions {
  newId: () => string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Waits between attempts of one write. */
  retryDelaysMs?: number[];
  /** At most one "history writes are failing" log per this window. */
  logWindowMs?: number;
}

type HistoryPlayer = Pick<GuildPlayer, "guildId" | "on">;

interface HistoryRow {
  id: string;
  itemId: string;
  /** Resolves false when the insert never made it (then there's nothing to update). */
  inserted: Promise<boolean>;
  /** The row's last queued write: the next one waits for it, so a repeat never lands before its finish. */
  writes: Promise<unknown>;
}

/**
 * F11: one history row per playback start, finished with how it ended. Fire-and-forget with a
 * few retries: a database outage is logged (rate-limited) and never touches playback.
 * F19: the same queue item starting again right after it finished (loop=track, or loop=queue with
 * one item) bumps that row's play count instead of adding a row.
 */
export class PlayHistoryRecorder {
  private readonly open = new Map<string, HistoryRow>();
  /** Per guild: the row whose track just finished, until the next start. */
  private readonly finished = new Map<string, HistoryRow>();
  private readonly inFlight = new Set<Promise<unknown>>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly retryDelaysMs: number[];
  private readonly logWindowMs: number;
  private failuresSinceLog = 0;
  private lastFailureLogAt = Number.NEGATIVE_INFINITY;
  private failing = false;

  constructor(
    private readonly store: PlayHistoryStore,
    private readonly logger: Logger,
    private readonly options: RecorderOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.retryDelaysMs = options.retryDelaysMs ?? [1_000, 5_000];
    this.logWindowMs = options.logWindowMs ?? 60_000;
  }

  /** Closes rows a crash left open. A database that's down only costs a warning. */
  async start(): Promise<void> {
    try {
      const closed = await this.store.closeOpen(new Date(this.now()));
      if (closed > 0) this.logger.info({ closed }, "Closed history rows left open by the last run");
    } catch (error) {
      this.logger.warn({ err: error }, "Couldn't close open history rows (database down?)");
    }
  }

  /** Lets pending writes finish (bounded by their retries) so a clean shutdown keeps them. */
  async stop(): Promise<void> {
    await Promise.allSettled([...this.inFlight]);
  }

  attach(player: HistoryPlayer): void {
    const { guildId } = player;
    player.on("trackStarted", (item, { restored }) => this.started(guildId, item, restored));
    player.on("trackEnded", (item, reason) => this.ended(guildId, item, reason));
  }

  private started(guildId: string, item: QueueItem, restored: boolean): void {
    const previous = this.finished.get(guildId);
    this.finished.delete(guildId);
    if (previous?.itemId === item.id && !restored) {
      this.open.set(guildId, previous);
      this.write(previous, () => this.store.repeat(previous.id));
      return;
    }
    const id = this.options.newId();
    const via: HistoryVia = restored ? "restore" : (item.requestedBy.origin ?? "discord");
    const startedAt = new Date(this.now());
    const inserted = this.track(
      this.withRetry(() => this.store.insert({ id, guildId, item, via, startedAt })),
    );
    this.open.set(guildId, { id, itemId: item.id, inserted, writes: inserted });
  }

  private ended(guildId: string, item: QueueItem, reason: HistoryEndReason): void {
    const row = this.open.get(guildId);
    if (!row || row.itemId !== item.id) return;
    this.open.delete(guildId);
    if (reason === "finished") this.finished.set(guildId, row);
    const endedAt = new Date(this.now());
    this.write(row, () => this.store.finish(row.id, reason, endedAt));
  }

  /** Queues a write on the row, after its insert and earlier writes. Skipped if the insert failed. */
  private write(row: HistoryRow, update: () => Promise<void>): void {
    row.writes = this.track(
      row.writes.then(() => row.inserted).then((ok) => (ok ? this.withRetry(update) : false)),
    );
  }

  private track<T>(promise: Promise<T>): Promise<T> {
    this.inFlight.add(promise);
    void promise.finally(() => this.inFlight.delete(promise));
    return promise;
  }

  /** true when the write landed. Never rejects. */
  private async withRetry(write: () => Promise<void>): Promise<boolean> {
    for (let attempt = 0; ; attempt++) {
      try {
        await write();
        this.recovered();
        return true;
      } catch (error) {
        const delay = this.retryDelaysMs[attempt];
        if (delay === undefined) {
          this.failed(error);
          return false;
        }
        await this.sleep(delay);
      }
    }
  }

  private failed(error: unknown): void {
    this.failing = true;
    this.failuresSinceLog++;
    const now = this.now();
    if (now - this.lastFailureLogAt < this.logWindowMs) return;
    this.logger.warn(
      { err: error, failedWrites: this.failuresSinceLog },
      "Play history writes are failing (playback is unaffected)",
    );
    this.lastFailureLogAt = now;
    this.failuresSinceLog = 0;
  }

  private recovered(): void {
    if (!this.failing) return;
    this.failing = false;
    this.logger.info(
      { droppedSinceLastLog: this.failuresSinceLog },
      "Play history writes work again",
    );
    this.failuresSinceLog = 0;
    this.lastFailureLogAt = Number.NEGATIVE_INFINITY;
  }
}
