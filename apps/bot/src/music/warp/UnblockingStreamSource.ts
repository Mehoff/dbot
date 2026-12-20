import type { StreamSource } from "../audio/AudioPipeline.ts";
import { StreamUnavailableError } from "../streams/StreamResolver.ts";
import type { ChainResult } from "../streams/StreamResolverChain.ts";
import type { Track } from "../Track.ts";
import type { WarpResetter } from "./WarpResetter.ts";

/** How long a track waits for a new address. The reset itself carries on for the next one. */
const MAX_WAIT_MS = 60_000;

export interface UnblockingOptions {
  now?: () => number;
  maxWaitMs?: number;
}

/**
 * F17: on a bot check, waits for a WARP reset and resolves the track once more. Also keeps tracks of
 * other guilds alive through that reset: they wait for it, or try again when it cut their request.
 */
export class UnblockingStreamSource implements StreamSource {
  private readonly now: () => number;

  constructor(
    private readonly streams: StreamSource,
    private readonly warp: Pick<WarpResetter, "recover" | "settled" | "reconnectedSince">,
    private readonly options: UnblockingOptions = {},
  ) {
    this.now = options.now ?? Date.now;
  }

  async resolveStream(track: Track, signal: AbortSignal): Promise<ChainResult> {
    await this.wait(this.settled(), signal);
    const requestedAt = this.now();
    try {
      return await this.streams.resolveStream(track, signal);
    } catch (error) {
      if (signal.aborted || !(error instanceof StreamUnavailableError)) throw error;
      const retry =
        error.reason === "bot_check"
          ? await this.wait(this.warp.recover(requestedAt), signal)
          : this.warp.reconnectedSince(requestedAt) && (await this.wait(this.settled(), signal));
      if (!retry) throw error;
      return this.streams.resolveStream(track, signal);
    }
  }

  private async settled(): Promise<true> {
    await this.warp.settled();
    return true;
  }

  /** False on a timeout. Throws when the track was skipped meanwhile. */
  private async wait(operation: Promise<boolean>, signal: AbortSignal): Promise<boolean> {
    const { promise: cancelled, resolve } = Promise.withResolvers<boolean>();
    const cancel = () => resolve(false);
    const timer = setTimeout(cancel, this.options.maxWaitMs ?? MAX_WAIT_MS);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      signal.throwIfAborted();
      const result = await Promise.race([operation, cancelled]);
      signal.throwIfAborted();
      return result;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
    }
  }
}
