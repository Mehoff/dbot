import type { Logger } from "../../core/Logger.ts";
import type { Track } from "../Track.ts";
import {
  mostSpecific,
  type ResolvedStream,
  type ResolveHints,
  type StreamResolver,
  StreamUnavailableError,
  toStreamUnavailable,
} from "./StreamResolver.ts";

export interface ChainOptions {
  /** Per resolver attempt. */
  timeoutMs?: number;
  /** How long a resolver that failed for a video is skipped for that video. */
  failureTtlMs?: number;
  now?: () => number;
}

export interface ChainResult {
  stream: ResolvedStream;
  resolver: string;
}

/** yt-dlp needs 4–5s on a fast laptop and much longer on a small VPS. Too low hides its real error. */
const ATTEMPT_TIMEOUT_MS = 25_000;
const MAX_MEMO_ENTRIES = 1_000;

/**
 * Tries resolvers in order (youtubei.js first, yt-dlp as the safety net). Each attempt has a
 * timeout, and a resolver that failed for a video is skipped for that video for a while.
 */
export class StreamResolverChain {
  private readonly timeoutMs: number;
  private readonly failureTtlMs: number;
  private readonly now: () => number;
  /** `${resolver}\0${source}:${id}` → when the memo expires. */
  private readonly failures = new Map<string, number>();

  constructor(
    private readonly resolvers: StreamResolver[],
    private readonly logger: Logger,
    options: ChainOptions = {},
  ) {
    this.timeoutMs = options.timeoutMs ?? ATTEMPT_TIMEOUT_MS;
    this.failureTtlMs = options.failureTtlMs ?? 5 * 60_000;
    this.now = options.now ?? Date.now;
  }

  get resolverNames(): string[] {
    return this.resolvers.map((resolver) => resolver.name);
  }

  async resolveStream(track: Track, signal: AbortSignal): Promise<ChainResult> {
    const errors: StreamUnavailableError[] = [];
    const log = this.logger.child({ source: track.source, sourceId: track.sourceId });

    for (const resolver of this.resolvers) {
      signal.throwIfAborted();
      if (!resolver.supports(track)) continue;
      const memoKey = `${resolver.name}\0${track.source}:${track.sourceId}`;
      if (this.recentlyFailed(memoKey)) {
        log.debug({ resolver: resolver.name }, "Skipping resolver that recently failed");
        continue;
      }

      const started = this.now();
      try {
        const hints = { priorReasons: errors.map((error) => error.reason) };
        const stream = await this.attempt(resolver, track, signal, hints);
        log.info({ resolver: resolver.name, ms: this.now() - started }, "Stream resolved");
        return { stream, resolver: resolver.name };
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        const unavailable = toStreamUnavailable(error);
        errors.push(unavailable);
        this.rememberFailure(memoKey);
        log.warn(
          { resolver: resolver.name, reason: unavailable.reason, err: unavailable.message },
          "Stream resolver failed",
        );
      }
    }
    throw mostSpecific(errors);
  }

  private attempt(
    resolver: StreamResolver,
    track: Track,
    signal: AbortSignal,
    hints: ResolveHints,
  ) {
    const controller = new AbortController();
    const onAbort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timedOut = false;

    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
        reject(new StreamUnavailableError("unknown", `${resolver.name} timed out`));
      }, this.timeoutMs);
    });
    const result = resolver.resolveStream(track, controller.signal, hints).then((stream) => {
      // Lost the race: don't leak the process behind a late pipe stream.
      if ((timedOut || signal.aborted) && stream.kind === "pipe") stream.dispose();
      return stream;
    });

    return Promise.race([result, timeout]).finally(() => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    });
  }

  private recentlyFailed(key: string): boolean {
    const until = this.failures.get(key);
    if (until === undefined) return false;
    if (until > this.now()) return true;
    this.failures.delete(key);
    return false;
  }

  private rememberFailure(key: string): void {
    if (this.failures.size >= MAX_MEMO_ENTRIES) {
      const now = this.now();
      for (const [entry, until] of this.failures) if (until <= now) this.failures.delete(entry);
      if (this.failures.size >= MAX_MEMO_ENTRIES) this.failures.clear();
    }
    this.failures.set(key, this.now() + this.failureTtlMs);
  }
}
