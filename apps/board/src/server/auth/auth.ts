import "server-only";
import { schema } from "@hovorylka/db";
import { keys } from "@hovorylka/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { env } from "../../env.ts";
import { db } from "../db.ts";
import { redis } from "../redis.ts";
import { redisStorage } from "./redisStorage.ts";

const DAY_SECONDS = 24 * 60 * 60;
/** Rolling: every visit pushes the expiry out again (at most once a day). */
const SESSION_TTL_SECONDS = 90 * DAY_SECONDS;

function createAuth() {
  const config = env();
  return betterAuth({
    baseURL: config.BETTER_AUTH_URL,
    secret: config.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db(), { provider: "pg", schema }),
    secondaryStorage: redisStorage({
      get: async (key) => (await redis()).get(key),
      getDel: async (key) => (await redis()).getDel(key),
      set: async (key, value, ttl) => {
        const client = await redis();
        await (ttl
          ? client.set(key, value, { expiration: { type: "EX", value: ttl } })
          : client.set(key, value));
      },
      del: async (key) => {
        await (await redis()).del(key);
      },
      incrementWithTtl: async (key, ttl) => {
        const client = await redis();
        const count = await client.incr(key);
        if (count === 1) await client.expire(key, ttl);
        return count;
      },
    }),
    socialProviders: {
      discord: {
        clientId: config.DISCORD_CLIENT_ID,
        clientSecret: config.DISCORD_CLIENT_SECRET,
        // Better Auth always asks for identify + email.
        scope: ["guilds"],
        mapProfileToUser: (profile) => ({ discordId: profile.id }),
        // Re-applies the profile on every login: keeps name/avatar fresh and fills a missing discordId.
        overrideUserInfoOnSignIn: true,
      },
    },
    user: {
      additionalFields: {
        // Not `input: false`: Better Auth drops such fields from `mapProfileToUser` too.
        discordId: { type: "string", required: false },
      },
    },
    // The only client path that writes user fields; the board never uses it, and discordId must
    // only ever come from the Discord profile.
    disabledPaths: ["/update-user"],
    session: {
      // Sessions live in Postgres (they survive a Redis flush); Redis caches them.
      storeSessionInDatabase: true,
      expiresIn: SESSION_TTL_SECONDS,
      updateAge: DAY_SECONDS,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    databaseHooks: {
      session: {
        create: {
          // Each login starts from a fresh guild list (the user may have joined servers since).
          after: async (session) => {
            await (await redis()).del(keys.userGuilds(session.userId));
          },
        },
      },
    },
    // Must stay last: lets server actions set the session cookies.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const store = globalThis as typeof globalThis & { __hovorylkaAuth?: Auth };

export function auth(): Auth {
  store.__hovorylkaAuth ??= createAuth();
  return store.__hovorylkaAuth;
}
