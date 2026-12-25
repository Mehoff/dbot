import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot } from "@hovorylka/shared";
import { actor, CHANNEL_ID, createPlayer, settle, track } from "./__fixtures__/fakes.ts";

/** A connected player with `count` tracks enqueued and the first one audibly playing. */
async function playing(count = 5) {
  const ctx = createPlayer();
  await ctx.player.join(CHANNEL_ID);
  const tracks = Array.from({ length: count }, (_, i) => track(`t${i + 1}`));
  await ctx.player.enqueue(tracks, actor);
  ctx.audio.start();
  await settle();
  return ctx;
}

const queueIds = (snapshot: PlayerSnapshot) => snapshot.queue.map((item) => item.track.sourceId);

describe("GuildPlayer", () => {
  test("join then enqueue starts the first track and queues the rest", async () => {
    const { player, audio } = createPlayer();
    expect(player.status).toBe("idle");
    expect((await player.join(CHANNEL_ID)).ok).toBe(true);
    expect(player.status).toBe("connected");

    const result = await player.enqueue([track("a"), track("b")], actor);
    expect(result.ok && result.value.started?.id).toBe("item-1");
    expect(result.ok && result.value.added.map((i) => i.id)).toEqual(["item-1", "item-2"]);
    audio.start();
    await settle();

    const snapshot = player.toSnapshot();
    expect(snapshot.status).toBe("playing");
    expect(snapshot.current?.track.sourceId).toBe("a");
    expect(queueIds(snapshot)).toEqual(["b"]);
    expect(snapshot.voiceChannelId).toBe(CHANNEL_ID);
  });

  test("enqueue while playing only adds, and 'next' goes to the front", async () => {
    const { player } = await playing(2);
    const result = await player.enqueue([track("n")], actor, { position: "next" });
    expect(result.ok && result.value.started).toBeNull();
    expect(queueIds(player.toSnapshot())).toEqual(["n", "t2"]);
  });

  test("enqueue reports the queue position of the first added item still queued", async () => {
    const { player } = await playing(3);
    const atEnd = await player.enqueue([track("x"), track("y")], actor);
    expect(atEnd.ok && atEnd.value.position).toBe(3);
    const next = await player.enqueue([track("n")], actor, { position: "next" });
    expect(next.ok && next.value.position).toBe(1);
  });

  test("enqueue position skips the item that started", async () => {
    const { player } = createPlayer();
    await player.join(CHANNEL_ID);
    const single = await player.enqueue([track("a")], actor);
    expect(single.ok && single.value.position).toBeNull();
    await player.stop();
    const many = await player.enqueue([track("b"), track("c")], actor);
    expect(many.ok && many.value.position).toBe(1);
  });

  test("enqueue without a voice connection fails", async () => {
    const { player } = createPlayer();
    const result = await player.enqueue([track("a")], actor);
    expect(!result.ok && result.error.code).toBe("not_connected");
  });

  test("enqueue into a full queue fails", async () => {
    const { player } = createPlayer({ maxQueueSize: 1 });
    await player.join(CHANNEL_ID);
    await player.enqueue([track("a")], actor); // a plays
    await player.enqueue([track("b")], actor); // b fills the queue
    const result = await player.enqueue([track("c")], actor);
    expect(!result.ok && result.error.code).toBe("queue_full");
  });

  test("pause and resume", async () => {
    const { player, audio } = await playing();
    expect((await player.pause()).ok).toBe(true);
    expect(audio.paused).toBe(true);
    expect(player.toSnapshot()).toMatchObject({ status: "paused", pausedReason: "user" });

    const again = await player.pause();
    expect(!again.ok && again.error.code).toBe("already_paused");

    expect((await player.resume()).ok).toBe(true);
    expect(audio.paused).toBe(false);
    expect(player.toSnapshot()).toMatchObject({ status: "playing", pausedReason: null });

    const resumed = await player.resume();
    expect(!resumed.ok && resumed.error.code).toBe("not_paused");
  });

  test("pause with nothing playing fails", async () => {
    const { player } = createPlayer();
    await player.join(CHANNEL_ID);
    const result = await player.pause();
    expect(!result.ok && result.error.code).toBe("nothing_playing");
  });

  test("a pause during the stream resolve is applied once audio starts", async () => {
    const { player, audio } = createPlayer();
    await player.join(CHANNEL_ID);
    await player.enqueue([track("a")], actor);
    await player.pause();
    audio.start();
    await settle();
    expect(audio.paused).toBe(true);
    expect(player.status).toBe("paused");
  });

  test("a finished track advances to the next one", async () => {
    const { player, audio } = await playing(3);
    audio.finish();
    await settle();
    expect(audio.pending?.track.sourceId).toBe("t2");
    expect(queueIds(player.toSnapshot())).toEqual(["t3"]);
  });

  test("the last track finishing leaves the player connected", async () => {
    const { player, audio } = await playing(1);
    audio.finish();
    await settle();
    expect(player.toSnapshot()).toMatchObject({ status: "connected", current: null });
  });

  test("skip ends the current track and starts the next", async () => {
    const { player, audio } = await playing(3);
    const ended: string[] = [];
    player.on("trackEnded", (item, reason) => ended.push(`${item.track.sourceId}:${reason}`));
    const result = await player.skip();
    expect(result.ok && result.value.skipped.track.sourceId).toBe("t1");
    expect(result.ok && result.value.next?.track.sourceId).toBe("t2");
    expect(ended).toEqual(["t1:skipped"]);
    expect(audio.playing).toBeNull();
    expect(audio.pending?.track.sourceId).toBe("t2");
    expect(player.toSnapshot().current?.track.sourceId).toBe("t2");
  });

  test("leaving mid-track ends it as interrupted (F11)", async () => {
    const { player } = await playing(2);
    const ended: string[] = [];
    player.on("trackEnded", (item, reason) => ended.push(`${item.track.sourceId}:${reason}`));
    await player.leave();
    expect(ended).toEqual(["t1:interrupted"]);
  });

  test("skip on the last track stops playback", async () => {
    const { player } = await playing(1);
    const last = await player.skip();
    expect(last.ok && last.value.next).toBeNull();
    expect(player.status).toBe("connected");
    const result = await player.skip();
    expect(!result.ok && result.error.code).toBe("nothing_playing");
  });

  test("skip while paused plays the next track", async () => {
    const { player } = await playing(2);
    await player.pause();
    await player.skip();
    expect(player.toSnapshot()).toMatchObject({ status: "playing", pausedReason: null });
  });

  test("stop clears the queue and stays connected", async () => {
    const { player, audio } = await playing();
    const result = await player.stop();
    expect(result.ok && result.value.cleared).toBe(4);
    const snapshot = player.toSnapshot();
    expect(snapshot).toMatchObject({ status: "connected", current: null, queue: [] });
    expect(snapshot.voiceChannelId).toBe(CHANNEL_ID);
    expect(audio.playing).toBeNull();
  });

  test("volume is applied to the audio and kept in the snapshot", async () => {
    const { player, audio } = await playing();
    expect(audio.volume).toBe(50);
    await player.setVolume(120);
    expect(audio.volume).toBe(120);
    expect(player.toSnapshot().volume).toBe(120);
  });

  describe("loop modes", () => {
    test("loop=track replays the same item when it finishes", async () => {
      const { player, audio } = await playing(2);
      await player.setLoop("track");
      const id = player.toSnapshot().current?.id;
      audio.finish();
      await settle();
      expect(audio.pending?.track.sourceId).toBe("t1");
      expect(player.toSnapshot().current?.id).toBe(id);
      expect(queueIds(player.toSnapshot())).toEqual(["t2"]);
    });

    test("a loop=track repeat restarts currentStartedAt for the same item", async () => {
      const { player, audio } = await playing(1);
      await player.setLoop("track");
      expect(player.toSnapshot().currentStartedAt).toBe(1_000);
      audio.finish();
      await settle();
      expect(player.toSnapshot().currentStartedAt).toBeNull(); // resolving the repeat
      audio.start();
      await settle();
      expect(player.toSnapshot().currentStartedAt).toBe(1_000);
    });

    test("loop=track still advances on skip", async () => {
      const { player, audio } = await playing(2);
      await player.setLoop("track");
      await player.skip();
      expect(audio.pending?.track.sourceId).toBe("t2");
    });

    test("loop=queue moves the finished item to the back", async () => {
      const { player, audio } = await playing(3);
      await player.setLoop("queue");
      audio.finish();
      await settle();
      expect(audio.pending?.track.sourceId).toBe("t2");
      expect(queueIds(player.toSnapshot())).toEqual(["t3", "t1"]);
    });

    test("loop=queue keeps a skipped item in the rotation", async () => {
      const { player } = await playing(2);
      await player.setLoop("queue");
      await player.skip();
      expect(queueIds(player.toSnapshot())).toEqual(["t1"]);
    });

    test("loop=queue with a single item keeps replaying it", async () => {
      const { player, audio } = await playing(1);
      await player.setLoop("queue");
      audio.finish();
      await settle();
      expect(audio.pending?.track.sourceId).toBe("t1");
    });
  });

  describe("failures", () => {
    test("an unplayable track is reported and skipped", async () => {
      const { player, audio } = createPlayer();
      const failed: string[] = [];
      player.on("trackFailed", (item, error) =>
        failed.push(`${item.track.sourceId}:${error.code}`),
      );
      await player.join(CHANNEL_ID);
      await player.enqueue([track("bad"), track("good")], actor);
      audio.unavailable("age_restricted");
      await settle();
      expect(failed).toEqual(["bad:age_restricted"]);
      expect(audio.pending?.track.sourceId).toBe("good");
      expect(player.toSnapshot().lastError?.code).toBe("age_restricted");

      audio.start();
      await settle();
      expect(player.toSnapshot().lastError).toBeNull();
    });

    test("a track breaking mid-stream advances", async () => {
      const { player, audio } = await playing(2);
      audio.crash();
      await settle();
      expect(audio.pending?.track.sourceId).toBe("t2");
      expect(player.toSnapshot().lastError?.code).toBe("unknown");
    });

    test("three unplayable tracks in a row stop the player and keep the rest", async () => {
      const { player, audio } = createPlayer();
      await player.join(CHANNEL_ID);
      await player.enqueue([track("a"), track("b"), track("c"), track("d")], actor);
      for (let i = 0; i < 3; i++) {
        audio.unavailable();
        await settle();
      }
      const snapshot = player.toSnapshot();
      expect(snapshot).toMatchObject({ status: "connected", current: null });
      expect(snapshot.lastError?.code).toBe("too_many_errors");
      expect(queueIds(snapshot)).toEqual(["d"]);
      expect(audio.pending).toBeNull();
    });

    test("a track that plays resets the error count", async () => {
      const { player, audio } = createPlayer();
      await player.join(CHANNEL_ID);
      const tracks = ["x1", "x2", "ok", "x3", "x4", "last"].map(track);
      await player.enqueue(tracks, actor);
      audio.unavailable();
      await settle();
      audio.unavailable();
      await settle();
      audio.start();
      await settle();
      await player.skip();
      audio.unavailable();
      await settle();
      audio.unavailable();
      await settle();
      expect(audio.pending?.track.sourceId).toBe("last");
    });
  });

  describe("concurrency", () => {
    test("spamming skip 10x lands on a consistent state with no stray starts", async () => {
      const { player, audio } = await playing(12);
      const results = await Promise.all(Array.from({ length: 10 }, () => player.skip()));
      expect(results.every((r) => r.ok)).toBe(true);
      expect(audio.pending?.track.sourceId).toBe("t11");
      audio.start();
      await settle();
      const snapshot = player.toSnapshot();
      expect(snapshot.current?.track.sourceId).toBe("t11");
      expect(queueIds(snapshot)).toEqual(["t12"]);
      expect(audio.started.map((s) => s.sourceId)).toEqual(["t1", "t11"]);
    });

    test("a start that fails after being skipped past is ignored", async () => {
      const { player, audio } = await playing(3);
      await player.skip(); // t2 pending
      const stale = audio.pending;
      await player.skip(); // t3 pending, t2's start rejected as superseded
      stale?.reject(new Error("late failure"));
      await settle();
      expect(player.toSnapshot().lastError).toBeNull();
      expect(audio.pending?.track.sourceId).toBe("t3");
    });
  });

  describe("voice", () => {
    test("leave disconnects and keeps the queue, current track first", async () => {
      const { player, voice } = await playing(3);
      const left: string[] = [];
      player.on("left", (reason) => left.push(reason));
      expect((await player.leave("idle")).ok).toBe(true);
      const snapshot = player.toSnapshot();
      expect(snapshot).toMatchObject({ status: "idle", current: null, voiceChannelId: null });
      expect(queueIds(snapshot)).toEqual(["t1", "t2", "t3"]);
      expect(voice.channelId).toBeNull();
      expect(left).toEqual(["idle"]);
    });

    test("after a rejoin, resume starts the kept queue", async () => {
      const { player, audio } = await playing(2);
      await player.leave();
      await player.join(CHANNEL_ID);
      expect((await player.resume()).ok).toBe(true);
      expect(audio.pending?.track.sourceId).toBe("t1");
    });

    test("the track interrupted by leave continues where it was", async () => {
      const { player, audio } = await playing(2);
      audio.positionMs = 95_400;
      await player.leave("alone");
      await player.join(CHANNEL_ID);
      await player.resume();
      audio.start();
      expect(audio.started.at(-1)).toEqual({ sourceId: "t1", startAtMs: 95_400 });

      // Only that one start resumes: the next track plays from the top.
      audio.finish();
      await settle();
      audio.start();
      expect(audio.started.at(-1)).toEqual({ sourceId: "t2", startAtMs: 0 });
    });

    test("a play after a rejoin reports the kept track as the one that started", async () => {
      const { player } = await playing(1);
      await player.leave("alone");
      await player.join(CHANNEL_ID);
      const result = await player.enqueue([track("new")], actor);
      expect(result.ok && result.value.started?.track.sourceId).toBe("t1");
      expect(result.ok && result.value.added.map((i) => i.track.sourceId)).toEqual(["new"]);
    });

    test("being kicked goes idle", async () => {
      const { player, voice } = await playing(2);
      voice.drop();
      await settle();
      expect(player.status).toBe("idle");
      expect(queueIds(player.toSnapshot())).toEqual(["t1", "t2"]);
    });

    test("a failed join goes back to idle", async () => {
      const { player, voice } = createPlayer();
      voice.failNextJoin = true;
      const result = await player.join(CHANNEL_ID);
      expect(!result.ok && result.error.code).toBe("voice_connect_failed");
      expect(player.status).toBe("idle");
    });
  });

  test("a playlist enqueue emits one stateChanged with the next version", async () => {
    const { player } = createPlayer();
    await player.join(CHANNEL_ID);
    await settle();
    const versions: number[] = [];
    player.on("stateChanged", (snapshot) => versions.push(snapshot.version));
    const before = player.toSnapshot().version;
    await player.enqueue(["a", "b", "c", "d", "e"].map(track), actor);
    await settle();
    expect(versions).toEqual([before + 1]);
  });

  test("queue edits target items by id", async () => {
    const { player } = await playing(4);
    const [t2, , t4] = player.toSnapshot().queue;
    await player.moveItem(t4?.id ?? "", 0);
    expect(queueIds(player.toSnapshot())).toEqual(["t4", "t2", "t3"]);
    await player.removeItem(t2?.id ?? "");
    expect(queueIds(player.toSnapshot())).toEqual(["t4", "t3"]);
    const missing = await player.removeItem(t2?.id ?? "");
    expect(!missing.ok && missing.error.code).toBe("item_not_found");
    await player.clearQueue();
    expect(player.toSnapshot().queue).toEqual([]);
  });
});

describe("GuildPlayer.restore", () => {
  /** A snapshot of a player that was playing t1 at 90s with t2, t3 queued. */
  async function saved() {
    const { player, audio } = await playing(3);
    await player.setVolume(80);
    await player.setLoop("queue");
    audio.positionMs = 90_000;
    await settle();
    return player.toSnapshot();
  }

  test("restores the queue with the current track first, idle", async () => {
    const snapshot = await saved();
    const { player, audio } = createPlayer();
    expect(await player.restore(snapshot)).toBe(true);
    await settle();

    const restored = player.toSnapshot();
    expect(restored.status).toBe("idle");
    expect(restored.current).toBeNull();
    expect(queueIds(restored)).toEqual(["t1", "t2", "t3"]);
    expect(restored.queue[0]).toEqual(snapshot.current ?? undefined);
    expect(restored.queue.slice(1)).toEqual(snapshot.queue);
    expect(restored).toMatchObject({ volume: 80, loop: "queue" });
    expect(audio.volume).toBe(80);
  });

  test("continues the snapshot's version", async () => {
    const snapshot = await saved();
    const { player } = createPlayer();
    const versions: number[] = [];
    player.on("stateChanged", (s) => versions.push(s.version));
    await player.restore(snapshot);
    await settle();
    expect(versions).toEqual([snapshot.version + 1]);
  });

  test("resumes the current track at its saved position once the queue starts", async () => {
    const snapshot = await saved();
    const { player, audio } = createPlayer();
    await player.restore(snapshot);
    await player.join(CHANNEL_ID);
    await player.resume();
    audio.start();
    expect(audio.started).toEqual([{ sourceId: "t1", startAtMs: 90_000 }]);
  });

  test("only the restored track's first start is flagged as restored (F11)", async () => {
    const snapshot = await saved();
    const { player, audio } = createPlayer();
    const starts: string[] = [];
    player.on("trackStarted", (item, { restored }) =>
      starts.push(`${item.track.sourceId}:${restored}`),
    );
    await player.restore(snapshot);
    await player.join(CHANNEL_ID);
    await player.resume();
    audio.start();
    await player.skip();
    audio.start();
    expect(starts).toEqual(["t1:true", "t2:false"]);
  });

  test("starts a live track from the live edge", async () => {
    const snapshot = await saved();
    const live = snapshot.current && {
      ...snapshot.current,
      track: { ...snapshot.current.track, isLive: true, durationMs: null },
    };
    const { player, audio } = createPlayer();
    await player.restore({ ...snapshot, current: live });
    await player.join(CHANNEL_ID);
    await player.resume();
    audio.start();
    expect(audio.started).toEqual([{ sourceId: "t1", startAtMs: 0 }]);
  });

  test("a paused restore stays paused once the stream starts", async () => {
    const snapshot = await saved();
    const { player, audio } = createPlayer();
    await player.restore({ ...snapshot, status: "paused", pausedReason: "user" });
    await player.join(CHANNEL_ID);
    await player.resume();
    await player.pause();
    audio.start();
    await settle();
    expect(player.status).toBe("paused");
    expect(audio.paused).toBe(true);
  });

  test("leaves a player that is already in use alone", async () => {
    const snapshot = await saved();
    const { player } = await playing(1);
    expect(await player.restore(snapshot)).toBe(false);
    expect(player.toSnapshot().current?.track.sourceId).toBe("t1");
    expect(player.toSnapshot().queue).toEqual([]);
  });
});

describe("GuildPlayer.enqueue modes (F15)", () => {
  /** Left voice at 0:30 into t1, with t2 and t3 still queued. */
  async function kept() {
    const ctx = await playing(3);
    ctx.audio.positionMs = 30_000;
    await ctx.player.leave("alone");
    await settle();
    return ctx;
  }

  test("the snapshot shows where the kept queue's head resumes", async () => {
    const { player } = await kept();
    const snapshot = player.toSnapshot();
    expect(queueIds(snapshot)).toEqual(["t1", "t2", "t3"]);
    expect(snapshot.resumeAtMs).toBe(30_000);
  });

  test("resume plays the kept head from where it stopped, then the new track", async () => {
    const { player, audio } = await kept();
    await player.join(CHANNEL_ID);
    await player.enqueue([track("new")], actor, { mode: "resume" });
    audio.start();
    expect(audio.started.at(-1)).toEqual({ sourceId: "t1", startAtMs: 30_000 });
    expect(queueIds(player.toSnapshot())).toEqual(["t2", "t3", "new"]);
  });

  test("replace drops the kept queue and its resume point, and plays at once", async () => {
    const { player, audio } = await kept();
    await player.join(CHANNEL_ID);
    const result = await player.enqueue([track("new")], actor, { mode: "replace" });
    audio.start();
    expect(result.ok && result.value.started?.track.sourceId).toBe("new");
    expect(audio.started.at(-1)).toEqual({ sourceId: "new", startAtMs: 0 });
    expect(player.toSnapshot()).toMatchObject({ queue: [], resumeAtMs: null });
  });

  test("replace also takes over a playing player", async () => {
    const { player, audio } = await playing(3);
    await player.enqueue([track("new")], actor, { mode: "replace" });
    audio.start();
    expect(player.toSnapshot().current?.track.sourceId).toBe("new");
    expect(player.toSnapshot().queue).toEqual([]);
  });

  test("add works while idle, never starts, and keeps the resume point", async () => {
    const { player, audio } = await kept();
    const result = await player.enqueue([track("new")], actor, { mode: "add" });
    expect(result.ok && result.value).toMatchObject({ started: null, position: 4 });
    expect(player.status).toBe("idle");
    expect(audio.pending).toBeNull();

    await player.join(CHANNEL_ID);
    await player.resume();
    audio.start();
    expect(audio.started.at(-1)).toEqual({ sourceId: "t1", startAtMs: 30_000 });
  });

  test("a restart restores a kept queue's resume point", async () => {
    const { player: before } = await kept();
    const { player, audio } = createPlayer();
    await player.restore(before.toSnapshot());
    await player.join(CHANNEL_ID);
    await player.resume();
    audio.start();
    expect(audio.started).toEqual([{ sourceId: "t1", startAtMs: 30_000 }]);
  });
});
