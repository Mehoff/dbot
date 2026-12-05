import { describe, expect, test } from "bun:test";
import {
  BRIDGE_PROTOCOL_VERSION,
  type BridgeCommand,
  BridgeCommandSchema,
  COMMAND_STREAM_FIELD,
  keys,
  type PlayerEvent,
} from "@hovorylka/shared";
import { BridgeClient, type BridgeRedis, type BridgeSubscriber } from "./BridgeClient.ts";

const GUILD_ID = "876543210987654321";
const actor = { userId: "123456789012345678", displayName: "Illia" };

/** In-memory Redis: pub/sub delivers synchronously, XADD records the command. */
class FakeRedis implements BridgeRedis, BridgeSubscriber {
  readonly values = new Map<string, string>();
  readonly sets = new Map<string, string[]>();
  readonly commands: BridgeCommand[] = [];
  readonly channels = new Map<string, (message: string) => void>();
  subscribeCalls = 0;
  /** Called on XADD, e.g. to reply like the bot. */
  onCommand: (command: BridgeCommand) => void = () => {};

  async get(key: string) {
    return this.values.get(key) ?? null;
  }
  async sMembers(key: string) {
    return this.sets.get(key) ?? [];
  }
  async mGet(keyList: string[]) {
    return keyList.map((key) => this.values.get(key) ?? null);
  }
  async exists(key: string) {
    return this.values.has(key);
  }
  async xAdd(_stream: string, fields: Record<string, string>) {
    const command = BridgeCommandSchema.parse(JSON.parse(fields[COMMAND_STREAM_FIELD] ?? ""));
    this.commands.push(command);
    queueMicrotask(() => this.onCommand(command));
    return "1-0";
  }
  async subscribe(channel: string, listener: (message: string) => void) {
    this.subscribeCalls++;
    this.channels.set(channel, listener);
  }
  async unsubscribe(channel: string) {
    this.channels.delete(channel);
  }
  publish(channel: string, message: unknown) {
    this.channels.get(channel)?.(JSON.stringify(message));
  }
}

function setup(timeoutMs = 50) {
  const redis = new FakeRedis();
  let id = 0;
  const client = new BridgeClient(redis, redis, {
    instanceId: "board-1",
    newId: () => `00000000-0000-4000-8000-00000000000${id++}`,
    now: () => 1_000,
    timeoutMs,
    slowTimeoutMs: timeoutMs * 2,
  });
  return { redis, client };
}

describe("BridgeClient.send", () => {
  test("sends a valid command and resolves with the matching reply", async () => {
    const { redis, client } = setup();
    redis.onCommand = (command) => {
      // Someone else's reply first: ignored.
      redis.publish(keys.replies("board-1"), { v: 1, commandId: "other", ok: true });
      redis.publish(keys.replies(command.replyTo), { v: 1, commandId: command.id, ok: true });
    };
    const reply = await client.send(GUILD_ID, actor, { type: "pause" });
    expect(reply).toMatchObject({ ok: true, commandId: redis.commands[0]?.id });
    expect(redis.commands[0]).toMatchObject({
      v: BRIDGE_PROTOCOL_VERSION,
      guildId: GUILD_ID,
      actor,
      replyTo: "board-1",
      issuedAt: 1_000,
      expiresAt: 11_000,
    });
  });

  test("no reply in time is bot_unavailable", async () => {
    const { client } = setup(10);
    const reply = await client.send(GUILD_ID, actor, { type: "skip" });
    expect(reply).toMatchObject({ ok: false, error: { code: "bot_unavailable" } });
  });

  test("a failed XADD is bot_unavailable at once", async () => {
    const { redis, client } = setup(10_000);
    redis.xAdd = async () => {
      throw new Error("connection lost");
    };
    expect(await client.send(GUILD_ID, actor, { type: "stop" })).toMatchObject({
      ok: false,
      error: { code: "bot_unavailable" },
    });
  });

  test("subscribes to its reply channel once", async () => {
    const { redis, client } = setup(5);
    await Promise.all([
      client.send(GUILD_ID, actor, { type: "pause" }),
      client.send(GUILD_ID, actor, { type: "resume" }),
    ]);
    expect(redis.subscribeCalls).toBe(1);
  });
});

describe("BridgeClient reads", () => {
  test("bad or missing JSON reads as null", async () => {
    const { redis, client } = setup();
    redis.values.set(keys.player(GUILD_ID), "{not json");
    expect(await client.getSnapshot(GUILD_ID)).toBeNull();
    expect(await client.getGuildMeta(GUILD_ID)).toBeNull();
  });

  test("many snapshots and metas in one MGET each, in order", async () => {
    const { redis, client } = setup();
    redis.values.set(keys.guildMeta(GUILD_ID), "{bad");
    expect(await client.getSnapshots([GUILD_ID, "111111111111111111"])).toEqual([null, null]);
    expect(await client.getGuildMetas([GUILD_ID])).toEqual([null]);
    expect(await client.getSnapshots([])).toEqual([]);
  });

  test("bot guilds and heartbeat", async () => {
    const { redis, client } = setup();
    redis.sets.set(keys.botGuilds(), [GUILD_ID]);
    expect(await client.getBotGuildIds()).toEqual([GUILD_ID]);
    expect(await client.isBotOnline()).toBe(false);
    redis.values.set(keys.botHeartbeat(), "{}");
    expect(await client.isBotOnline()).toBe(true);
  });
});

describe("BridgeClient.subscribe", () => {
  const event: PlayerEvent = {
    v: 1,
    type: "notice",
    guildId: GUILD_ID,
    level: "info",
    code: "left_idle",
    message: "Left",
    at: 0,
  };

  test("one Redis subscription per guild, fanned out, dropped with the last listener", async () => {
    const { redis, client } = setup();
    const a: unknown[] = [];
    const b: unknown[] = [];
    const offA = await client.subscribe(GUILD_ID, (e) => a.push(e));
    const offB = await client.subscribe(GUILD_ID, (e) => b.push(e));
    expect(redis.subscribeCalls).toBe(1);

    redis.publish(keys.playerEvents(GUILD_ID), event);
    redis.publish(keys.playerEvents(GUILD_ID), { garbage: true });
    expect(a).toEqual([event]);
    expect(b).toEqual([event]);

    await offA();
    expect(redis.channels.has(keys.playerEvents(GUILD_ID))).toBe(true);
    await offB();
    expect(redis.channels.has(keys.playerEvents(GUILD_ID))).toBe(false);
  });
});
