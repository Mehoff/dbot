import type { Logger } from "../core/Logger.ts";
import type { GuildPlayer } from "./GuildPlayer.ts";

export interface Timers {
  /** Runs `callback` after `ms`. Returns a cancel function. */
  schedule(callback: () => void, ms: number): () => void;
}

export const realTimers: Timers = {
  schedule: (callback, ms) => {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
};

/** Non-bot members in a voice channel. */
export type ListenerCount = (guildId: string, channelId: string) => number;

export interface IdleWatcherOptions {
  idleTimeoutMs: number;
  aloneTimeoutMs: number;
  timers?: Timers;
}

interface Watch {
  player: GuildPlayer;
  cancelIdle: (() => void) | null;
  cancelAlone: (() => void) | null;
}

/**
 * Auto-leave per guild: after `idleTimeoutMs` in voice with nothing playing, and after
 * `aloneTimeoutMs` with nobody listening. Being alone pauses playback, and someone joining back
 * resumes it, but only if it was this rule that paused it. Leaving keeps the queue.
 */
export class IdleWatcher {
  private readonly watched = new Map<string, Watch>();
  private readonly timers: Timers;

  constructor(
    private readonly countListeners: ListenerCount,
    private readonly options: IdleWatcherOptions,
    private readonly logger: Logger,
  ) {
    this.timers = options.timers ?? realTimers;
  }

  watch(player: GuildPlayer): void {
    const watch: Watch = { player, cancelIdle: null, cancelAlone: null };
    this.watched.set(player.guildId, watch);
    player.on("stateChanged", () => this.evaluate(watch));
  }

  /** voiceStateUpdate fires for every member of every guild: only guilds with a player get past the lookup. */
  onVoiceStateUpdate(guildId: string): void {
    const watch = this.watched.get(guildId);
    if (watch) this.evaluate(watch);
  }

  private evaluate(watch: Watch): void {
    const { player } = watch;
    const channelId = player.voiceChannelId;
    if (player.status === "idle" || !channelId) {
      this.cancelIdle(watch);
      this.cancelAlone(watch);
      return;
    }

    if (player.status === "connected") {
      watch.cancelIdle ??= this.timers.schedule(() => {
        watch.cancelIdle = null;
        this.leave(player, "idle");
      }, this.options.idleTimeoutMs);
    } else {
      this.cancelIdle(watch);
    }

    const alone = this.countListeners(player.guildId, channelId) === 0;
    if (alone && !watch.cancelAlone) {
      watch.cancelAlone = this.timers.schedule(() => {
        watch.cancelAlone = null;
        this.leave(player, "alone");
      }, this.options.aloneTimeoutMs);
      if (player.status === "playing") this.run(player.pause("alone"));
    } else if (!alone && watch.cancelAlone) {
      this.cancelAlone(watch);
      if (player.pausedReason === "alone") this.run(player.resume());
    }
  }

  private leave(player: GuildPlayer, reason: "idle" | "alone"): void {
    this.logger.info({ guildId: player.guildId, reason }, "Auto-leaving voice");
    this.run(player.leave(reason));
  }

  private cancelIdle(watch: Watch): void {
    watch.cancelIdle?.();
    watch.cancelIdle = null;
  }

  private cancelAlone(watch: Watch): void {
    watch.cancelAlone?.();
    watch.cancelAlone = null;
  }

  /** The Result is dropped on purpose: e.g. "already paused" just means there's nothing to do. */
  private run(operation: Promise<unknown>): void {
    operation.catch((error: unknown) =>
      this.logger.error({ err: error }, "Idle watcher action failed"),
    );
  }
}
