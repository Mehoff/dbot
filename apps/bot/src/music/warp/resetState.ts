import { z } from "zod";

export const WARP_TRIGGERS = ["on_demand", "scheduled"] as const;
export type WarpTrigger = (typeof WARP_TRIGGERS)[number];

/** Stored under `keys.warpReset()`, so the pause survives a bot restart. Times are epoch ms. */
export const WarpResetStateSchema = z.object({
  lastAt: z.number(),
  nextAllowedAt: z.number(),
  /** Index into `PAUSES_MS` of the pause that ends at `nextAllowedAt`. */
  step: z.number().int().nonnegative(),
  trigger: z.enum(WARP_TRIGGERS),
});
export type WarpResetState = z.infer<typeof WarpResetStateSchema>;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** After the first reset, the second, ...: the last one repeats. */
const PAUSES_MS = [5 * MINUTE_MS, 15 * MINUTE_MS, HOUR_MS, 4 * HOUR_MS] as const;
/** This long without a reset starts over with the shortest pause. */
const CALM_MS = 6 * HOUR_MS;

/** The state to store when a reset starts at `now`. */
export function afterReset(
  previous: WarpResetState | null,
  now: number,
  trigger: WarpTrigger,
): WarpResetState {
  const calm = !previous || now - previous.lastAt >= CALM_MS;
  const step = calm ? 0 : Math.min(previous.step + 1, PAUSES_MS.length - 1);
  return { lastAt: now, nextAllowedAt: now + (PAUSES_MS[step] ?? CALM_MS), step, trigger };
}
