import type { Startable, Stoppable } from "../../core/Lifecycle.ts";
import type { Logger } from "../../core/Logger.ts";
import type { WarpResetter } from "./WarpResetter.ts";

export interface WarpScheduleDeps {
  warp: Pick<WarpResetter, "scheduled" | "state">;
  /** Whether any guild is playing or about to. */
  isBusy: () => boolean;
  logger: Logger;
  now?: () => number;
}

const TICK_MS = 60_000;
const TIME_ZONE = "Europe/Kyiv";
/** Local hours: from 05:00, and no longer once it's 08:00. */
const FROM_HOUR = 5;
const UNTIL_HOUR = 8;
const MIN_AGE_MS = 12 * 60 * 60_000;
const MAX_RESETS_PER_NIGHT = 3;

const localTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  dateStyle: "short",
  timeStyle: "short",
  hourCycle: "h23",
});

/** Date and hour in Kyiv. */
function local(now: number): { day: string; hour: number } {
  const parts = new Map(localTime.formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    day: `${parts.get("year")}-${parts.get("month")}-${parts.get("day")}`,
    hour: Number(parts.get("hour")),
  };
}

/**
 * F17: a new WARP address every night, before the old one gets blocked. In the bot rather than in
 * cron, because only the bot knows whether music is playing.
 */
export class WarpSchedule implements Startable, Stoppable {
  private timer: ReturnType<typeof setInterval> | undefined;
  /** The day that needs no more resets. */
  private doneDay: string | null = null;
  /** Failed resets in a row tonight. */
  private failures = 0;
  private readonly now: () => number;

  constructor(private readonly deps: WarpScheduleDeps) {
    this.now = deps.now ?? Date.now;
  }

  async start(): Promise<void> {
    this.timer = setInterval(() => {
      this.tick().catch((error: unknown) => {
        this.deps.logger.error({ err: error }, "Scheduled WARP reset failed");
      });
    }, TICK_MS);
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    const now = this.now();
    const { day, hour } = local(now);
    if (hour < FROM_HOUR || hour >= UNTIL_HOUR) {
      this.failures = 0;
      return;
    }
    if (this.doneDay === day || this.deps.isBusy()) return;

    const state = await this.deps.warp.state();
    if (state) {
      // After a failed reset tonight only the pause counts, otherwise the address has to be old enough.
      if (this.failures === 0 && now - state.lastAt < MIN_AGE_MS) {
        this.doneDay = day;
        return;
      }
      if (now < state.nextAllowedAt) return;
    }
    if (await this.deps.warp.scheduled()) this.doneDay = day;
    else if (++this.failures >= MAX_RESETS_PER_NIGHT) this.doneDay = day;
  }
}
