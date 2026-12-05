import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot, PlayerStatus, QueueItemDto } from "@hovorylka/shared";
import pino from "pino";
import { idleSnapshot } from "../../player/GuildPlayer.ts";
import type { Timers } from "../../player/IdleWatcher.ts";
import {
  applyAnswer,
  type PlayPrompt,
  PlayPrompts,
  questionsFor,
  waitingCount,
} from "./PlayPrompts.ts";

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

describe("F15 kept-queue question", () => {
  const kept = (status: PlayerStatus, size = 2): PlayerSnapshot => ({
    ...idleSnapshot("876543210987654321", 50, 0),
    status,
    queue: Array.from({ length: size }, (_, i) => queueItem(i)),
  });

  test("asked when nothing plays and songs are left, before the playlist question", () => {
    expect(questionsFor(kept("idle"), "track_in_playlist", {})).toEqual(["kept_queue", "playlist"]);
    expect(questionsFor(kept("connected"), null, {})).toEqual(["kept_queue"]);
  });

  test("never asked while something plays, or with nothing left", () => {
    expect(questionsFor(kept("playing"), null, {})).toEqual([]);
    expect(questionsFor(kept("paused"), null, {})).toEqual([]);
    expect(questionsFor(kept("idle", 0), "track", {})).toEqual([]);
  });

  test("explicit options skip their questions", () => {
    expect(questionsFor(kept("idle"), "playlist", { queueMode: "replace" })).toEqual(["playlist"]);
    expect(questionsFor(kept("idle"), "playlist", { playlist: "all" })).toEqual(["kept_queue"]);
  });

  test("the answer sets the queue mode, then the playlist question comes", () => {
    const { prompt } = setup();
    const both: PlayPrompt = { ...prompt(), pending: ["kept_queue", "playlist"] };
    const afterQueue = applyAnswer(both, "add");
    expect(afterQueue).toMatchObject({ options: { queueMode: "add" }, pending: ["playlist"] });
    expect(applyAnswer(both, "all")).toBeNull();
    expect(afterQueue && applyAnswer(afterQueue, "single")).toMatchObject({
      options: { queueMode: "add", playlist: "single" },
      pending: [],
    });
  });

  test("a reopened prompt can be taken again and expires again", async () => {
    const { prompts, timers, prompt, expired } = setup();
    const id = prompts.open(prompt("q"));
    const taken = prompts.take(id, USER_ID);
    if (!taken) throw new Error("not taken");
    prompts.reopen(id, taken);
    expect(prompts.take(id, USER_ID)?.query).toBe("q");
    prompts.reopen(id, taken);
    timers.fireAll();
    await Promise.resolve();
    expect(expired).toEqual(["q"]);
  });

  test("waiting counts the queue only while nothing plays", () => {
    expect(waitingCount(kept("idle", 6))).toBe(6);
    expect(waitingCount(kept("playing", 6))).toBeUndefined();
  });
});

function queueItem(i: number): QueueItemDto {
  return {
    id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${i}`,
    track: {
      source: "youtube",
      sourceId: `t${i}`,
      title: `Title ${i}`,
      artists: ["Artist"],
      durationMs: 180_000,
      url: `https://music.youtube.com/watch?v=t${i}`,
      isLive: false,
    },
    requestedBy: { userId: USER_ID, displayName: "Illia" },
    addedAt: 0,
  };
}
