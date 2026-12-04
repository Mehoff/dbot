import { describe, expect, test } from "bun:test";
import pino from "pino";
import type { Timers } from "../../player/IdleWatcher.ts";
import { applyAnswer, type PlayPrompt, PlayPrompts } from "./PlayPrompts.ts";

const USER_ID = "123456789012345678";

/** Fires scheduled callbacks only when told to. */
class ManualTimers implements Timers {
  readonly scheduled = new Set<() => void>();
  schedule(callback: () => void): () => void {
    this.scheduled.add(callback);
    return () => this.scheduled.delete(callback);
  }
  fireAll(): void {
    for (const callback of [...this.scheduled]) {
      this.scheduled.delete(callback);
      callback();
    }
  }
}

function setup() {
  const timers = new ManualTimers();
  let n = 0;
  const prompts = new PlayPrompts(pino({ level: "silent" }), { timers, newId: () => `p${++n}` });
  const expired: string[] = [];
  const prompt = (query = "https://youtu.be/x?list=y"): PlayPrompt => ({
    guildId: "876543210987654321",
    userId: USER_ID,
    query,
    textChannelId: "222222222222222222",
    options: { position: "end" },
    pending: ["playlist"],
    onExpire: async () => {
      expired.push(query);
    },
  });
  return { prompts, timers, prompt, expired };
}

describe("PlayPrompts", () => {
  test("a prompt can be taken once, by its user only", () => {
    const { prompts, prompt } = setup();
    const id = prompts.open(prompt());
    expect(prompts.take(id, "999999999999999999")).toBeNull();
    expect(prompts.take(id, USER_ID)?.query).toBe("https://youtu.be/x?list=y");
    expect(prompts.take(id, USER_ID)).toBeNull();
  });

  test("an unanswered prompt expires and says so", async () => {
    const { prompts, timers, prompt, expired } = setup();
    const id = prompts.open(prompt("a"));
    timers.fireAll();
    await Promise.resolve();
    expect(expired).toEqual(["a"]);
    expect(prompts.take(id, USER_ID)).toBeNull();
  });

  test("an answered prompt never expires", () => {
    const { prompts, timers, prompt, expired } = setup();
    prompts.take(prompts.open(prompt()), USER_ID);
    timers.fireAll();
    expect(expired).toEqual([]);
  });
});

describe("applyAnswer", () => {
  test("a playlist answer sets the option and moves past the question", () => {
    const { prompt } = setup();
    expect(applyAnswer(prompt(), "single")).toMatchObject({
      options: { position: "end", playlist: "single" },
      pending: [],
    });
    expect(applyAnswer(prompt(), "all")?.options.playlist).toBe("all");
  });

  test("an answer to another question is rejected", () => {
    const { prompt } = setup();
    expect(applyAnswer(prompt(), "replace")).toBeNull();
    expect(applyAnswer({ ...prompt(), pending: [] }, "all")).toBeNull();
  });
});
