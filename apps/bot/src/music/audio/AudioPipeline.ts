import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import { setTimeout as delay } from "node:timers/promises";
import {
  type AudioPlayer,
  AudioPlayerStatus,
  type AudioResource,
  createAudioPlayer,
  createAudioResource,
  NoSubscriberBehavior,
  StreamType,
} from "@discordjs/voice";
import type { UnavailableReason } from "@hovorylka/shared";
import type { Logger } from "../../core/Logger.ts";
import { type ChildProcessHandle, type ProcessRunner, readTail } from "../../core/ProcessRunner.ts";
import type { ResolvedStream } from "../streams/StreamResolver.ts";
import type { ChainResult } from "../streams/StreamResolverChain.ts";
import type { Track } from "../Track.ts";
import { buildFfmpegArgs } from "./ffmpegArgs.ts";

/** `interrupted`: the bot left voice mid-track (the track goes back to the queue). */
export type TrackEndReason = "finished" | "skipped" | "stopped" | "interrupted" | "error";

/** Something the listeners may not even notice, for the logs page (F18). `detail` is technical text. */
export type StreamProblem =
  /** The audio broke off, and the pipeline is about to try again from the same position. */
  | { kind: "interrupted"; detail: string }
  /** The preferred way to get the audio failed (`reason`), another one worked. */
  | { kind: "fallback"; reason: UnavailableReason; detail: string };

export interface AudioPipelineEvents {
  trackStart: [track: Track];
  trackEnd: [track: Track, reason: TrackEndReason];
  trackError: [track: Track, error: Error];
  streamProblem: [track: Track, problem: StreamProblem];
}

export interface PlayOptions {
  startAtMs?: number;
}

/** What the pipeline needs from StreamResolverChain. */
export interface StreamSource {
  resolveStream(track: Track, signal: AbortSignal): Promise<ChainResult>;
}

export interface AudioPipelineDeps {
  streams: StreamSource;
  runner: ProcessRunner;
  ffmpegPath: string;
  logger: Logger;
  /** Default Pause (don't lose audio while the connection blips). Tests use Play to run without voice. */
  noSubscriber?: NoSubscriberBehavior;
}

export class PlaybackError extends Error {
  override readonly name = "PlaybackError";
}

/** A track ending more than this before its duration counts as a stream failure. */
const EARLY_END_TOLERANCE_MS = 5_000;
const FFMPEG_EXIT_WAIT_MS = 1_500;
/**
 * How many 20ms frames a live stream may stall (10s, played as silence) before the player gives up.
 * The library's default is 5 (100ms), but googlevideo sends some videos in bursts with 300–900ms
 * gaps. Longer than ffmpeg's 5s reconnect delay. A stream that ends doesn't wait for this.
 */
const MAX_MISSED_FRAMES = 500;

interface Playing {
  track: Track;
  /** Bumped by every play/stop, so events from an old resource are ignored. */
  generation: number;
  startAtMs: number;
  resource: AudioResource<number>;
  ffmpeg: ChildProcessHandle;
  ffmpegStderr: Promise<string>;
  stream: ResolvedStream;
  resolver: string;
  abort: AbortController;
  started: boolean;
  retried: boolean;
  playerError: Error | null;
}

/**
 * One guild's audio: resolves the stream at play time, runs ffmpeg → PCM, and plays it through an
 * AudioPlayer with inline volume. Owns the ffmpeg (and yt-dlp pipe) process for the current track
 * and always kills it when the track ends, however it ends.
 */
export class AudioPipeline extends EventEmitter<AudioPipelineEvents> {
  readonly player: AudioPlayer;
  private current: Playing | null = null;
  /** The in-flight resolve of the latest play(), aborted when superseded. */
  private pending: AbortController | null = null;
  private generation = 0;
  private volumePercent = 100;

  constructor(private readonly deps: AudioPipelineDeps) {
    super();
    this.player = createAudioPlayer({
      behaviors: {
        noSubscriber: deps.noSubscriber ?? NoSubscriberBehavior.Pause,
        maxMissedFrames: MAX_MISSED_FRAMES,
      },
    });
    this.player.on("stateChange", (from, to) => {
      if (to.status === AudioPlayerStatus.Playing && from.status === AudioPlayerStatus.Buffering) {
        this.onResourceStarted((to.resource as AudioResource<number>).metadata);
      }
      if (to.status === AudioPlayerStatus.Idle && from.status !== AudioPlayerStatus.Idle) {
        void this.onResourceEnded((from.resource as AudioResource<number>).metadata);
      }
    });
    this.player.on("error", (error) => {
      const generation = (error.resource as AudioResource<number>).metadata;
      if (this.current?.generation === generation) this.current.playerError = error;
      this.deps.logger.warn({ err: error }, "Audio player error");
    });
  }

  get track(): Track | null {
    return this.current?.track ?? null;
  }

  get positionMs(): number {
    const current = this.current;
    return current ? current.startAtMs + current.resource.playbackDuration : 0;
  }

  get isPaused(): boolean {
    const status = this.player.state.status;
    return status === AudioPlayerStatus.Paused || status === AudioPlayerStatus.AutoPaused;
  }

  get volume(): number {
    return this.volumePercent;
  }

  /**
   * Starts `track`. Whatever is playing keeps playing until the new stream is resolved, and is
   * only then replaced (ended as "skipped"). Rejects if the stream can't be resolved
   * (`StreamUnavailableError`), leaving the current track untouched and emitting nothing, or with
   * `PlaybackError` if another play()/stop() superseded this one.
   */
  async play(track: Track, options: PlayOptions = {}): Promise<{ resolver: string }> {
    const generation = ++this.generation;
    return this.start(track, options.startAtMs ?? 0, generation, false);
  }

  /** Ends the current track (if any) with `reason` and kills its processes. */
  stop(reason: Extract<TrackEndReason, "skipped" | "stopped" | "interrupted"> = "stopped"): void {
    this.generation++;
    this.pending?.abort();
    this.end(reason);
    this.player.stop(true);
  }

  pause(): boolean {
    return this.player.pause(true);
  }

  unpause(): boolean {
    return this.player.unpause();
  }

  /** 0–200, perceptual curve. Applied to the live resource: no restart, no gap. */
  setVolume(percent: number): void {
    this.volumePercent = Math.max(0, Math.min(200, percent));
    this.current?.resource.volume?.setVolumeLogarithmic(this.volumePercent / 100);
  }

  destroy(): void {
    this.stop("stopped");
    this.removeAllListeners();
  }

  private async start(
    track: Track,
    startAtMs: number,
    generation: number,
    retried: boolean,
  ): Promise<{ resolver: string }> {
    const abort = new AbortController();
    if (!retried) {
      // A newer play() wins: stop resolving the older request.
      this.pending?.abort();
      this.pending = abort;
    }
    let resolved: ChainResult;
    try {
      resolved = await this.deps.streams.resolveStream(track, abort.signal);
    } catch (error) {
      if (abort.signal.aborted) throw new PlaybackError("Superseded by another play/stop");
      throw error;
    } finally {
      if (this.pending === abort) this.pending = null;
    }
    const { stream, resolver, fallback } = resolved;
    if (generation !== this.generation) {
      // play()/stop() was called while we were resolving.
      if (stream.kind === "pipe") stream.dispose();
      throw new PlaybackError("Superseded by another play/stop");
    }
    // Only now that the new stream is ready does the old track make way.
    if (this.current && this.current.generation !== generation) this.end("skipped");

    const ffmpeg = this.deps.runner.spawn(
      this.deps.ffmpegPath,
      buildFfmpegArgs({
        input:
          stream.kind === "url"
            ? { kind: "url", url: stream.url, headers: stream.headers, proxyUrl: stream.proxyUrl }
            : { kind: "pipe" },
        startAtMs,
      }),
      { stderr: "pipe", ...(stream.kind === "pipe" ? { stdin: stream.stream } : {}) },
    );
    const ffmpegStderr = ffmpeg.stderr ? readTail(ffmpeg.stderr) : Promise.resolve("");
    const pcm = Readable.fromWeb(ffmpeg.stdout as NodeWebReadableStream<Uint8Array>);
    const resource = createAudioResource(pcm, {
      inputType: StreamType.Raw,
      inlineVolume: true,
      metadata: generation,
    });
    resource.volume?.setVolumeLogarithmic(this.volumePercent / 100);

    const previous = this.current;
    this.current = {
      track,
      generation,
      startAtMs,
      resource,
      ffmpeg,
      ffmpegStderr,
      stream,
      resolver,
      abort,
      started: previous?.generation === generation ? previous.started : false,
      retried,
      playerError: null,
    };
    this.deps.logger.debug(
      // Not `pid`: that's pino's own field (the bot's pid), and the pretty printer shows it in the header.
      { sourceId: track.sourceId, resolver, startAtMs, ffmpegPid: ffmpeg.pid },
      "ffmpeg started",
    );
    this.player.play(resource);
    if (fallback) this.emit("streamProblem", track, { kind: "fallback", ...fallback });
    return { resolver };
  }

  private onResourceStarted(generation: number): void {
    const current = this.current;
    if (!current || current.generation !== generation || current.started) return;
    current.started = true;
    this.emit("trackStart", current.track);
  }

  private async onResourceEnded(generation: number): Promise<void> {
    const current = this.current;
    if (!current || current.generation !== generation) return; // stopped/replaced on purpose

    const position = this.positionMs;
    const exitCode = await Promise.race([current.ffmpeg.exited, delay(FFMPEG_EXIT_WAIT_MS, null)]);
    if (this.current !== current) return;

    const endedEarly =
      current.track.durationMs === null ||
      position < current.track.durationMs - EARLY_END_TOLERANCE_MS;
    const failed =
      current.playerError !== null || (exitCode !== null && exitCode !== 0) || endedEarly;
    if (!failed) {
      this.end("finished");
      return;
    }

    const stderr = await current.ffmpegStderr.catch(() => "");
    const log = this.deps.logger.child({ sourceId: current.track.sourceId });
    const detail = describeBreak(current, position, exitCode, stderr);
    if (!current.retried) {
      // URL expiry, a transient 403 or a network blip: re-resolve and continue where we were.
      log.warn(
        { position, exitCode, stderr },
        "Stream ended early, retrying from the current position",
      );
      this.emit("streamProblem", current.track, { kind: "interrupted", detail });
      this.cleanup(current);
      try {
        await this.start(current.track, position, generation, true);
        return;
      } catch (error) {
        if (error instanceof PlaybackError) return;
        this.fail(current, error);
        return;
      }
    }
    this.fail(current, new PlaybackError(detail));
  }

  private fail(playing: Playing, error: unknown): void {
    const err = error instanceof Error ? error : new Error(String(error));
    this.deps.logger.warn({ err, sourceId: playing.track.sourceId }, "Track failed");
    if (this.current === playing || this.current?.generation === playing.generation) {
      this.emit("trackError", playing.track, err);
      this.end("error");
    }
  }

  /** Clears `current`, kills its processes and emits trackEnd. */
  private end(reason: TrackEndReason): void {
    const current = this.current;
    if (!current) return;
    this.current = null;
    this.cleanup(current);
    this.emit("trackEnd", current.track, reason);
  }

  private cleanup(playing: Playing): void {
    playing.abort.abort();
    playing.ffmpeg.kill();
    if (playing.stream.kind === "pipe") playing.stream.dispose();
  }
}

function describeBreak(
  { track, resolver, playerError }: Playing,
  positionMs: number,
  exitCode: number | null,
  stderr: string,
): string {
  const seconds = (ms: number) => `${Math.round(ms / 1_000)}s`;
  const length = track.durationMs === null ? "a live stream" : seconds(track.durationMs);
  const exit = exitCode === null ? "ffmpeg still running" : `ffmpeg exit ${exitCode}`;
  const causes = [playerError?.message, stderr.trim()].filter(Boolean).join("; ");
  return `Broke off at ${seconds(positionMs)} of ${length} (${resolver}, ${exit})${causes && `: ${causes}`}`;
}
