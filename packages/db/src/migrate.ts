/**
 * Applies pending migrations, then exits: the one-shot `migrate` service in production (F12).
 * Same journal table as `drizzle-kit migrate`, but without the dev-only drizzle-kit in the image.
 */
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const db = drizzle(url);
await migrate(db, { migrationsFolder: join(import.meta.dir, "../migrations") });
await db.$client.close();
console.log("Migrations are up to date");
