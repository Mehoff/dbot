import { afterEach, describe, expect, test } from "bun:test";
import { type BridgeCommand, COMMAND_STREAM_FIELD, keys } from "@hovorylka/shared";
import pino from "pino";
import { FakeController } from "./__fixtures__/FakeController.ts";
import { FakeRedis, waitFor } from "./__fixtures__/FakeRedis.ts";
import { BridgeCommandConsumer } from "./BridgeCommandConsumer.ts";

const NOW = 1_761_000_000_000;
const REPLIES = keys.replies("cli");

const command = (overrides: Partial<BridgeCommand> = {}): BridgeCommand => ({
  v: 1,
  id: "0192f3a4-5b6c-7d8e-9f01-000000000099",
  guildId: "876543210987654321",
  actor: { userId: "123456789012345678", displayName: "Illia" },
  issuedAt: NOW,
  expiresAt: NOW + 10_000,
  replyTo: "cli",
  action: { type: "skip" },
  ...overrides,
});

const fields = (value: unknown) => ({ [COMMAND_STREAM_FIELD]: JSON.stringify(value) });

let running: BridgeCommandConsumer | null = null;

async function startConsumer(redis = new FakeRedis(), controller = new FakeController()) {
  const consumer = new BridgeCommandConsumer(redis, redis, controller, pino({ level: "silent" }), {
    now: () => NOW,
    blockMs: 20,
    retryDelayMs: 5,
  });
  await consumer.start();
  running = consumer;
  return { redis, controller, consumer };
}

afterEach(async () => {
  await running?.stop();
  running = null;
});

describe("BridgeCommandConsumer", () => {
  test("runs a command, replies with its result and acks it", async () => {
    const { redis, controller } = await startConsumer();
    const id = redis.add(fields(command()));
    await waitFor(() => redis.acked.includes(id));

    expect(controller.calls.map((call) => call.method)).toEqual(["skip"]);
    expect(redis.messagesOn(REPLIES)).toEqual([
      { v: 1, commandId: command().id, ok: true, data: expect.objectContaining({ next: null }) },
    ]);
  });

  test("replies with the player's error code and message", async () => {
    const { redis, controller } = await startConsumer();
    controller.failNext("nothing_playing");
    const id = redis.add(fields(command()));
    await waitFor(() => redis.acked.includes(id));

    expect(redis.messagesOn(REPLIES)).toEqual([
      {
        v: 1,
        commandId: command().id,
        ok: false,
        error: { code: "nothing_playing", message: "Nothing is playing." },
      },
    ]);
  });

  test("drops an expired command without running it", async () => {
    const { redis, controller } = await startConsumer();
    const id = redis.add(fields(command({ expiresAt: NOW - 1 })));
    await waitFor(() => redis.acked.includes(id));

    expect(controller.calls).toEqual([]);
    expect(redis.messagesOn(REPLIES)).toMatchObject([{ ok: false, error: { code: "expired" } }]);
  });

  test("acks malformed entries without replying and keeps going", async () => {
    const { redis, controller } = await startConsumer();
    const broken = [
      redis.add({ [COMMAND_STREAM_FIELD]: "{not json" }),
      redis.add({ other: "x" }),
      redis.add(null),
    ];
    const valid = redis.add(fields(command()));
    await waitFor(() => redis.acked.includes(valid));

    expect(redis.acked).toEqual([...broken, valid]);
    expect(controller.calls).toHaveLength(1);
    expect(redis.messagesOn(REPLIES)).toHaveLength(1);
  });

  test("replies invalid when the command is broken but its sender is readable", async () => {
    const { redis, controller } = await startConsumer();
    const id = redis.add(fields({ ...command(), action: { type: "seek" } }));
    await waitFor(() => redis.acked.includes(id));

    expect(controller.calls).toEqual([]);
    expect(redis.messagesOn(REPLIES)).toMatchObject([{ ok: false, error: { code: "invalid" } }]);
  });

  test("replies internal when the controller throws", async () => {
    const { redis, controller } = await startConsumer();
    controller.throwNext();
    const id = redis.add(fields(command()));
    await waitFor(() => redis.acked.includes(id));

    expect(redis.messagesOn(REPLIES)).toMatchObject([{ ok: false, error: { code: "internal" } }]);
  });

  test("handles entries left pending by a restart before reading new ones", async () => {
    const redis = new FakeRedis();
    const stale = redis.addPending(fields(command({ expiresAt: NOW - 5_000 })));
    const trimmed = redis.addPending(null);
    const { controller } = await startConsumer(redis);

    expect(redis.acked.toSorted()).toEqual([stale, trimmed]);
    expect(redis.pending).toEqual([]);
    expect(controller.calls).toEqual([]);
    expect(redis.messagesOn(REPLIES)).toMatchObject([{ ok: false, error: { code: "expired" } }]);
  });

  test("stop waits for a command that is still running", async () => {
    const { redis, controller, consumer } = await startConsumer();
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const play = controller.play.bind(controller);
    controller.play = async (...args) => {
      await gate;
      return play(...args);
    };
    const id = redis.add(fields(command({ action: { type: "play", input: { query: "x" } } })));
    await waitFor(() => redis.pending.length === 1);

    const stopped = consumer.stop();
    running = null;
    release();
    await stopped;
    expect(redis.acked).toEqual([id]);
  });
});
