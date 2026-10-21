import type { Startable } from "../../core/Lifecycle.ts";
import type { Logger } from "../../core/Logger.ts";
import type { ProcessRunner } from "../../core/ProcessRunner.ts";

export interface BinaryCheckOptions {
  ffmpegPath: string;
  ytDlpPath: string;
  ytDlpEnabled: boolean;
}

/** Fails startup without ffmpeg; yt-dlp is the fallback resolver, so only warns. */
export class BinaryCheck implements Startable {
  constructor(
    private readonly runner: ProcessRunner,
    private readonly options: BinaryCheckOptions,
    private readonly logger: Logger,
  ) {}

  async start(): Promise<void> {
    const ffmpeg = await this.version(this.options.ffmpegPath, ["-version"]);
    if (!ffmpeg) {
      throw new Error(
        `ffmpeg not found at "${this.options.ffmpegPath}". Install it or set FFMPEG_PATH.`,
      );
    }
    const ytDlp = this.options.ytDlpEnabled
      ? await this.version(this.options.ytDlpPath, ["--version"])
      : "disabled";
    if (!ytDlp) {
      this.logger.warn(
        { path: this.options.ytDlpPath },
        "yt-dlp not found: the fallback stream resolver will fail. Install it or set YTDLP_PATH.",
      );
    }
    this.logger.info({ ffmpeg, ytDlp }, "Audio binaries");
  }

  private async version(path: string, args: string[]): Promise<string | null> {
    try {
      const result = await this.runner.run(path, args, { timeoutMs: 10_000 });
      return result.exitCode === 0 ? (result.stdout.split(/\r?\n/)[0]?.trim() ?? "") : null;
    } catch {
      return null; // spawn fails synchronously-ish when the binary doesn't exist
    }
  }
}
