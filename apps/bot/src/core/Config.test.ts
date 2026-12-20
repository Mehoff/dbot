import { describe, expect, test } from "bun:test";
import { Config, ConfigError } from "./Config.ts";

const valid = {
  DISCORD_TOKEN: "token",
  DISCORD_CLIENT_ID: "123456789012345678",
};

describe("Config", () => {
  test("parses the minimal env with defaults", () => {
    const config = Config.fromEnv(valid);
    expect(config.discord).toEqual({
      token: "token",
      clientId: "123456789012345678",
      devGuildId: undefined,
    });
    expect(config.logLevel).toBe("info");
    expect(config.isProduction).toBe(false);
  });

  test("reads DEV_GUILD_ID, LOG_LEVEL and NODE_ENV", () => {
    const config = Config.fromEnv({
      ...valid,
      DEV_GUILD_ID: "876543210987654321",
      LOG_LEVEL: "debug",
      NODE_ENV: "production",
    });
    expect(config.discord.devGuildId).toBe("876543210987654321");
    expect(config.logLevel).toBe("debug");
    expect(config.isProduction).toBe(true);
  });

  test("reads player settings with timeouts in ms", () => {
    expect(Config.fromEnv(valid).player).toEqual({
      defaultVolume: 50,
      maxQueueSize: 500,
      idleTimeoutMs: 300_000,
      aloneTimeoutMs: 120_000,
    });
    const config = Config.fromEnv({ ...valid, DEFAULT_VOLUME: "80", IDLE_TIMEOUT_SECONDS: "10" });
    expect(config.player.defaultVolume).toBe(80);
    expect(config.player.idleTimeoutMs).toBe(10_000);
  });

  test("WARP resets are on only when WARP is the YouTube proxy", () => {
    const warp = { ...valid, WARP_CONTROL_URL: "http://warp:1081" };
    const url = (env: Record<string, string>) => Config.fromEnv(env).youtube.warpControlUrl;
    expect(url({ ...warp, YOUTUBE_PROXY_URL: "http://warp:1080" })).toBe("http://warp:1081");
    expect(url({ ...warp, YOUTUBE_PROXY_URL: "http://home:1080" })).toBeUndefined();
    expect(url({ ...warp, YOUTUBE_PROXY_URL: "" })).toBeUndefined();
  });

  test("treats an empty DEV_GUILD_ID as unset", () => {
    expect(Config.fromEnv({ ...valid, DEV_GUILD_ID: "" }).discord.devGuildId).toBeUndefined();
  });

  test("fails on a missing token with a readable message", () => {
    expect(() => Config.fromEnv({ DISCORD_CLIENT_ID: valid.DISCORD_CLIENT_ID })).toThrow(
      /DISCORD_TOKEN/,
    );
  });

  test.each([
    ["DISCORD_CLIENT_ID", "not-a-snowflake"],
    ["DEV_GUILD_ID", "123"],
    ["LOG_LEVEL", "loud"],
    ["NODE_ENV", "staging"],
    ["DEFAULT_VOLUME", "151"],
  ])("rejects invalid %s", (key, value) => {
    expect(() => Config.fromEnv({ ...valid, [key]: value })).toThrow(ConfigError);
  });
});
