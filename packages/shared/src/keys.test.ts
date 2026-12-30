import { describe, expect, test } from "bun:test";
import { keys } from "./keys.ts";

const GUILD_ID = "876543210987654321";

describe("keys", () => {
  test("namespaces per-guild keys by guild id", () => {
    expect(keys.player(GUILD_ID)).toBe(`hovorylka:guild:${GUILD_ID}:player`);
    expect(keys.playerEvents(GUILD_ID)).toBe(`hovorylka:guild:${GUILD_ID}:events`);
    expect(keys.guildMeta(GUILD_ID)).toBe(`hovorylka:guild:${GUILD_ID}:meta`);
    expect(keys.panel(GUILD_ID)).toBe(`hovorylka:guild:${GUILD_ID}:panel`);
  });

  test("namespaces replies by instance id", () => {
    expect(keys.replies("board-1")).toBe("hovorylka:replies:board-1");
  });

  test("namespaces caches under cache:", () => {
    expect(keys.searchCache("abc")).toBe("hovorylka:cache:search:abc");
    expect(keys.relatedCache("youtube", "abc")).toBe("hovorylka:cache:related:youtube:abc");
  });

  test("gives every key a distinct name", () => {
    const all = [
      keys.player(GUILD_ID),
      keys.playerEvents(GUILD_ID),
      keys.guildMeta(GUILD_ID),
      keys.panel(GUILD_ID),
      keys.botGuilds(),
      keys.botHeartbeat(),
      keys.activePlayers(),
      keys.warpReset(),
      keys.commands(),
      keys.replies(GUILD_ID),
      keys.searchCache(GUILD_ID),
      keys.relatedCache("youtube", GUILD_ID),
      keys.userGuilds(GUILD_ID),
      keys.auth(GUILD_ID),
    ];
    expect(new Set(all).size).toBe(all.length);
  });
});
