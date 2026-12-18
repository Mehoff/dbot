/** Docker healthcheck: exits 0 while the running bot keeps its Redis heartbeat alive. */
import { keys } from "@hovorylka/shared";
import pino from "pino";
import { RedisConnection } from "../src/core/RedisConnection.ts";

const redis = new RedisConnection(
  process.env.REDIS_URL ?? "redis://localhost:6379",
  pino({ level: "silent" }),
);
await redis.start();
const heartbeat = await redis.get(keys.botHeartbeat());
await redis.stop();
process.exit(heartbeat ? 0 : 1);
