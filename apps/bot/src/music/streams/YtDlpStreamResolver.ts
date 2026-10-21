import type { Logger } from "../../core/Logger.ts";
import { type ProcessRunner, readTail } from "../../core/ProcessRunner.ts";
import type { Track } from "../Track.ts";
import {
  classifyUnavailableReason,
  type ResolvedStream,
  type StreamResolver,
  StreamUnavailableError,
} from "./StreamResolver.ts";
import { streamUrlExpiry } from "./YoutubeiStreamResolver.ts";

export interface YtDlpOptions {
  path: string;
  mode: "url" | "pipe";
  cookiesPath?: string | undefined;
}

/**
 * Fallback resolver: the yt-dlp binary, the most aggressively maintained extractor. Needs a JS
 * runtime (deno) on PATH for YouTube's player challenges. "url" mode prints the stream URL
 * (fast); "pipe" mode streams the download through stdout, for when URLs are blocked.
 */
export class YtDlpStreamResolver implements StreamResolver {
  readonly name = "yt-dlp";

  constructor(
    private readonly runner: ProcessRunner,
    private readonly options: YtDlpOptions,
    private readonly logger: Logger,
  ) {}

  supports(track: Track): boolean {
    return track.source === "youtube";
  }

  async resolveStream(track: Track, signal: AbortSignal): Promise<ResolvedStream> {
    const args = this.baseArgs(track);
    if (this.options.mode === "pipe") return this.pipe(track, args);

    const result = await this.runner.run(
      this.options.path,
      [...args, "--get-url", watchUrl(track)],
      {
        signal,
      },
    );
    signal.throwIfAborted();
    const url = result.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.startsWith("http"));
    if (result.exitCode !== 0 || !url) throw errorFromStderr(result.stderr, result.exitCode);
    const expiresAt = streamUrlExpiry(url);
    return expiresAt ? { kind: "url", url, expiresAt } : { kind: "url", url };
  }

  private pipe(track: Track, args: string[]): ResolvedStream {
    const proc = this.runner.spawn(this.options.path, [...args, "-o", "-", watchUrl(track)], {
      stderr: "pipe",
    });
    const stderr = proc.stderr ? readTail(proc.stderr) : Promise.resolve("");
    void proc.exited.then(async (code) => {
      if (code !== 0) {
        const message = await stderr;
        this.logger.warn({ code, sourceId: track.sourceId, stderr: message }, "yt-dlp pipe exited");
      }
    });
    return { kind: "pipe", stream: proc.stdout, dispose: () => proc.kill() };
  }

  private baseArgs(track: Track): string[] {
    return [
      "--no-playlist",
      "--no-warnings",
      "--no-progress",
      "-f",
      track.isLive ? "bestaudio/best" : "bestaudio[acodec=opus]/bestaudio/best",
      ...(this.options.cookiesPath ? ["--cookies", this.options.cookiesPath] : []),
    ];
  }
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
