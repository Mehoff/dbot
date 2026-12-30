import { EventEmitter } from "node:events";
import type { UnavailableReason } from "@hovorylka/shared";
import pino from "pino";
import {
  type AudioPipelineEvents,
  PlaybackError,
  type PlayOptions,
  type TrackEndReason,
} from "../../music/audio/AudioPipeline.ts";
import { StreamUnavailableError } from "../../music/streams/StreamResolver.ts";
import type { Track } from "../../music/Track.ts";
import { VoiceConnectError, type VoiceSessionEvents } from "../../music/voice/VoiceSession.ts";
import { GuildPlayer, type PlayerAudio, type PlayerVoice } from "../GuildPlayer.ts";

export const GUILD_ID = "876543210987654321";
export const CHANNEL_ID = "111111111111111111";
export const actor = { userId: "123456789012345678", displayName: "Illia" };

export const track = (sourceId: string): Track => ({
  source: "youtube",
  sourceId,
  title: sourceId,
  artists: [],
  durationMs: 60_000,
  url: `https://music.youtube.com/watch?v=${sourceId}`,
  isLive: false,
});

export class FakeVoice extends EventEmitter<VoiceSessionEvents> implements PlayerVoice {
  channelId: string | null = null;
  failNextJoin = false;

  async join(channelId: string): Promise<void> {
    if (this.failNextJoin) {
      this.failNextJoin = false;
      this.channelId = null;
      throw new VoiceConnectError("timed out");
    }
    this.channelId = channelId;
  }

  leave(): void {
    this.channelId = null;
  }

  /** Kicked / channel deleted. */
  drop(): void {
    this.channelId = null;
    this.emit("disconnected", "WebSocketClose, code 4014");
  }
}

interface PendingStart {
  track: Track;
  startAtMs: number;
  resolve: (value: { resolver: string }) => void;
  reject: (error: Error) => void;
}

/**
 * Behaves like AudioPipeline from the outside: play() resolves when the test says so, stop()
 * cancels a pending start (PlaybackError) and ends a playing track synchronously.
 */
export class FakeAudio extends EventEmitter<AudioPipelineEvents> implements PlayerAudio {
  positionMs = 0;
  paused = false;
  volume = 0;
  playing: Track | null = null;
  pending: PendingStart | null = null;
  readonly started: { sourceId: string; startAtMs: number }[] = [];

  play(track: Track, options: PlayOptions = {}): Promise<{ resolver: string }> {
    this.pending?.reject(new PlaybackError("superseded"));
    return new Promise((resolve, reject) => {
      this.pending = { track, startAtMs: options.startAtMs ?? 0, resolve, reject };
    });
  }

  /** The pending stream resolved: audio starts. */
  start(): void {
    const pending = this.take();
    this.playing = pending.track;
    this.started.push({ sourceId: pending.track.sourceId, startAtMs: pending.startAtMs });
    pending.resolve({ resolver: "fake" });
    this.emit("trackStart", pending.track);
  }

  /** The pending stream can't be resolved. */
  unavailable(reason: UnavailableReason = "removed"): void {
    this.take().reject(new StreamUnavailableError(reason, "nope"));
  }

  finish(): void {
    this.end("finished");
  }

  /** The stream broke mid-track (after the pipeline's own retry). */
  crash(): void {
    if (this.playing) this.emit("trackError", this.playing, new PlaybackError("broken"));
    this.end("error");
  }

  stop(reason: Extract<TrackEndReason, "skipped" | "stopped"> = "stopped"): void {
    this.pending?.reject(new PlaybackError("superseded"));
    this.pending = null;
    this.end(reason);
  }

  pause(): boolean {
    this.paused = true;
    return this.playing !== null;
  }

  unpause(): boolean {
    this.paused = false;
    return this.playing !== null;
  }

  setVolume(percent: number): void {
    this.volume = percent;
  }

  destroy(): void {
    this.stop();
  }

  private take(): PendingStart {
    const pending = this.pending;
    if (!pending) throw new Error("no pending start");
    this.pending = null;
    return pending;
  }

  private end(reason: TrackEndReason): void {
    const playing = this.playing;
    if (!playing) return;
    this.playing = null;
    this.paused = false;
    this.emit("trackEnd", playing, reason);
  }
}

/** Lets queued microtasks and the player's operation chain run. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

export function createPlayer(options: { maxQueueSize?: number } = {}) {
  const voice = new FakeVoice();
  const audio = new FakeAudio();
  let id = 0;
  const player = new GuildPlayer(GUILD_ID, voice, audio, {
    defaultVolume: 50,
    maxQueueSize: options.maxQueueSize ?? 500,
    logger: pino({ level: "silent" }),
    now: () => 1_000,
    newId: () => `item-${++id}`,
    random: () => 0,
  });
  return { player, voice, audio };
}
