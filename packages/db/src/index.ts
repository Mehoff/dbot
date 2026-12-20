/**
 * @hovorylka/db: Postgres schema shared by the bot and the board.
 *
 * Exports schema only. Each app creates its own connection with the driver that fits
 * its runtime (bot: drizzle-orm/bun-sql, board: a Node driver).
 */

export {
  BOT_EVENT_LEVELS,
  BOT_EVENT_TYPES,
  type BotEventLevel,
  type BotEventType,
  WARP_RESET_OUTCOMES,
  type WarpResetOutcome,
} from "./schema/events.ts";
export {
  HISTORY_END_REASONS,
  HISTORY_VIA,
  type HistoryEndReason,
  type HistoryVia,
} from "./schema/history.ts";
export * as schema from "./schema/index.ts";
