import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/server/db";
import { redis } from "@/server/redis";

/** Docker healthcheck (F12): the board is only useful with both Redis and Postgres. */
export async function GET() {
  await connection();
  try {
    await Promise.all([redis().then((client) => client.ping()), db().execute(sql`select 1`)]);
    return new Response("ok");
  } catch (error) {
    console.error("[health]", error);
    return new Response("unavailable", { status: 503 });
  }
}
