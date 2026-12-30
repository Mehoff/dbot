import { EventEmitter } from "node:events";
import {
  type Actor,
  BRIDGE_PROTOCOL_VERSION,
  type LoopMode,
  type PausedReason,
  type PlayerSnapshot,
  type PlayerStatus,
} from "@hovorylka/shared";
import { newId } from "../core/ids.ts";
import type { Logger } from "../core/Logger.ts";
import { err, ok, type Result } from "../core/Result.ts";
import {
  type AudioPipeline,
  type AudioPipelineEvents,
  PlaybackError,
  type StreamProblem,
  type TrackEndReason,
} from "../music/audio/AudioPipeline.ts";
import { StreamUnavailableError } from "../music/streams/StreamResolver.ts";
import { formatTrack, type Track } from "../music/Track.ts";
import {
  VoiceConnectError,
  type VoiceSession,
  type VoiceSessionEvents,
} from "../music/voice/VoiceSession.ts";
import { type PlayerError, playerError } from "./playerError.ts";
import { type EnqueuePosition, type QueueItem, TrackQueue } from "./TrackQueue.ts";

/**
 * The parts of VoiceSession / AudioPipeline the player drives (tests fake them). `on` comes from
 * EventEmitter, since picking it from the class would make it return that exact class.
 */
export type PlayerVoice = Pick<VoiceSession, "channelId" | "join" | "leave"> &
  Pick<EventEmitter<VoiceSessionEvents>, "on">;
export type PlayerAudio = Pick<
  AudioPipeline,
  "positionMs" | "play" | "stop" | "pause" | "unpause" | "setVolume" | "destroy"
> &
  Pick<EventEmitter<AudioPipelineEvents>, "on">;

export type LeaveReason = "user" | "idle" | "alone" | "disconnected" | "connect_failed";

export const QUEUE_MODES = ["resume", "replace", "add"] as const;
/** What `/play` does with a queue kept from before (F15). */
export type QueueMode = (typeof QUEUE_MODES)[number];

export interface EnqueueResult {
  added: QueueItem[];
  /** Not necessarily one of `added`: a queue kept by leave() plays first. */
  started: QueueItem | null;
  /** 1-based queue position of the first added item still queued, or null when none is. */
  position: number | null;
}

export interface SkipResult {
  skipped: QueueItem;
  /** What plays now, or null when the queue ran out. */
  next: QueueItem | null;
  /** The queue ran out and autoplay (F22) is looking for a song. */
  autoplay: boolean;
}

export interface StopResult {
  /** Queued items dropped (not counting the stopped track). */
  cleared: number;
}

export interface GuildPlayerEvents {
  /** One per burst of mutations (coalesced to a microtask). Persistence, bridge and panel subscribe. */
  stateChanged: [snapshot: PlayerSnapshot];
  /** `restored`: the track that was playing when the bot restarted, now resumed (F05; F11 history `via`). */
  trackStarted: [item: QueueItem, info: { restored: boolean }];
  trackEnded: [item: QueueItem, reason: TrackEndReason];
  /** `detail`: the resolver's or ffmpeg's own text, for logs (F18). */
  trackFailed: [item: QueueItem, error: PlayerError, detail: string];
  /** The queue ran out with autoplay on (F22): `item` was the last one. Answered by `continueWith`. */
  queueEnded: [item: QueueItem];
  /** Gave up after several failed tracks in a row. */
  playbackStopped: [error: PlayerError];
  voiceFailed: [error: PlayerError, detail: string];
  /** Left voice (the queue is kept). `detail`: why the connection dropped, for logs. */
  left: [reason: LeaveReason, detail: string | null];
  /** The stream had trouble, but nothing has failed (F18). */
  streamProblem: [track: Track, problem: StreamProblem];
}

export interface GuildPlayerOptions {
  defaultVolume: number;
  maxQueueSize: number;
  logger: Logger;
  now?: () => number;
  newId?: () => string;
  random?: () => number;
}

/** Protects against a broken resolver burning through the whole queue. */
const MAX_CONSECUTIVE_ERRORS = 3;

/**
 * One guild's player: the state machine over a TrackQueue, a VoiceSession and an AudioPipeline.
 * Operations are serialized per guild (a promise chain), but never wait for a stream to resolve:
 * a track starts in the background, so a skip/stop during the resolve cancels it.
 */
export class GuildPlayer extends EventEmitter<GuildPlayerEvents> {
  private readonly queue: TrackQueue;
  private readonly logger: Logger;
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly random: () => number;

  private _status: PlayerStatus = "idle";
  private current: QueueItem | null = null;
  /** Epoch ms the current item last started (its stream began), for the snapshot. */
  private currentStartedAt: number | null = null;
  private loop: LoopMode = "off";
  private autoplay = false;
  /** The item autoplay is looking for a successor to. Any other start, stop or leave clears it. */
  private awaitingAfter: QueueItem | null = null;
  private volume: number;
  private _pausedReason: PausedReason | null = null;
  private lastError: PlayerSnapshot["lastError"] = null;
  private textChannelId: string | null = null;
  private version = 0;
  /** Set by restore(): the first start of this item is the restored playback. */
  private restoredItemId: string | null = null;
  private consecutiveErrors = 0;
  /** Where the track interrupted by leave() continues once it comes up again. */
  private resumePoint: { itemId: string; positionMs: number } | null = null;
  /** Bumped by every track start, so late results from an older start are ignored. */
  private playToken = 0;
  private chain: Promise<unknown> = Promise.resolve();
  private changePending = false;

  constructor(
    readonly guildId: string,
    private readonly voice: PlayerVoice,
    private readonly audio: PlayerAudio,
    options: GuildPlayerOptions,
  ) {
    super();
    this.queue = new TrackQueue(options.maxQueueSize);
    this.logger = options.logger;
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? newId;
    this.random = options.random ?? Math.random;
    this.volume = options.defaultVolume;
    audio.setVolume(this.volume);

    audio.on("trackStart", () => this.onTrackStart());
    audio.on("trackError", (_track, error) => this.onTrackError(error));
    audio.on("trackEnd", (_track, reason) => this.onTrackEnd(reason));
    voice.on("disconnected", (detail) =>
      this.background(() => this.disconnect("disconnected", detail)),
    );
    audio.on("streamProblem", (track, problem) => this.emit("streamProblem", track, problem));
    voice.on("moved", () => this.changed());
  }

  get status(): PlayerStatus {
    return this._status;
  }

  get voiceChannelId(): string | null {
    return this.voice.channelId;
  }

  get pausedReason(): PausedReason | null {
    return this._pausedReason;
  }

  /** Joins, or moves to, a voice channel. Playback carries on across a move. */
  join(channelId: string): Promise<Result<void, PlayerError>> {
    return this.exclusive(async () => {
      if (this._status !== "idle" && this.voice.channelId === channelId) return ok();
      const wasIdle = this._status === "idle";
      if (wasIdle) {
        this._status = "connecting";
        this.changed();
      }
      try {
        await this.voice.join(channelId);
      } catch (error) {
        if (!(error instanceof VoiceConnectError)) throw error;
        // VoiceSession.join() has already left, so whatever we were doing is over.
        this.logger.warn({ err: error, channelId }, "Voice connect failed");
        this.disconnect("connect_failed");
        const failure = playerError("voice_connect_failed");
        this.emit("voiceFailed", failure, error.message);
        return err(failure);
      }
      if (wasIdle) this._status = "connected";
      this.changed();
      return ok();
    });
  }

  /**
   * `mode` (F15) says what happens to a queue kept from before: `resume` plays it first (the
   * default), `replace` drops it and plays the new tracks now (even over a playing track), and
   * `add` only appends, never starts, and works without a voice connection.
   */
  enqueue(
    tracks: readonly Track[],
    actor: Actor,
    options: { position?: EnqueuePosition; textChannelId?: string; mode?: QueueMode } = {},
  ): Promise<Result<EnqueueResult, PlayerError>> {
    return this.exclusive(() => {
      const mode = options.mode ?? "resume";
      if (this._status === "idle" && mode !== "add") return err(playerError("not_connected"));
      if (mode === "replace") {
        // In the same operation as the enqueue, so no other edit can land in between.
        this.queue.clear();
        this.resumePoint = null;
      }
      const addedAt = this.now();
      const items = tracks.map((track) => ({
        id: this.newId(),
        track,
        requestedBy: actor,
        addedAt,
      }));
      const added = this.queue.enqueue(items, options.position);
      if (added.length === 0) return err(playerError("queue_full"));
      if (options.textChannelId) this.textChannelId = options.textChannelId;

      // What starts isn't necessarily what was just added: a queue kept by leave() goes first.
      const starts = mode === "replace" || (mode === "resume" && this._status === "connected");
      const started = starts ? this.playNext() : null;
      const firstQueued = added.find((item) => item !== started);
      const position = firstQueued ? this.queue.list().indexOf(firstQueued) + 1 : null;
      this.changed();
      return ok({ added, started, position });
    });
  }

  pause(reason: PausedReason = "user"): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => {
      if (this._status === "paused") return err(playerError("already_paused"));
      if (this._status !== "playing") return err(playerError("nothing_playing"));
      // While the stream is still resolving there's nothing to pause yet: onTrackStart pauses it.
      this.audio.pause();
      this._status = "paused";
      this._pausedReason = reason;
      this.changed();
      return ok();
    });
  }

  /** Unpauses, or starts the queue when connected with nothing playing (e.g. after a rejoin). */
  resume(): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => {
      switch (this._status) {
        case "paused":
          this.audio.unpause();
          this._status = "playing";
          this._pausedReason = null;
          this.changed();
          return ok();
        case "playing":
          return err(playerError("not_paused"));
        case "connected":
          if (this.queue.size === 0) return err(playerError("nothing_playing"));
          this.playNext();
          return ok();
        default:
          return err(playerError("not_connected"));
      }
    });
  }

  /** Always moves on, even with loop=track. */
  skip(): Promise<Result<SkipResult, PlayerError>> {
    return this.exclusive(() => {
      const skipped = this.current;
      if (!skipped) return err(playerError("nothing_playing"));
      this.advance("skipped");
      return ok({ skipped, next: this.current, autoplay: this.awaitingAfter !== null });
    });
  }

  /** Stops playback and clears the queue, but stays in voice. */
  stop(): Promise<Result<StopResult, PlayerError>> {
    return this.exclusive(() => {
      if (this._status === "idle") return err(playerError("not_connected"));
      const cleared = this.queue.size;
      this.queue.clear();
      this.halt();
      return ok({ cleared });
    });
  }

  /** Leaves voice and keeps the queue, with the current track back at its front (resumed where it was). */
  leave(reason: LeaveReason = "user"): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => {
      if (this._status === "idle") return err(playerError("not_connected"));
      this.disconnect(reason);
      return ok();
    });
  }

  /** `volume` is validated by the caller (0..MAX_VOLUME). */
  setVolume(volume: number): Promise<Result<{ volume: number }, PlayerError>> {
    return this.exclusive(() => {
      this.volume = volume;
      this.audio.setVolume(volume);
      this.changed();
      return ok({ volume });
    });
  }

  setLoop(mode: LoopMode): Promise<Result<{ mode: LoopMode }, PlayerError>> {
    return this.exclusive(() => {
      this.loop = mode;
      this.changed();
      return ok({ mode });
    });
  }

  /** Only takes effect when the queue next runs out: switching it on never starts playback. */
  setAutoplay(enabled: boolean): Promise<Result<{ enabled: boolean }, PlayerError>> {
    return this.exclusive(() => {
      this.autoplay = enabled;
      if (!enabled) this.awaitingAfter = null;
      this.changed();
      return ok({ enabled });
    });
  }

  /**
   * Autoplay's answer to `queueEnded(after)`. Returns false, changing nothing, when something else
   * happened while the song was looked up (stop, leave, a new song, autoplay switched off).
   */
  continueWith(track: Track, after: QueueItem): Promise<boolean> {
    return this.exclusive(() => {
      if (this.awaitingAfter !== after || this.queue.size > 0) return false;
      this.playItem({
        id: this.newId(),
        track,
        requestedBy: { ...after.requestedBy, origin: "autoplay" },
        addedAt: this.now(),
      });
      return true;
    });
  }

  removeItem(itemId: string): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => this.editQueue(() => this.queue.remove(itemId)));
  }

  moveItem(itemId: string, toIndex: number): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => this.editQueue(() => this.queue.move(itemId, toIndex)));
  }

  shuffle(): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => {
      this.queue.shuffle(this.random);
      this.changed();
      return ok();
    });
  }

  clearQueue(): Promise<Result<void, PlayerError>> {
    return this.exclusive(() => {
      this.queue.clear();
      this.changed();
      return ok();
    });
  }

  /**
   * Restart recovery (F05): takes over a persisted snapshot. The player stays idle and, as after
   * leave(), the current track goes back to the front of the queue and resumes at its saved
   * position once the queue starts (join + resume). Returns false, changing nothing, when the
   * player is already in use (someone ran `/play` while the bot was still restoring).
   */
  restore(snapshot: PlayerSnapshot): Promise<boolean> {
    return this.exclusive(() => {
      if (this._status !== "idle" || this.queue.size > 0) return false;
      const { current } = snapshot;
      this.queue.enqueue(current ? [current, ...snapshot.queue] : snapshot.queue);
      // Playing at the restart: the current track resumes. Idle with a kept queue: its head does.
      // Only a track that was actually playing counts as "restored" when it starts again.
      this.restoredItemId = current?.id ?? null;
      const head = current ?? snapshot.queue[0];
      const resumeAtMs = current ? snapshot.positionMs : snapshot.resumeAtMs;
      this.resumePoint =
        head && !head.track.isLive && resumeAtMs
          ? { itemId: head.id, positionMs: resumeAtMs }
          : null;
      this.loop = snapshot.loop;
      this.autoplay = snapshot.autoplay;
      this.volume = snapshot.volume;
      this.audio.setVolume(this.volume);
      this.textChannelId = snapshot.textChannelId;
      this.lastError = snapshot.lastError;
      // Carry on counting, or the dashboard would drop the new snapshots as stale.
      this.version = Math.max(this.version, snapshot.version);
      this.changed();
      return true;
    });
  }

  toSnapshot(): PlayerSnapshot {
    const now = this.now();
    const queue = this.queue.list();
    return {
      v: BRIDGE_PROTOCOL_VERSION,
      guildId: this.guildId,
      version: this.version,
      updatedAt: now,
      status: this._status,
      voiceChannelId: this.voice.channelId,
      textChannelId: this.textChannelId,
      current: this.current,
      currentStartedAt: this.currentStartedAt,
      positionMs: this.current ? Math.round(this.audio.positionMs) : 0,
      positionUpdatedAt: now,
      queue,
      resumeAtMs:
        this.resumePoint && queue[0]?.id === this.resumePoint.itemId
          ? this.resumePoint.positionMs
          : null,
      loop: this.loop,
      autoplay: this.autoplay,
      volume: this.volume,
      pausedReason: this._pausedReason,
      lastError: this.lastError,
    };
  }

  /** Shutdown: kills the audio and drops the connection right away, without waiting in line. */
  destroy(): void {
    this.audio.destroy();
    this.voice.leave();
    this.removeAllListeners();
  }

  private editQueue(edit: () => boolean): Result<void, PlayerError> {
    if (!edit()) return err(playerError("item_not_found"));
    this.changed();
    return ok();
  }

  /** Moves past the current item according to the loop mode, or goes back to `connected`. */
  private advance(reason: "finished" | "skipped" | "error"): void {
    const ended = this.current;
    if (reason === "error" && ++this.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
      this.logger.warn({ errors: this.consecutiveErrors }, "Too many failed tracks, stopping");
      const stopped = playerError("too_many_errors");
      this.lastError = { ...stopped, at: this.now() };
      this.emit("playbackStopped", stopped);
      this.halt();
      return;
    }
    if (ended && reason === "finished" && this.loop === "track") {
      this.playItem(ended);
      return;
    }
    // A failed item isn't looped back: it would just fail again.
    if (ended && reason !== "error" && this.loop === "queue") this.queue.enqueue([ended]);
    if (this.queue.size > 0) {
      this.playNext();
      return;
    }
    this.halt();
    if (ended && this.autoplay) {
      this.awaitingAfter = ended;
      this.emit("queueEnded", ended);
    }
  }

  private playNext(): QueueItem | null {
    const next = this.queue.dequeue();
    if (!next) return null;
    const resume = this.resumePoint?.itemId === next.id ? this.resumePoint : null;
    if (resume) this.resumePoint = null;
    this.playItem(next, resume?.positionMs);
    return next;
  }

  /** Starts `item` without waiting for its stream. */
  private playItem(item: QueueItem, startAtMs = 0): void {
    // Ends the previous track (its trackEnd fires now, while `current` is still that item) and
    // cancels any pending resolve. Every later pipeline event then belongs to this start.
    this.audio.stop("skipped");
    this.current = item;
    this.awaitingAfter = null;
    this.currentStartedAt = null;
    this._status = "playing";
    this._pausedReason = null;
    const token = ++this.playToken;
    this.audio.play(item.track, { startAtMs }).catch((error: unknown) => {
      if (error instanceof PlaybackError) return; // superseded by a newer start or a stop
      this.background(() => {
        if (token !== this.playToken) return;
        this.fail(item, error);
        this.advance("error");
      });
    });
    this.changed();
  }

  /** Stops the current track and goes back to `connected`. The queue is left as it is. */
  private halt(reason: "stopped" | "interrupted" = "stopped"): void {
    this.playToken++;
    this.audio.stop(reason);
    this.current = null;
    this.awaitingAfter = null;
    this.currentStartedAt = null;
    this._status = "connected";
    this._pausedReason = null;
    this.changed();
  }

  private disconnect(reason: LeaveReason, detail: string | null = null): void {
    if (this._status === "idle") return;
    if (this.current) {
      const current = this.current;
      // Read before halt(): stopping the pipeline resets its position. A live stream can't resume.
      if (!current.track.isLive) {
        this.resumePoint = { itemId: current.id, positionMs: Math.round(this.audio.positionMs) };
      }
      this.halt("interrupted");
      this.queue.enqueue([current], "next");
    }
    this.voice.leave();
    this.awaitingAfter = null;
    this._status = "idle";
    this._pausedReason = null;
    this.logger.info({ reason, detail }, "Left voice");
    this.changed();
    this.emit("left", reason, detail);
  }

  private onTrackStart(): void {
    const current = this.current;
    if (!current) return;
    this.consecutiveErrors = 0;
    this.lastError = null;
    this.currentStartedAt = this.now();
    if (this._status === "paused") this.audio.pause();
    this.logger.info({ track: formatTrack(current.track) }, "Track started");
    const restored = current.id === this.restoredItemId;
    this.restoredItemId = null;
    this.emit("trackStarted", current, { restored });
    this.changed();
  }

  private onTrackError(error: Error): void {
    if (this.current) this.fail(this.current, error);
  }

  private onTrackEnd(reason: TrackEndReason): void {
    const ended = this.current;
    if (!ended) return;
    this.emit("trackEnded", ended, reason);
    // "skipped"/"stopped" only come from our own stop() calls, which handle what's next.
    if (reason !== "finished" && reason !== "error") return;
    const token = this.playToken;
    this.background(() => {
      if (token === this.playToken) this.advance(reason);
    });
  }

  private fail(item: QueueItem, cause: unknown): void {
    const error = toPlayerError(cause);
    this.logger.warn({ track: formatTrack(item.track), code: error.code }, "Track failed");
    this.lastError = { ...error, at: this.now() };
    this.emit("trackFailed", item, error, cause instanceof Error ? cause.message : String(cause));
    this.changed();
  }

  /** Serializes operations on this guild. Different guilds never wait on each other. */
  private exclusive<T>(operation: () => T | Promise<T>): Promise<T> {
    const run = this.chain.then(operation);
    this.chain = run.catch(() => {});
    return run;
  }

  /** For operations triggered by voice/pipeline events: this is their edge catch. */
  private background(operation: () => void): void {
    this.exclusive(operation).catch((error: unknown) => {
      this.logger.error({ err: error }, "Player operation failed");
    });
  }

  private changed(): void {
    if (this.changePending) return;
    this.changePending = true;
    queueMicrotask(() => {
      this.changePending = false;
      this.version++;
      this.emit("stateChanged", this.toSnapshot());
    });
  }
}

function toPlayerError(error: unknown): PlayerError {
  return playerError(error instanceof StreamUnavailableError ? error.reason : "unknown");
}

/** What `getSnapshot` returns for a guild that has no player yet. */
export function idleSnapshot(guildId: string, volume: number, now: number): PlayerSnapshot {
  return {
    v: BRIDGE_PROTOCOL_VERSION,
    guildId,
    version: 0,
    updatedAt: now,
    status: "idle",
    voiceChannelId: null,
    textChannelId: null,
    current: null,
    currentStartedAt: null,
    positionMs: 0,
    positionUpdatedAt: now,
    queue: [],
    resumeAtMs: null,
    loop: "off",
    autoplay: false,
    volume,
    pausedReason: null,
    lastError: null,
  };
}
