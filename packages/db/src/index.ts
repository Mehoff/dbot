/**
 * @hovorylka/db: Postgres schema shared by the bot and the board.
 *
 * Exports schema only. Each app creates its own connection with the driver that fits
 * its runtime (bot: drizzle-orm/bun-sql, board: a Node driver).
 */
export * as schema from "./schema/index.ts";
