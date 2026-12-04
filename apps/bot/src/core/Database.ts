import { schema } from "@hovorylka/db";
import { drizzle } from "drizzle-orm/bun-sql";

/** Drizzle on Bun's SQL client. The one place the bot touches Bun.SQL (like the other adapters). */
export function createDatabase(url: string) {
  return drizzle(url, { schema });
}

export type Database = ReturnType<typeof createDatabase>;
