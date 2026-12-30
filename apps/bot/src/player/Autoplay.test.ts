import { describe, expect, test } from "bun:test";
import pino from "pino";
import type { BotEvent } from "../events-log/BotEventRepository.ts";
import type { Track } from "../music/Track.ts";
import { actor, CHANNEL_ID, createPlayer, settle, track } from "./__fixtures__/fakes.ts";
import { Autoplay } from "./Autoplay.ts";

/** A player with autoplay on and "seed" playing as the only song. */
async function setup(radio: Record<string, Track[]>, related?: () => Promise<Track[]>) {
  const ctx = createPlayer();
  const asked: string[] = [];
  const events: BotEvent[] = [];
  const autoplay = new Autoplay(
    async (seed) => {
      asked.push(seed.sourceId);
      return related ? related() : (radio[seed.sourceId] ?? []);
    },
    (event) => events.push(event),
    pino({ level: "silent" }),
  );
  autoplay.watch(ctx.player);
  await ctx.player.setAutoplay(true);
  await ctx.player.join(CHANNEL_ID);
  await ctx.player.enqueue([track("seed")], actor);
  ctx.audio.start();
  await settle();
  const current = () => ctx.player.toSnapshot().current;
  /** The current song ends, and whatever comes next starts. */
  const next = async () => {
    ctx.audio.finish();
    await settle();
    if (ctx.audio.pending) ctx.audio.start();
    await settle();
    return current()?.track.sourceId ?? null;
  };
  return { ...ctx, asked, events, current, next };
}

describe("Autoplay", () => {
  test("continues with a similar song, marked as autoplay", async () => {
    const { next, current } = await setup({ seed: [track("a")] });
    expect(await next()).toBe("a");
    expect(current()?.requestedBy).toEqual({ ...actor, origin: "autoplay" });
  });

  test("follows the radio of the person's song, then moves on to the last one's", async () => {
    const { next, asked } = await setup({
      seed: [track("a"), track("b")],
      b: [track("a"), track("seed"), track("c")],
    });
    expect([await next(), await next(), await next(), await next()]).toEqual(["a", "b", "c", null]);
    expect(asked).toEqual(["seed", "seed", "seed", "b", "b", "c"]);
  });

  test("a song someone adds plays next and becomes the seed", async () => {
    const { player, next } = await setup({ seed: [track("a"), track("b")], mine: [track("x")] });
    await next();
    await player.enqueue([track("mine")], actor);
    expect([await next(), await next()]).toEqual(["mine", "x"]);
  });

  test("skips the same song under another id", async () => {
    const video = { ...track("video"), title: "SEED" };
    const { next } = await setup({ seed: [video, track("a")] });
    expect(await next()).toBe("a");
  });

  test("tries another song when a pick can't be played, up to the player's limit", async () => {
    const { audio, player } = await setup({ seed: ["a", "b", "c", "d"].map(track) });
    audio.finish();
    const tried: string[] = [];
    for (let i = 0; i < 5; i++) {
      await settle();
      if (!audio.pending) break;
      tried.push(audio.pending.track.sourceId);
      audio.unavailable();
    }
    expect(tried).toEqual(["a", "b", "c"]);
    expect(player.status).toBe("connected");
  });

  test("skip continues too, and says so", async () => {
    const { player, audio } = await setup({ seed: [track("a")] });
    const result = await player.skip();
    expect(result.ok && result.value).toMatchObject({ next: null, autoplay: true });
    await settle();
    expect(audio.pending?.track.sourceId).toBe("a");
  });

  test("does nothing when off, looping or stopped", async () => {
    const off = await setup({ seed: [track("a")] });
    await off.player.setAutoplay(false);
    expect(await off.next()).toBeNull();

    const looping = await setup({ seed: [track("a")] });
    await looping.player.setLoop("track");
    expect(await looping.next()).toBe("seed");

    const stopped = await setup({ seed: [track("a")] });
    await stopped.player.stop();
    await settle();
    expect(stopped.audio.pending).toBeNull();
    expect(stopped.asked).toEqual([]);
  });

  test("a stop, a rejoin or a new song during the lookup cancels the pick", async () => {
    type Player = Awaited<ReturnType<typeof setup>>["player"];
    const interruptions: [string | null, (player: Player) => Promise<unknown>][] = [
      [null, (player) => player.stop()],
      [null, (player) => player.setAutoplay(false)],
      [null, (player) => player.leave().then(() => player.join(CHANNEL_ID))],
      ["mine", (player) => player.enqueue([track("mine")], actor)],
    ];
    for (const [expected, interrupt] of interruptions) {
      let answer: (tracks: Track[]) => void = () => {};
      const lookup = new Promise<Track[]>((resolve) => {
        answer = resolve;
      });
      const { player, audio } = await setup({}, () => lookup);
      audio.finish();
      await settle();
      await interrupt(player);
      answer([track("a")]);
      await settle();
      expect(audio.pending?.track.sourceId ?? null).toBe(expected);
    }
  });

  test("a failed lookup or a live stream just ends playback", async () => {
    const failing = await setup({}, async () => {
      throw new Error("bot check");
    });
    expect(await failing.next()).toBeNull();
    expect(failing.player.status).toBe("connected");
    expect(failing.events).toMatchObject([
      { type: "autoplay_ended", level: "warn", code: "unknown", message: "bot check" },
    ]);

    const live = await setup({});
    await live.player.enqueue([{ ...track("live"), isLive: true }], actor);
    await live.next();
    expect(await live.next()).toBeNull();
    expect(live.asked).toEqual([]);
    expect(live.events).toMatchObject([{ code: "nothing_similar", track: { sourceId: "live" } }]);
  });
});
