import { describe, expect, test } from "bun:test";
import pino from "pino";
import { actor, CHANNEL_ID, createPlayer, GUILD_ID, settle, track } from "./__fixtures__/fakes.ts";
import { IdleWatcher, type Timers } from "./IdleWatcher.ts";

class FakeTimers implements Timers {
  private now = 0;
  private tasks: { at: number; callback: () => void; cancelled: boolean }[] = [];

  schedule(callback: () => void, ms: number): () => void {
    const task = { at: this.now + ms, callback, cancelled: false };
    this.tasks.push(task);
    return () => {
      task.cancelled = true;
    };
  }

  async advance(ms: number): Promise<void> {
    this.now += ms;
    const due = this.tasks.filter((task) => !task.cancelled && task.at <= this.now);
    this.tasks = this.tasks.filter((task) => !due.includes(task));
    for (const task of due) task.callback();
    await settle();
  }
}

const IDLE_MS = 300_000;
const ALONE_MS = 120_000;

async function setup(options: { listeners?: number; playing?: boolean } = {}) {
  const ctx = createPlayer();
  const timers = new FakeTimers();
  const room = { listeners: options.listeners ?? 1 };
  const watcher = new IdleWatcher(
    () => room.listeners,
    { idleTimeoutMs: IDLE_MS, aloneTimeoutMs: ALONE_MS, timers },
    pino({ level: "silent" }),
  );
  watcher.watch(ctx.player);
  await ctx.player.join(CHANNEL_ID);
  if (options.playing) {
    await ctx.player.enqueue([track("a"), track("b")], actor);
    ctx.audio.start();
  }
  await settle();
  /** Someone joins/leaves the bot's channel. */
  const setListeners = async (count: number) => {
    room.listeners = count;
    watcher.onVoiceStateUpdate(GUILD_ID);
    await settle();
  };
  return { ...ctx, timers, setListeners };
}

describe("IdleWatcher", () => {
  test("leaves after the idle timeout with nothing playing", async () => {
    const { player, timers } = await setup();
    await timers.advance(IDLE_MS - 1);
    expect(player.status).toBe("connected");
    await timers.advance(1);
    expect(player.status).toBe("idle");
  });

  test("playback cancels the idle timer", async () => {
    const { player, audio, timers } = await setup();
    await timers.advance(IDLE_MS / 2);
    await player.enqueue([track("a")], actor);
    audio.start();
    await settle();
    await timers.advance(IDLE_MS);
    expect(player.status).toBe("playing");
  });

  test("the idle timer restarts once the queue drains", async () => {
    const { player, audio, timers } = await setup({ playing: true });
    await timers.advance(IDLE_MS);
    await player.stop();
    await settle();
    await timers.advance(IDLE_MS - 1);
    expect(player.status).toBe("connected");
    await timers.advance(1);
    expect(player.status).toBe("idle");
    expect(audio.playing).toBeNull();
  });

  test("being alone pauses, and someone coming back resumes", async () => {
    const { player, audio, timers, setListeners } = await setup({ playing: true });
    await setListeners(0);
    expect(player.toSnapshot()).toMatchObject({ status: "paused", pausedReason: "alone" });
    expect(audio.paused).toBe(true);

    await timers.advance(ALONE_MS - 1);
    await setListeners(2);
    expect(player.toSnapshot()).toMatchObject({ status: "playing", pausedReason: null });
    await timers.advance(ALONE_MS);
    expect(player.status).toBe("playing");
  });

  test("being alone past the timeout leaves and keeps the queue", async () => {
    const { player, timers, setListeners } = await setup({ playing: true });
    await setListeners(0);
    await timers.advance(ALONE_MS);
    const snapshot = player.toSnapshot();
    expect(snapshot.status).toBe("idle");
    expect(snapshot.queue.map((item) => item.track.sourceId)).toEqual(["a", "b"]);
  });

  test("a user pause isn't resumed when someone joins", async () => {
    const { player, setListeners } = await setup({ playing: true });
    await player.pause();
    await setListeners(0);
    await setListeners(1);
    expect(player.toSnapshot()).toMatchObject({ status: "paused", pausedReason: "user" });
  });
});
