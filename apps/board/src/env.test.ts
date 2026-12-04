import { describe, expect, test } from "bun:test";
import { parseEnv } from "./env.ts";

const valid = {
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  DISCORD_CLIENT_ID: "123456789012345678",
  DISCORD_CLIENT_SECRET: "secret",
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  REDIS_URL: "redis://localhost:6379",
};

describe("parseEnv", () => {
  test("accepts a complete env and treats empty optionals as unset", () => {
    expect(
      parseEnv({ ...valid, NEXT_PUBLIC_BOT_INVITE_URL: "" }).NEXT_PUBLIC_BOT_INVITE_URL,
    ).toBeUndefined();
  });

  test("names every bad variable without echoing values", () => {
    const run = () => parseEnv({ ...valid, BETTER_AUTH_SECRET: "short-secret", REDIS_URL: "" });
    expect(run).toThrow(/BETTER_AUTH_SECRET[\s\S]*REDIS_URL/);
    expect(run).not.toThrow(/short-secret/);
  });
});
