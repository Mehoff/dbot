import { describe, expect, test } from "bun:test";
import { waitForGuild } from "./waitForGuild.ts";

const GUILD = "100000000000000001";

function setup(appearsAtCheck: number) {
  let checks = 0;
  let sleptMs = 0;
  const directory = { getBotGuildIds: async () => (++checks >= appearsAtCheck ? [GUILD] : []) };
  const sleep = async (ms: number) => {
    sleptMs += ms;
  };
  return { run: () => waitForGuild(directory, GUILD, sleep), slept: () => sleptMs };
}

describe("waitForGuild", () => {
  test("returns as soon as the bot has the guild", async () => {
    const { run, slept } = setup(3);
    await run();
    expect(slept()).toBe(500);
  });

  test("gives up after 3 seconds", async () => {
    const { run, slept } = setup(Number.POSITIVE_INFINITY);
    await run();
    expect(slept()).toBe(3_000);
  });
});
