import type { Logger } from "../core/Logger.ts";
import type { GuildPlayer } from "../player/GuildPlayer.ts";
import type { BotEvent, BotEventStore, StoredBotEvent } from "./BotEventRepository.ts";
import { sanitizeMessage } from "./sanitizeMessage.ts";

export interface EventRecorderOptions {
  newId: () => string;
  /** The bot's version, for the row each start leaves. */
  version: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** Waits between attempts of one write. */
  retryDelaysMs?: number[];
}

type EventPlayer = Pick<GuildPlayer, "guildId" | "on">;

const DAY_MS = 24 * 60 * 60_000;
const RETENTION_MS = 30 * DAY_MS;
/** At most one "event writes are failing" log per this window. */
const LOG_WINDOW_MS = 60_000;

/**
 * F18: the dashboard's logs. Like the play history, writes are fire-and-forget with a few
 * retries: a database outage is logged (rate-limited) and never touches playback.
 */
export class BotEventRecorder {
  private readonly inFlight = new Set<Promise<void>>();
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly retryDelaysMs: number[];
  private lastFailureLogAt = Number.NEGATIVE_INFINITY;
  private cleanup: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly store: BotEventStore,
    private readonly logger: Logger,
    private readonly options: EventRecorderOptions,
  ) {
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.retryDelaysMs = options.retryDelaysMs ?? [1_000, 5_000];
  }

  /** Records the start, and deletes expired events now and then daily. A database that's down only costs a warning. */
  async start(): Promise<void> {
    this.record({
      guildId: null,
      type: "bot_started",
      level: "info",
      code: null,
      message: `Version ${this.options.version}`,
    });
    await this.deleteExpired();
    this.cleanup = setInterval(() => void this.deleteExpired(), DAY_MS);
  }

  /** Lets pending writes finish (bounded by their retries) so a clean shutdown keeps them. */
  async stop(): Promise<void> {
    clearInterval(this.cleanup);
    await Promise.all(this.inFlight);
  }

  attach(player: EventPlayer): void {
    const { guildId } = player;
    player.on("trackFailed", (item, { code }, detail) =>
      this.record({
        guildId,
        type: "track_failed",
        level: "warn",
        code,
        message: detail,
        track: item.track,
      }),
    );
    player.on("playbackStopped", ({ code }) =>
      this.record({ guildId, type: "playback_stopped", level: "error", code, message: null }),
    );
    player.on("voiceFailed", ({ code }, detail) =>
      this.record({ guildId, type: "voice_failed", level: "error", code, message: detail }),
    );
    player.on("left", (code, message) => {
      // `voiceFailed` tells that story.
      if (code === "connect_failed") return;
      const level = code === "disconnected" ? "warn" : "info";
      this.record({ guildId, type: "voice_left", level, code, message });
    });
    player.on("streamProblem", (track, problem) =>
      this.record({
        guildId,
        track,
        message: problem.detail,
        ...(problem.kind === "interrupted"
          ? { type: "stream_interrupted", level: "warn", code: null }
          : {
              type: "stream_fallback",
              // Only yt-dlp has the cookies for these, so it's how they always play.
              level: problem.reason === "age_restricted" ? "info" : "warn",
              code: problem.reason,
            }),
      }),
    );
  }

  record(event: BotEvent): void {
    const write = this.write({
      ...event,
      id: this.options.newId(),
      createdAt: new Date(this.now()),
      message: event.message === null ? null : sanitizeMessage(event.message),
    });
    this.inFlight.add(write);
    void write.finally(() => this.inFlight.delete(write));
  }

  /** Never rejects. */
  private async write(event: StoredBotEvent): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.store.insert(event);
        return;
      } catch (error) {
        const delay = this.retryDelaysMs[attempt];
        if (delay === undefined) {
          this.failed(error);
          return;
        }
        await this.sleep(delay);
      }
    }
  }

  private failed(error: unknown): void {
    const now = this.now();
    if (now - this.lastFailureLogAt < LOG_WINDOW_MS) return;
    this.lastFailureLogAt = now;
    this.logger.warn({ err: error }, "Error log writes are failing (playback is unaffected)");
  }

  private async deleteExpired(): Promise<void> {
    try {
      const deleted = await this.store.deleteOlderThan(new Date(this.now() - RETENTION_MS));
      if (deleted > 0) this.logger.info({ deleted }, "Deleted expired events");
    } catch (error) {
      this.logger.warn({ err: error }, "Couldn't delete expired events (database down?)");
    }
  }
}
