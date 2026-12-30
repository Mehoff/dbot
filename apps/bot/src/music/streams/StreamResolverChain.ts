import type { UnavailableReason } from "@hovorylka/shared";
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
  /** Set when earlier resolvers failed for this track before this one worked. */
  fallback?: { reason: UnavailableReason; detail: string };
}

/** `blocked`: every resolver got a bot check. `unknown`: it failed for any other reason. */
export type ProbeResult = "ok" | "blocked" | "unknown";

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
    /** What each resolver did, for the logs page. */
    const notes: string[] = [];
    const log = this.logger.child({ source: track.source, sourceId: track.sourceId });

    for (const resolver of this.resolvers) {
      signal.throwIfAborted();
      if (!resolver.supports(track)) continue;
      const memoKey = `${resolver.name}\0${track.source}:${track.sourceId}`;
      if (this.recentlyFailed(memoKey)) {
        log.debug({ resolver: resolver.name }, "Skipping resolver that recently failed");
        notes.push(`${resolver.name}: skipped, it failed for this track minutes ago`);
        continue;
      }

      const started = this.now();
      try {
        const hints = { priorReasons: errors.map((error) => error.reason) };
        const stream = await this.attempt(resolver, track, signal, hints);
        log.info({ resolver: resolver.name, ms: this.now() - started }, "Stream resolved");
        const [first] = errors;
        if (!first) return { stream, resolver: resolver.name };
        notes.push(`${resolver.name}: worked${this.since(started)}`);
        const fallback = { reason: first.reason, detail: notes.join("; ") };
        return { stream, resolver: resolver.name, fallback };
      } catch (error) {
        if (signal.aborted) throw signal.reason;
        const unavailable = toStreamUnavailable(error);
        errors.push(unavailable);
        notes.push(`${resolver.name}: ${unavailable.message}${this.since(started)}`);
        // A bot check is about our address, not about this resolver and video.
        if (unavailable.reason !== "bot_check") this.rememberFailure(memoKey);
        log.warn(
          { resolver: resolver.name, reason: unavailable.reason, err: unavailable.message },
          "Stream resolver failed",
        );
      }
    }
    const cause = mostSpecific(errors);
    // The reason comes from one resolver, the text from all of them.
    throw new StreamUnavailableError(cause.reason, notes.join("; ") || cause.message, { cause });
  }

  private since(started: number): string {
    return ` (${((this.now() - started) / 1_000).toFixed(1)}s)`;
  }

  /** Whether YouTube serves this address, tested with `track`. Neither uses nor changes the failure memo. */
  async probe(track: Track): Promise<ProbeResult> {
    const { signal } = new AbortController();
    const reasons: UnavailableReason[] = [];
    for (const resolver of this.resolvers) {
      try {
        const stream = await this.attempt(resolver, track, signal, { priorReasons: reasons });
        if (stream.kind === "pipe") stream.dispose();
        return "ok";
      } catch (error) {
        reasons.push(toStreamUnavailable(error).reason);
      }
    }
    return reasons.length > 0 && reasons.every((reason) => reason === "bot_check")
      ? "blocked"
      : "unknown";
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

  /** Every resolver gets another chance at every video. */
  forgetFailures(): void {
    this.failures.clear();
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
