import { describe, expect, test } from "bun:test";
import { keys, type PlayerSnapshot, type PlayerStatus } from "@hovorylka/shared";
import pino from "pino";
import { FakeRedis } from "../bridge/__fixtures__/FakeRedis.ts";
import { idleSnapshot } from "../player/GuildPlayer.ts";
import type { Timers } from "../player/IdleWatcher.ts";
import {
  IDLE_QUEUE_TTL_SECONDS,
  type PersistedPlayer,
  PlayerStateStore,
} from "./PlayerStateStore.ts";

const GUILD_A = "876543210987654321";
const GUILD_B = "876543210987654322";
const CHANNEL_ID = "111111111111111111";

const item = (sourceId: string, n: number): PlayerSnapshot["queue"][number] => ({
  id: `0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5${n}`,
  track: {
    source: "youtube",
    sourceId,
    title: sourceId,
    artists: [],
    durationMs: 60_000,
    url: `https://music.youtube.com/watch?v=${sourceId}`,
    isLive: false,
  },
  requestedBy: { userId: "123456789012345678", displayName: "Illia" },
  addedAt: 1_000,
});

function snapshot(
  guildId: string,
  status: PlayerStatus,
  overrides: Partial<PlayerSnapshot> = {},
): PlayerSnapshot {
  return {
    ...idleSnapshot(guildId, 50, 1_000),
    status,
    voiceChannelId: status === "idle" ? null : CHANNEL_ID,
    ...overrides,
  };
}

/** A player whose snapshot the test controls. */
class FakePlayer implements PersistedPlayer {
  constructor(public current: PlayerSnapshot) {}

  get status(): PlayerStatus {
    return this.current.status;
  }

  toSnapshot(): PlayerSnapshot {
    return this.current;
  }
}

/** Fires scheduled callbacks only when the test says so. */
class ManualTimers implements Timers {
  private callbacks: (() => void)[] = [];

  schedule(callback: () => void): () => void {
    this.callbacks.push(callback);
    return () => {
      this.callbacks = this.callbacks.filter((c) => c !== callback);
    };
  }

  fire(): void {
    const due = this.callbacks;
    this.callbacks = [];
    for (const callback of due) callback();
  }

  get scheduled(): number {
    return this.callbacks.length;
  }
}

function setup(players: FakePlayer[] = []) {
  const redis = new FakeRedis();
  const timers = new ManualTimers();
  const store = new PlayerStateStore(redis, () => players, pino({ level: "silent" }), { timers });
  const active = () => [...(redis.sets.get(keys.activePlayers()) ?? [])];
  return { redis, store, timers, active };
}

describe("PlayerStateStore", () => {
  test("keeps an in-voice player with no TTL and marks it active", async () => {
    const { redis, store, active } = setup();
    await store.save(snapshot(GUILD_A, "playing", { current: item("a", 1) }));

    expect(redis.values.has(keys.player(GUILD_A))).toBe(true);
    expect(redis.ttls.has(keys.player(GUILD_A))).toBe(false);
    expect(active()).toEqual([GUILD_A]);
  });

  test("keeps an idle player's queue for a day", async () => {
    const { redis, store, active } = setup();
    await store.save(snapshot(GUILD_A, "idle", { queue: [item("a", 1)] }));

    expect(redis.ttls.get(keys.player(GUILD_A))).toBe(IDLE_QUEUE_TTL_SECONDS);
    expect(active()).toEqual([GUILD_A]);
  });

  test("rejoining voice clears the idle TTL", async () => {
    const { redis, store } = setup();
    await store.save(snapshot(GUILD_A, "idle", { queue: [item("a", 1)] }));
    await store.save(snapshot(GUILD_A, "connected", { queue: [item("a", 1)] }));

    expect(redis.ttls.has(keys.player(GUILD_A))).toBe(false);
  });

  test("an idle player with an empty queue leaves no key behind", async () => {
    const { redis, store, active } = setup();
    await store.save(snapshot(GUILD_A, "connected"));
    await store.save(snapshot(GUILD_A, "idle"));

    expect(redis.values.has(keys.player(GUILD_A))).toBe(false);
    expect(active()).toEqual([]);
  });

  test("round-trips snapshots through loadAll", async () => {
    const { store } = setup();
    const a = snapshot(GUILD_A, "playing", { current: item("a", 1), positionMs: 90_000 });
    const b = snapshot(GUILD_B, "paused", { current: item("b", 2), pausedReason: "user" });
    await store.save(a);
    await store.save(b);

    expect(await store.loadAll()).toEqual([a, b]);
  });

  test("loadAll drops expired, corrupt and outdated entries", async () => {
    const { redis, store, active } = setup();
    const good = snapshot(GUILD_A, "connected");
    await store.save(good);
    await redis.sadd(keys.activePlayers(), "expired-guild", GUILD_B, "v0-guild");
    await redis.set(keys.player(GUILD_B), "{not json");
    await redis.set(keys.player("v0-guild"), JSON.stringify({ ...good, v: 0 }));

    expect(await store.loadAll()).toEqual([good]);
    expect(active()).toEqual([GUILD_A]);
    expect(redis.values.has(keys.player(GUILD_B))).toBe(false);
    expect(redis.values.has(keys.player("v0-guild"))).toBe(false);
  });

  test("checkpoints refresh the position of playing guilds only", async () => {
    const playing = new FakePlayer(snapshot(GUILD_A, "playing", { current: item("a", 1) }));
    const paused = new FakePlayer(snapshot(GUILD_B, "paused", { current: item("b", 2) }));
    const { redis, store, timers } = setup([playing, paused]);
    await store.start();

    playing.current = { ...playing.current, positionMs: 5_000 };
    paused.current = { ...paused.current, positionMs: 7_000 };
    timers.fire();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(JSON.parse(redis.values.get(keys.player(GUILD_A)) ?? "{}").positionMs).toBe(5_000);
    expect(redis.values.has(keys.player(GUILD_B))).toBe(false);
    expect(timers.scheduled).toBe(1);
    expect(redis.published).toEqual([]);
  });

  test("stop saves every player and stops checkpointing", async () => {
    const paused = new FakePlayer(
      snapshot(GUILD_A, "paused", { current: item("a", 1), positionMs: 42_000 }),
    );
    const { store, timers } = setup([paused]);
    await store.start();
    await store.stop();

    expect(timers.scheduled).toBe(0);
    expect(await store.loadAll()).toEqual([paused.current]);
  });
});
