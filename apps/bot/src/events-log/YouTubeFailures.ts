import { toStreamUnavailable } from "../music/streams/StreamResolver.ts";
import type { BotEvent } from "./BotEventRepository.ts";

/** Autocomplete searches on every keystroke: during an outage one row per minute is enough. */
const REPEAT_MS = 60_000;

/** Records YouTube requests that fail before there's a track to play: searches and opened links (F18). */
export class YouTubeFailures {
  /** `guild:request:reason` → when it was last recorded. */
  private readonly recordedAt = new Map<string, number>();

  constructor(
    private readonly record: (event: BotEvent) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** Runs `request` and passes its result or error on. */
  async watch<T>(guildId: string, name: string, request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      const { reason, message } = toStreamUnavailable(error);
      const key = `${guildId}:${name}:${reason}`;
      const last = this.recordedAt.get(key);
      if (last === undefined || this.now() - last >= REPEAT_MS) {
        this.recordedAt.set(key, this.now());
        this.record({
          guildId,
          type: "youtube_failed",
          level: "warn",
          code: reason,
          message: `${name}: ${message}`,
        });
      }
      throw error;
    }
  }
}
