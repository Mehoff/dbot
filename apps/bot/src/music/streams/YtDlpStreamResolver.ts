import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "../../core/Logger.ts";
import { Mutex } from "../../core/Mutex.ts";
import { type ProcessRunner, readTail } from "../../core/ProcessRunner.ts";
import type { Track } from "../Track.ts";
import {
  classifyUnavailableReason,
  type ResolvedStream,
  type ResolveHints,
  type StreamResolver,
  StreamUnavailableError,
} from "./StreamResolver.ts";
import { streamUrlExpiry } from "./YoutubeiStreamResolver.ts";

export interface YtDlpOptions {
  path: string;
  mode: "url" | "pipe";
  /** Netscape cookies.txt of a separate, age-verified account. Used only for age-restricted videos. */
  cookiesPath?: string | undefined;
  proxyUrl?: string | undefined;
  now?: () => number;
  /** Where pipe mode puts its per-process copy of the cookies. Default: the OS temp dir. */
  tempDir?: string;
}

/** How long a video stays known as age-restricted (replays and loops skip the anonymous try). */
const AGE_MEMO_TTL_MS = 60 * 60_000;
const MAX_MEMO_ENTRIES = 1_000;

/**
 * Fallback resolver: the yt-dlp binary, the most aggressively maintained extractor. Needs a JS
 * runtime (deno) on PATH for YouTube's player challenges. "url" mode prints the stream URL
 * (fast); "pipe" mode streams the download through stdout, for when URLs are blocked.
 *
 * Cookies (F13) are a login, so they're used as little as possible: always anonymous first, and
 * `--cookies` only for a video known to be age-restricted. yt-dlp writes refreshed cookies back
 * to the file on exit, so cookie runs are serialized (url mode) or use a throwaway copy (pipe mode).
 */
export class YtDlpStreamResolver implements StreamResolver {
  readonly name = "yt-dlp";
  private readonly cookieWriter = new Mutex();
  /** videoId → when the "age-restricted" memo expires. */
  private readonly ageRestricted = new Map<string, number>();
  private readonly now: () => number;

  constructor(
    private readonly runner: ProcessRunner,
    private readonly options: YtDlpOptions,
    private readonly logger: Logger,
  ) {
    this.now = options.now ?? Date.now;
  }

  supports(track: Track): boolean {
    return track.source === "youtube";
  }

  async resolveStream(
    track: Track,
    signal: AbortSignal,
    hints: ResolveHints = { priorReasons: [] },
  ): Promise<ResolvedStream> {
    const { cookiesPath } = this.options;
    if (cookiesPath && hints.priorReasons.includes("age_restricted")) {
      this.rememberAgeRestricted(track.sourceId);
    }
    const withCookies = cookiesPath && this.isAgeRestricted(track.sourceId) ? cookiesPath : null;

    // Pipe mode can't retry: yt-dlp's error only arrives after the stream has been handed over.
    if (this.options.mode === "pipe") return this.pipe(track, withCookies);
    if (withCookies) return this.urlWithCookies(track, signal, withCookies);
    try {
      return await this.url(track, signal, []);
    } catch (error) {
      const ageRestricted =
        error instanceof StreamUnavailableError && error.reason === "age_restricted";
      if (!cookiesPath || !ageRestricted) throw error;
      this.rememberAgeRestricted(track.sourceId);
      this.logger.info({ sourceId: track.sourceId }, "Age-restricted, retrying with cookies");
      return this.urlWithCookies(track, signal, cookiesPath);
    }
  }

  private async urlWithCookies(
    track: Track,
    signal: AbortSignal,
    cookiesPath: string,
  ): Promise<ResolvedStream> {
    try {
      return await this.cookieWriter.run(() => this.url(track, signal, ["--cookies", cookiesPath]));
    } catch (error) {
      if (!(error instanceof StreamUnavailableError && error.reason === "age_restricted")) {
        throw error;
      }
      // Never the file's contents: it's a login.
      this.logger.warn(
        { sourceId: track.sourceId, cookiesPath },
        "YouTube rejected the cookies: re-export them (see F13 runbook)",
      );
      throw new StreamUnavailableError("cookies_rejected", error.message, { cause: error });
    }
  }

  private async url(
    track: Track,
    signal: AbortSignal,
    extraArgs: string[],
  ): Promise<ResolvedStream> {
    const result = await this.runner.run(
      this.options.path,
      [...baseArgs(track), ...this.proxyArgs, ...extraArgs, ...PRINT_STREAM, watchUrl(track)],
      { signal },
    );
    signal.throwIfAborted();
    const lines = result.stdout.split(/\r?\n/).map((line) => line.trim());
    const url = lines.find((line) => line.startsWith("http"));
    if (result.exitCode !== 0 || !url) throw errorFromStderr(result.stderr, result.exitCode);
    const waitMs = Number(lines[0]) * 1_000 - this.now();
    if (waitMs > 0) {
      this.logger.debug({ sourceId: track.sourceId, waitMs }, "Waiting for the yt-dlp URL");
      await delay(waitMs, undefined, { signal });
    }
    const expiresAt = streamUrlExpiry(url);
    const { proxyUrl } = this.options;
    return { kind: "url", url, proxyUrl, ...(expiresAt ? { expiresAt } : {}) };
  }

  private async pipe(track: Track, cookiesPath: string | null): Promise<ResolvedStream> {
    // The process lives for the whole track: a private copy keeps its write-back off the shared file.
    const copyDir = cookiesPath
      ? await mkdtemp(join(this.options.tempDir ?? tmpdir(), "hovorylka-cookies-"))
      : null;
    const cookieArgs: string[] = [];
    if (cookiesPath && copyDir) {
      const copy = join(copyDir, "cookies.txt");
      await copyFile(cookiesPath, copy);
      cookieArgs.push("--cookies", copy);
    }
    const proc = this.runner.spawn(
      this.options.path,
      [...baseArgs(track), ...this.proxyArgs, ...cookieArgs, "-o", "-", watchUrl(track)],
      { stderr: "pipe" },
    );
    const stderr = proc.stderr ? readTail(proc.stderr) : Promise.resolve("");
    void proc.exited.then(async (code) => {
      if (code !== 0) {
        const message = await stderr;
        this.logger.warn({ code, sourceId: track.sourceId, stderr: message }, "yt-dlp pipe exited");
      }
    });
    let disposed = false;
    return {
      kind: "pipe",
      stream: proc.stdout,
      dispose: () => {
        if (disposed) return;
        disposed = true;
        proc.kill();
        if (copyDir) {
          rm(copyDir, { recursive: true, force: true }).catch((error: unknown) => {
            this.logger.warn({ err: error }, "Removing the cookies copy failed");
          });
        }
      },
    };
  }

  private get proxyArgs(): string[] {
    return this.options.proxyUrl ? ["--proxy", this.options.proxyUrl] : [];
  }

  private isAgeRestricted(videoId: string): boolean {
    const until = this.ageRestricted.get(videoId);
    if (until === undefined) return false;
    if (until > this.now()) return true;
    this.ageRestricted.delete(videoId);
    return false;
  }

  private rememberAgeRestricted(videoId: string): void {
    if (this.ageRestricted.size >= MAX_MEMO_ENTRIES) {
      const now = this.now();
      for (const [id, until] of this.ageRestricted) if (until <= now) this.ageRestricted.delete(id);
      if (this.ageRestricted.size >= MAX_MEMO_ENTRIES) this.ageRestricted.clear();
    }
    this.ageRestricted.set(videoId, this.now() + AGE_MEMO_TTL_MS);
  }
}

/**
 * `available_at` (epoch seconds, or "NA"), then the URL. YouTube answers 403 until that moment, about
 * 6s after the lookup. yt-dlp's own downloads wait for it, but printing the URL doesn't.
 */
const PRINT_STREAM = ["--print", "%(available_at)s", "--print", "%(url)s"];

function baseArgs(track: Track): string[] {
  return [
    "--no-playlist",
    "--no-warnings",
    "--no-progress",
    "-f",
    track.isLive ? "bestaudio/best" : "bestaudio[acodec=opus]/bestaudio/best",
  ];
}

function watchUrl(track: Track): string {
  return `https://www.youtube.com/watch?v=${track.sourceId}`;
}

export function errorFromStderr(stderr: string, exitCode: number): StreamUnavailableError {
  const line =
    stderr
      .split(/\r?\n/)
      .reverse()
      .find((l) => l.startsWith("ERROR:")) ?? stderr.trim().split(/\r?\n/).at(-1);
  const message = line?.trim() || `yt-dlp exited with code ${exitCode}`;
  return new StreamUnavailableError(classifyUnavailableReason(message), message);
}
