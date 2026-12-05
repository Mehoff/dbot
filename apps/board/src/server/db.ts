import "server-only";
import { schema } from "@hovorylka/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { env } from "../env.ts";

const store = globalThis as typeof globalThis & { __hovorylkaDb?: ReturnType<typeof create> };

function create() {
  return drizzle(env().DATABASE_URL, { schema });
}

/** One pool per Node process (survives dev HMR). */
export function db() {
  store.__hovorylkaDb ??= create();
  return store.__hovorylkaDb;
}
