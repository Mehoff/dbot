import { expect, test } from "bun:test";
import type { BotEvent } from "./BotEventRepository.ts";
import { YouTubeFailures } from "./YouTubeFailures.ts";

test("records a failure once a minute per guild and request, and passes it on", async () => {
  const events: BotEvent[] = [];
  let now = 0;
  const failures = new YouTubeFailures(
    (event) => events.push(event),
    () => now,
  );
  const fail = (guildId: string) =>
    failures.watch(guildId, "Search", async () => {
      throw new Error("Sign in to confirm you're not a bot");
    });

  await expect(fail("a")).rejects.toThrow("not a bot");
  await expect(fail("a")).rejects.toThrow();
  await expect(fail("b")).rejects.toThrow();
  now = 60_000;
  await expect(fail("a")).rejects.toThrow();
  expect(events.map((event) => event.guildId)).toEqual(["a", "b", "a"]);
  expect(events[0]).toMatchObject({
    type: "youtube_failed",
    code: "bot_check",
    message: "Search: Sign in to confirm you're not a bot",
  });
  expect(await failures.watch("a", "Search", async () => 1)).toBe(1);
});
