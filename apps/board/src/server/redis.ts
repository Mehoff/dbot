import "server-only";
import { createClient } from "redis";
import { env } from "../env.ts";
import type { BridgeRedis, BridgeSubscriber } from "./bridge/BridgeClient.ts";
import type { JsonCache } from "./discord/DiscordUserGuildsService.ts";

const newClient = () => createClient({ url: env().REDIS_URL });
type Client = ReturnType<typeof newClient>;

/** Survives dev HMR: one main + one subscriber connection per Node process. */
const store = globalThis as typeof globalThis & {
  __hovorylkaRedis?: { main: Promise<Client>; subscriber: Promise<Client> };
};

async function connect(role: string): Promise<Client> {
  const client = newClient();
  client.on("error", (error: unknown) => console.error(`[redis:${role}]`, error));
  await client.connect();
  return client;
}

function clients() {
  store.__hovorylkaRedis ??= { main: connect("main"), subscriber: connect("subscriber") };
  return store.__hovorylkaRedis;
}

/** Plain commands (everything except SUBSCRIBE). */
export async function redis(): Promise<Client> {
  return clients().main;
}

export const bridgeRedis: BridgeRedis = {
  get: async (key) => (await redis()).get(key),
  sMembers: async (key) => (await redis()).sMembers(key),
  mGet: async (keyList) => (await redis()).mGet(keyList),
  exists: async (key) => (await (await redis()).exists(key)) > 0,
  xAdd: async (stream, fields, maxLen) =>
    (await redis()).xAdd(stream, "*", fields, {
      TRIM: { strategy: "MAXLEN", strategyModifier: "~", threshold: maxLen },
    }),
};

/** A subscribed connection can't run other commands, so it is its own client. */
export const bridgeSubscriber: BridgeSubscriber = {
  subscribe: async (channel, listener) => (await clients().subscriber).subscribe(channel, listener),
  unsubscribe: async (channel) => {
    await (await clients().subscriber).unsubscribe(channel);
  },
};

export const jsonCache: JsonCache = {
  get: async (key) => (await redis()).get(key),
  set: async (key, value, ttlSeconds) => {
    await (await redis()).set(key, value, { expiration: { type: "EX", value: ttlSeconds } });
  },
  del: async (key) => {
    await (await redis()).del(key);
  },
};
