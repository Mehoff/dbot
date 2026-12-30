import { describe, expect, test } from "bun:test";
import { NoSubscriberBehavior } from "@discordjs/voice";
import pino from "pino";
import type { ChildProcessHandle, ProcessRunner, RunResult } from "../../core/ProcessRunner.ts";
import { StreamUnavailableError } from "../streams/StreamResolver.ts";
import type { Track } from "../Track.ts";
import {
  AudioPipeline,
  PlaybackError,
  type StreamProblem,
  type StreamSource,
  type TrackEndReason,
} from "./AudioPipeline.ts";

const logger = pino({ level: "silent" });
const FRAME_BYTES = 3840; // 20ms of s16le 48kHz stereo

const track = (durationMs: number | null): Track => ({
  source: "youtube",
  sourceId: "lYBUbBu4W08",
  title: "Never Gonna Give You Up",
  artists: ["Rick Astley"],
  durationMs,
  url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
  isLive: durationMs === null,
});

interface FakeProcess {
  args: string[];
  killed: boolean;
  handle: ChildProcessHandle;
}

/**
 * Each spawn plays the next scripted "ffmpeg run": N ms of silence, then exit with `code`.
 * `stallMs` pauses the output halfway.
 */
class FakeFfmpeg implements ProcessRunner {
  readonly spawned: FakeProcess[] = [];
  constructor(private readonly script: { ms: number; code: number; stallMs?: number }[]) {}

  spawn(_command: string, args: string[]): ChildProcessHandle {
    const run = this.script[this.spawned.length] ?? { ms: 0, code: 0 };
    let frames = Math.round(run.ms / 20);
    const stallAt = Math.floor(frames / 2);
    let resolveExit: (code: number) => void = () => {};
    let hasExited = false;
    const exited = new Promise<number>((resolve) => {
      resolveExit = (code) => {
        if (hasExited) return;
        hasExited = true;
        resolve(code);
      };
    });
    let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stdout = new ReadableStream<Uint8Array>({
      start: (c) => {
        streamController = c;
      },
      pull: async (c) => {
        if (run.stallMs && frames === stallAt) await Bun.sleep(run.stallMs);
        if (frames-- > 0) return c.enqueue(new Uint8Array(FRAME_BYTES));
        c.close();
        resolveExit(run.code);
      },
      // Like the real one: EPIPE when the player closes the pipe early.
      cancel: () => resolveExit(224),
    });
    const proc: FakeProcess = {
      args,
      killed: false,
      handle: {
        pid: this.spawned.length + 1,
        stdout,
        stderr: new ReadableStream({ start: (c) => c.close() }),
        exited,
        get hasExited() {
          return hasExited;
        },
        kill: () => {
          proc.killed = true;
          try {
            streamController?.close();
          } catch {}
          resolveExit(1);
        },
      },
    };
    this.spawned.push(proc);
    return proc.handle;
  }

  run(): Promise<RunResult> {
    throw new Error("not used");
  }

  allExited(): boolean {
    return this.spawned.every((p) => p.handle.hasExited);
  }
}

const urlStreams: StreamSource = {
  resolveStream: async () => ({ resolver: "fake", stream: { kind: "url", url: "https://x/a" } }),
};

function pipeline(ffmpeg: FakeFfmpeg, streams: StreamSource = urlStreams) {
  const audio = new AudioPipeline({
    streams,
    runner: ffmpeg,
    ffmpegPath: "ffmpeg",
    logger,
    noSubscriber: NoSubscriberBehavior.Play,
  });
  const events: string[] = [];
  const problems: StreamProblem[] = [];
  audio.on("streamProblem", (_t, problem) => problems.push(problem));
  audio.on("trackStart", () => events.push("start"));
  audio.on("trackEnd", (_t, reason) => events.push(`end:${reason}`));
  audio.on("trackError", () => events.push("error"));
  const ended = () =>
    new Promise<TrackEndReason>((resolve) =>
      audio.once("trackEnd", (_t, reason) => resolve(reason)),
    );
  return { audio, events, problems, ended };
}

describe("AudioPipeline", () => {
  test("a track that plays to the end finishes", async () => {
    const ffmpeg = new FakeFfmpeg([{ ms: 300, code: 0 }]);
    const { audio, events, ended } = pipeline(ffmpeg);
    const done = ended();
    expect(await audio.play(track(300))).toEqual({ resolver: "fake" });
    expect(await done).toBe("finished");
    expect(events).toEqual(["start", "end:finished"]);
    expect(ffmpeg.allExited()).toBe(true);
    expect(audio.track).toBeNull();
  });

  test("a stall in the middle of the stream doesn't end the track", async () => {
    const ffmpeg = new FakeFfmpeg([{ ms: 400, code: 0, stallMs: 700 }]);
    const { audio, events, ended } = pipeline(ffmpeg);
    const done = ended();
    await audio.play(track(400));
    expect(await done).toBe("finished");
    expect(ffmpeg.spawned).toHaveLength(1);
    expect(events).toEqual(["start", "end:finished"]);
  });

  test("an early end retries once from the current position", async () => {
    const ffmpeg = new FakeFfmpeg([
      { ms: 200, code: 1 },
      { ms: 400, code: 0 },
    ]);
    const { audio, events, problems, ended } = pipeline(ffmpeg);
    const done = ended();
    await audio.play(track(600));
    expect(await done).toBe("finished");
    expect(ffmpeg.spawned).toHaveLength(2);
    const retryArgs = ffmpeg.spawned[1]?.args ?? [];
    expect(Number(retryArgs[retryArgs.indexOf("-ss") + 1])).toBeGreaterThan(0.1);
    expect(events).toEqual(["start", "end:finished"]); // no second trackStart
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ kind: "interrupted" });
    expect(problems[0]?.detail).toMatch(/^Broke off at 0s of 1s \(fake, ffmpeg exit 1\)/);
    expect(ffmpeg.allExited()).toBe(true);
  });

  test("a second early end fails the track", async () => {
    const ffmpeg = new FakeFfmpeg([
      { ms: 100, code: 1 },
      { ms: 100, code: 1 },
    ]);
    const { audio, events, ended } = pipeline(ffmpeg);
    const done = ended();
    await audio.play(track(10_000));
    expect(await done).toBe("error");
    expect(events).toEqual(["start", "error", "end:error"]);
    expect(ffmpeg.allExited()).toBe(true);
  });

  test("a failed re-resolve during retry fails the track", async () => {
    const ffmpeg = new FakeFfmpeg([{ ms: 100, code: 1 }]);
    let calls = 0;
    const streams: StreamSource = {
      resolveStream: async () => {
        if (calls++ === 0) return { resolver: "fake", stream: { kind: "url", url: "https://x" } };
        throw new StreamUnavailableError("removed", "gone");
      },
    };
    const { audio, events, ended } = pipeline(ffmpeg, streams);
    const done = ended();
    await audio.play(track(10_000));
    expect(await done).toBe("error");
    expect(events).toEqual(["start", "error", "end:error"]);
  });

  test("stop() kills ffmpeg and ends the track as stopped", async () => {
    const ffmpeg = new FakeFfmpeg([{ ms: 60_000, code: 0 }]);
    const { audio, events } = pipeline(ffmpeg);
    await audio.play(track(60_000));
    audio.stop();
    expect(ffmpeg.spawned[0]?.killed).toBe(true);
    expect(events.at(-1)).toBe("end:stopped");
    expect(audio.track).toBeNull();
  });

  test("play() while playing skips the old track and kills its process", async () => {
    const ffmpeg = new FakeFfmpeg([
      { ms: 60_000, code: 0 },
      { ms: 60_000, code: 0 },
    ]);
    const { audio, events } = pipeline(ffmpeg);
    await audio.play(track(60_000));
    await audio.play({ ...track(60_000), sourceId: "next" });
    expect(ffmpeg.spawned[0]?.killed).toBe(true);
    expect(events).toContain("end:skipped");
    expect(audio.track?.sourceId).toBe("next");
    audio.destroy();
    expect(ffmpeg.allExited()).toBe(true);
  });

  test("20 skips leave no process running", async () => {
    const ffmpeg = new FakeFfmpeg(Array.from({ length: 21 }, () => ({ ms: 60_000, code: 0 })));
    const { audio } = pipeline(ffmpeg);
    for (let i = 0; i < 20; i++) await audio.play({ ...track(60_000), sourceId: `t${i}` });
    audio.stop();
    expect(ffmpeg.spawned).toHaveLength(20);
    expect(ffmpeg.allExited()).toBe(true);
  });

  test("an unresolvable track rejects and emits nothing", async () => {
    const streams: StreamSource = {
      resolveStream: async () => {
        throw new StreamUnavailableError("age_restricted", "age");
      },
    };
    const { audio, events } = pipeline(new FakeFfmpeg([]), streams);
    expect(audio.play(track(1000))).rejects.toBeInstanceOf(StreamUnavailableError);
    expect(events).toEqual([]);
  });

  test("reports that another resolver had to step in", async () => {
    const fallback = { reason: "bot_check" as const, detail: "a: blocked; b: worked" };
    const { audio, problems } = pipeline(new FakeFfmpeg([{ ms: 60_000, code: 0 }]), {
      resolveStream: async () => ({
        resolver: "b",
        stream: { kind: "url", url: "https://x" },
        fallback,
      }),
    });
    await audio.play(track(60_000));
    expect(problems).toEqual([{ kind: "fallback", ...fallback }]);
    audio.destroy();
  });

  test("a play() that can't resolve leaves the current track playing", async () => {
    const ffmpeg = new FakeFfmpeg([{ ms: 60_000, code: 0 }]);
    let calls = 0;
    const streams: StreamSource = {
      resolveStream: async () => {
        if (calls++ === 0) return { resolver: "fake", stream: { kind: "url", url: "https://x" } };
        throw new StreamUnavailableError("age_restricted", "age");
      },
    };
    const { audio, events } = pipeline(ffmpeg, streams);
    await audio.play(track(60_000));
    expect(audio.play({ ...track(1000), sourceId: "blocked" })).rejects.toBeInstanceOf(
      StreamUnavailableError,
    );
    await Bun.sleep(50);
    expect(audio.track?.sourceId).toBe("lYBUbBu4W08");
    expect(ffmpeg.spawned[0]?.killed).toBe(false);
    expect(events).not.toContain("end:skipped");
    audio.destroy();
  });

  test("a newer play() aborts the older one's resolve", async () => {
    const signals: AbortSignal[] = [];
    const streams: StreamSource = {
      resolveStream: (_track, signal) => {
        signals.push(signal);
        if (signals.length === 1) {
          return new Promise((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason)),
          );
        }
        return Promise.resolve({ resolver: "fake", stream: { kind: "url", url: "https://x" } });
      },
    };
    const { audio } = pipeline(new FakeFfmpeg([{ ms: 60_000, code: 0 }]), streams);
    const first = audio.play({ ...track(60_000), sourceId: "first" });
    await audio.play({ ...track(60_000), sourceId: "second" });
    expect(first).rejects.toBeInstanceOf(PlaybackError);
    expect(signals[0]?.aborted).toBe(true);
    expect(audio.track?.sourceId).toBe("second");
    audio.destroy();
  });

  test("setVolume applies to the playing resource without restarting", async () => {
    const ffmpeg = new FakeFfmpeg([{ ms: 60_000, code: 0 }]);
    const { audio } = pipeline(ffmpeg);
    await audio.play(track(60_000));
    audio.setVolume(50);
    expect(audio.volume).toBe(50);
    expect(ffmpeg.spawned).toHaveLength(1);
    audio.setVolume(500);
    expect(audio.volume).toBe(200);
    audio.destroy();
  });
});
