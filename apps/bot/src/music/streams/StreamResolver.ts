import type { UnavailableReason } from "@hovorylka/shared";
import type { Track } from "../Track.ts";

/** How ffmpeg gets the audio. Never stored: resolve right before playing. */
export type ResolvedStream =
  | {
      kind: "url";
      url: string;
      headers?: Record<string, string>;
      /** HTTP proxy the URL must be read through. */
      proxyUrl?: string | undefined;
      /** Epoch ms, when the resolver knows it (googlevideo `expire` param). */
      expiresAt?: number;
    }
  | {
      kind: "pipe";
      stream: ReadableStream<Uint8Array>;
      /** Kills whatever produces the stream (e.g. yt-dlp). Safe to call twice. */
      dispose(): void;
    };

export interface ResolveHints {
  /** Reasons from resolvers that already failed for this track in this chain run, in order. */
  priorReasons: readonly UnavailableReason[];
}

export interface StreamResolver {
  readonly name: string;
  supports(track: Track): boolean;
  /** Throws `StreamUnavailableError` when the track can't be played. */
  resolveStream(track: Track, signal: AbortSignal, hints?: ResolveHints): Promise<ResolvedStream>;
}

export class StreamUnavailableError extends Error {
  override readonly name = "StreamUnavailableError";

  constructor(
    readonly reason: UnavailableReason,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

const REASON_PATTERNS: [UnavailableReason, RegExp][] = [
  ["bot_check", /not a bot/i],
  ["age_restricted", /confirm your age|age[- ]restricted|inappropriate for some users/i],
  ["private", /private video|video is private/i],
  ["region_blocked", /in your country|not available in your (region|location)/i],
  [
    "removed",
    /unavailable|has been removed|no longer available|account .* terminated|does not exist|not found/i,
  ],
];

/** Maps YouTube's / yt-dlp's human-readable error text to a reason. */
export function classifyUnavailableReason(message: string): UnavailableReason {
  return REASON_PATTERNS.find(([, pattern]) => pattern.test(message))?.[0] ?? "unknown";
}

export function toStreamUnavailable(error: unknown): StreamUnavailableError {
  if (error instanceof StreamUnavailableError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new StreamUnavailableError(classifyUnavailableReason(message), message, { cause: error });
}

/** Out of several failures, the one that says the most (any reason beats "unknown"). */
export function mostSpecific(errors: StreamUnavailableError[]): StreamUnavailableError {
  return (
    errors.find((error) => error.reason !== "unknown") ??
    errors[0] ??
    new StreamUnavailableError("unknown", "No stream resolver could handle this track")
  );
}
