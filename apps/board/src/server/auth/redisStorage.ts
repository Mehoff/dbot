import { keys } from "@hovorylka/shared";
import type { SecondaryStorage } from "better-auth";

/** The node-redis calls Better Auth's secondary storage needs. */
export interface StorageRedis {
  get(key: string): Promise<string | null>;
  getDel(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  /** INCR, and EXPIRE only when the key was just created. */
  incrementWithTtl(key: string, ttlSeconds: number): Promise<number>;
}

/** Better Auth's `secondaryStorage` on our Redis, under `keys.auth(...)`. */
export function redisStorage(redis: StorageRedis): SecondaryStorage {
  return {
    get: (key) => redis.get(keys.auth(key)),
    getAndDelete: (key) => redis.getDel(keys.auth(key)),
    set: (key, value, ttl) => redis.set(keys.auth(key), value, ttl && ttl > 0 ? ttl : undefined),
    delete: (key) => redis.del(keys.auth(key)),
    increment: (key, ttl) => redis.incrementWithTtl(keys.auth(key), ttl),
  };
}
