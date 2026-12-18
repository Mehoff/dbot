import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pino from "pino";
import type {
  ChildProcessHandle,
  ProcessRunner,
  RunOptions,
  RunResult,
  SpawnOptions,
} from "../../core/ProcessRunner.ts";
import type { Track } from "../Track.ts";
import { StreamUnavailableError } from "./StreamResolver.ts";
import { YtDlpStreamResolver } from "./YtDlpStreamResolver.ts";

const track: Track = {
  source: "youtube",
  sourceId: "aaaaaaaaaaa",
  title: "Song",
  artists: [],
  durationMs: 200_000,
  url: "https://music.youtube.com/watch?v=aaaaaaaaaaa",
  isLive: false,
};
const AGE_ERROR =
  "ERROR: [youtube] aaaaaaaaaaa: Sign in to confirm your age. This video may be inappropriate for some users.";
const never = new AbortController().signal;

/** Answers each `run` from a script; records every command line. */
class FakeYtDlp implements ProcessRunner {
  readonly runs: string[][] = [];
  readonly spawns: string[][] = [];
  killed = 0;
  active = 0;
  maxActive = 0;

  constructor(private readonly answer: (args: string[]) => RunResult) {}

  async run(_command: string, args: string[], _options?: RunOptions): Promise<RunResult> {
    this.runs.push(args);
    this.active++;
    this.maxActive = Math.max(this.maxActive, this.active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    this.active--;
    return this.answer(args);
  }

  spawn(_command: string, args: string[], _options?: SpawnOptions): ChildProcessHandle {
    this.spawns.push(args);
    return {
      pid: 1,
      stdout: new ReadableStream(),
      stderr: null,
      exited: new Promise(() => {}),
      hasExited: false,
      kill: () => {
        this.killed++;
      },
    };
  }
}

const ok: RunResult = { exitCode: 0, stdout: "NA\nhttps://rr1.googlevideo.com/x\n", stderr: "" };
const fail = (stderr: string): RunResult => ({ exitCode: 1, stdout: "", stderr });
/** The failure reason, or null if it resolved or threw something else. */
async function reasonOf(resolving: Promise<unknown>): Promise<string | null> {
  try {
    await resolving;
    return null;
  } catch (error) {
    return error instanceof StreamUnavailableError ? error.reason : null;
  }
}

const usesCookies = (args: string[]) => args.includes("--cookies");
/** Anonymous runs fail as age-restricted, cookie runs succeed. */
const ageGate = (args: string[]) => (usesCookies(args) ? ok : fail(AGE_ERROR));

function resolver(
  runner: ProcessRunner,
  options: { cookies?: boolean; pipe?: boolean; tempDir?: string } = {},
) {
  return new YtDlpStreamResolver(
    runner,
    {
      path: "yt-dlp",
      mode: options.pipe ? "pipe" : "url",
      cookiesPath: options.cookies === false ? undefined : "secrets/youtube-cookies.txt",
      tempDir: options.tempDir,
    },
    pino({ level: "silent" }),
  );
}

test("a URL is handed over only once YouTube starts serving it", async () => {
  const availableAt = Math.ceil(Date.now() / 1_000) + 1;
  const runner = new FakeYtDlp(() => ({ ...ok, stdout: `${availableAt}\n${ok.stdout}` }));
  const stream = await resolver(runner).resolveStream(track, never);
  expect(stream).toEqual({ kind: "url", url: "https://rr1.googlevideo.com/x" });
  expect(Date.now()).toBeGreaterThanOrEqual(availableAt * 1_000 - 5);
});

test("the proxy is used for the lookup and handed over with the URL", async () => {
  const proxyUrl = "http://warp:1080";
  const runner = new FakeYtDlp(() => ok);
  const ytDlp = new YtDlpStreamResolver(
    runner,
    { path: "yt-dlp", mode: "url", proxyUrl },
    pino({ level: "silent" }),
  );
  const stream = await ytDlp.resolveStream(track, never);
  expect(runner.runs[0]?.join(" ")).toContain(`--proxy ${proxyUrl}`);
  expect(stream).toMatchObject({ kind: "url", proxyUrl });
});

describe("YtDlpStreamResolver cookies (F13)", () => {
  test("a normal track runs without cookies", async () => {
    const runner = new FakeYtDlp(() => ok);
    await resolver(runner).resolveStream(track, never);
    expect(runner.runs.map(usesCookies)).toEqual([false]);
  });

  test("an age-restricted track is retried with cookies", async () => {
    const runner = new FakeYtDlp(ageGate);
    const stream = await resolver(runner).resolveStream(track, never);
    expect(stream.kind).toBe("url");
    expect(runner.runs.map(usesCookies)).toEqual([false, true]);
  });

  test("other failures are not retried with cookies", async () => {
    for (const stderr of [
      "ERROR: Sign in to confirm you're not a bot",
      "ERROR: Video unavailable",
    ]) {
      const runner = new FakeYtDlp(() => fail(stderr));
      await expect(resolver(runner).resolveStream(track, never)).rejects.toThrow(
        StreamUnavailableError,
      );
      expect(runner.runs.map(usesCookies)).toEqual([false]);
    }
  });

  test("youtubei.js already saying age-restricted goes straight to cookies", async () => {
    const runner = new FakeYtDlp(ageGate);
    await resolver(runner).resolveStream(track, never, { priorReasons: ["age_restricted"] });
    expect(runner.runs.map(usesCookies)).toEqual([true]);
  });

  test("a replay of a known age-restricted track goes straight to cookies", async () => {
    const runner = new FakeYtDlp(ageGate);
    const ytdlp = resolver(runner);
    await ytdlp.resolveStream(track, never);
    await ytdlp.resolveStream(track, never);
    expect(runner.runs.map(usesCookies)).toEqual([false, true, true]);
  });

  test("cookies that don't help become cookies_rejected", async () => {
    const runner = new FakeYtDlp(() => fail(AGE_ERROR));
    expect(await reasonOf(resolver(runner).resolveStream(track, never))).toBe("cookies_rejected");
  });

  test("without a cookies file an age-restricted track stays age_restricted", async () => {
    const runner = new FakeYtDlp(() => fail(AGE_ERROR));
    const resolving = resolver(runner, { cookies: false }).resolveStream(track, never);
    expect(await reasonOf(resolving)).toBe("age_restricted");
    expect(runner.runs).toHaveLength(1);
  });

  test("cookie runs never overlap", async () => {
    const runner = new FakeYtDlp(() => ok);
    const ytdlp = resolver(runner);
    const hints = { priorReasons: ["age_restricted" as const] };
    await Promise.all([
      ytdlp.resolveStream(track, never, hints),
      ytdlp.resolveStream({ ...track, sourceId: "bbbbbbbbbbb" }, never, hints),
    ]);
    expect(runner.runs.every(usesCookies)).toBe(true);
    expect(runner.maxActive).toBe(1);
  });

  test("pipe mode uses a private copy of the cookies and removes it on dispose", async () => {
    const dir = await mkdtemp(join(tmpdir(), "hovorylka-test-"));
    const cookiesPath = join(dir, "cookies.txt");
    await writeFile(cookiesPath, "# Netscape HTTP Cookie File\n");
    const runner = new FakeYtDlp(() => ok);
    const ytdlp = new YtDlpStreamResolver(
      runner,
      { path: "yt-dlp", mode: "pipe", cookiesPath, tempDir: dir },
      pino({ level: "silent" }),
    );

    const stream = await ytdlp.resolveStream(track, never, { priorReasons: ["age_restricted"] });
    const args = runner.spawns[0] ?? [];
    const copy = args[args.indexOf("--cookies") + 1] ?? "";
    expect(copy).not.toBe(cookiesPath);
    expect(existsSync(copy)).toBe(true);

    if (stream.kind !== "pipe") throw new Error("expected a pipe");
    stream.dispose();
    stream.dispose();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(runner.killed).toBe(1);
    expect(existsSync(copy)).toBe(false);
    expect(await readdir(dir)).toEqual(["cookies.txt"]);
  });

  test("pipe mode stays anonymous for a normal track", async () => {
    const runner = new FakeYtDlp(() => ok);
    await resolver(runner, { pipe: true }).resolveStream(track, never);
    expect(runner.spawns.map(usesCookies)).toEqual([false]);
  });
});
