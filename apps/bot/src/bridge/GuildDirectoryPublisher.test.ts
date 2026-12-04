import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { type GuildMeta, keys } from "@hovorylka/shared";
import { Events, type Guild } from "discord.js";
import pino from "pino";
import type { Timers } from "../player/IdleWatcher.ts";
import { FakeRedis } from "./__fixtures__/FakeRedis.ts";
import { type DirectoryClient, GuildDirectoryPublisher } from "./GuildDirectoryPublisher.ts";

const A = "100000000000000001";
const B = "100000000000000002";
const GONE = "100000000000000003";

/** Only what the publisher reads: an emitter with a guild cache. */
class FakeClient extends EventEmitter {
  readonly guilds = { cache: new Map<string, { id: string; name: string }>() };
  ready = true;

  isReady(): boolean {
    return this.ready;
  }

  addGuild(id: string): Guild {
    const guild = { id, name: `guild ${id}` };
    this.guilds.cache.set(id, guild);
    // The publisher only passes it to `describe`, which the tests replace.
    return guild as unknown as Guild;
  }
}

/** Timers fired by hand, so debouncing is deterministic. */
class ManualTimers implements Timers {
  private queued: (() => void)[] = [];

  schedule(callback: () => void): () => void {
    this.queued.push(callback);
    return () => {
      this.queued = this.queued.filter((queued) => queued !== callback);
    };
  }

  get size(): number {
    return this.queued.length;
  }

  flush(): void {
    const queued = this.queued;
    this.queued = [];
    for (const callback of queued) callback();
  }
}

const describeGuild = (guild: Guild, now: number): GuildMeta => ({
  v: 1,
  guildId: guild.id,
  name: guild.name,
  iconUrl: null,
  voiceChannels: [],
  updatedAt: now,
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function setup() {
  const client = new FakeClient();
  const redis = new FakeRedis();
  const timers = new ManualTimers();
  let writes = 0;
  // The fake has just the members DirectoryClient's methods touch.
  const directory = new GuildDirectoryPublisher(
    client as unknown as DirectoryClient,
    redis,
    pino({ level: "silent" }),
    {
      timers,
      now: () => 9_000,
      describe: (guild, now) => {
        writes++;
        return describeGuild(guild, now);
      },
    },
  );
  return { client, redis, timers, directory, writes: () => writes };
}

const guildIds = (redis: FakeRedis) => [...(redis.sets.get(keys.botGuilds()) ?? [])].toSorted();

describe("GuildDirectoryPublisher", () => {
  test("syncs every cached guild on start and drops ones the bot left while offline", async () => {
    const { client, redis, directory } = await setup();
    client.addGuild(A);
    client.addGuild(B);
    await redis.sadd(keys.botGuilds(), GONE);
    await redis.set(keys.guildMeta(GONE), "{}");

    await directory.start();

    expect(guildIds(redis)).toEqual([A, B]);
    expect(redis.values.has(keys.guildMeta(GONE))).toBe(false);
    expect(JSON.parse(redis.values.get(keys.guildMeta(A)) ?? "")).toMatchObject({ guildId: A });
    await directory.stop();
  });

  test("waits for ready when the cache isn't filled yet", async () => {
    const { client, redis, directory } = await setup();
    client.ready = false;
    await directory.start();
    client.addGuild(A);
    client.emit(Events.ClientReady);
    await settle();

    expect(guildIds(redis)).toEqual([A]);
    await directory.stop();
  });

  test("writes a guild once for a burst of voice updates", async () => {
    const { client, timers, directory, writes } = await setup();
    const guild = client.addGuild(A);
    await directory.start();
    const before = writes();

    for (let i = 0; i < 5; i++) client.emit(Events.VoiceStateUpdate, {}, { guild });
    expect(timers.size).toBe(1);
    timers.flush();
    await settle();

    expect(writes() - before).toBe(1);
    await directory.stop();
  });

  test("removes a guild the bot leaves", async () => {
    const { client, redis, timers, directory } = await setup();
    const guild = client.addGuild(A);
    await directory.start();

    client.emit(Events.VoiceStateUpdate, {}, { guild });
    client.guilds.cache.delete(A);
    client.emit(Events.GuildDelete, guild);
    await settle();

    expect(timers.size).toBe(0);
    expect(guildIds(redis)).toEqual([]);
    expect(redis.values.has(keys.guildMeta(A))).toBe(false);
    await directory.stop();
  });

  test("stops listening on stop", async () => {
    const { client, timers, directory } = await setup();
    const guild = client.addGuild(A);
    await directory.start();
    await directory.stop();

    client.emit(Events.VoiceStateUpdate, {}, { guild });
    expect(timers.size).toBe(0);
  });
});
