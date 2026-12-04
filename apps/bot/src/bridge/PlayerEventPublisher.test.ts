import { describe, expect, test } from "bun:test";
import { keys, type PlayerEvent, PlayerEventSchema, PlayerSnapshotSchema } from "@hovorylka/shared";
import pino from "pino";
import { PlayerStateStore } from "../persistence/PlayerStateStore.ts";
import { CHANNEL_ID, createPlayer, GUILD_ID, settle } from "../player/__fixtures__/fakes.ts";
import { FakeRedis } from "./__fixtures__/FakeRedis.ts";
import { PlayerEventPublisher } from "./PlayerEventPublisher.ts";

function setup() {
  const redis = new FakeRedis();
  const ctx = createPlayer();
  const logger = pino({ level: "silent" });
  const store = new PlayerStateStore(redis, () => [ctx.player], logger);
  new PlayerEventPublisher(redis, store, logger, () => 5_000).attach(ctx.player);
  const events = () =>
    redis.messagesOn(keys.playerEvents(GUILD_ID)).map((event) => PlayerEventSchema.parse(event));
  return { ...ctx, redis, events };
}

const snapshots = (events: PlayerEvent[]) =>
  events.flatMap((event) => (event.type === "snapshot" ? [event.snapshot] : []));

describe("PlayerEventPublisher", () => {
  test("publishes one snapshot per state change, each a version higher", async () => {
    const { player, events } = setup();
    await player.join(CHANNEL_ID);
    await settle();
    const joined = snapshots(events()).length;
    await player.setVolume(80);
    await settle();
    await player.setLoop("queue");
    await settle();

    const versions = snapshots(events()).map((snapshot) => snapshot.version);
    expect(versions).toHaveLength(joined + 2);
    expect(versions).toEqual(versions.map((_, i) => i + 1));
  });

  test("stores the latest published snapshot under the player key", async () => {
    const { player, redis, events } = setup();
    await player.join(CHANNEL_ID);
    await player.setVolume(80);
    await settle();

    const raw = redis.values.get(keys.player(GUILD_ID)) ?? "";
    expect(snapshots(events()).at(-1)).toEqual(PlayerSnapshotSchema.parse(JSON.parse(raw)));
    expect(JSON.parse(raw)).toMatchObject({ volume: 80, voiceChannelId: CHANNEL_ID });
  });

  test("publishes a notice when the player leaves on its own", async () => {
    const { player, events } = setup();
    await player.join(CHANNEL_ID);
    await player.leave("idle");
    await settle();

    expect(events().filter((event) => event.type === "notice")).toMatchObject([
      { type: "notice", guildId: GUILD_ID, code: "left_idle", level: "info", at: 5_000 },
    ]);
  });

  test("publishes no notice when a user makes it leave", async () => {
    const { player, events } = setup();
    await player.join(CHANNEL_ID);
    await player.leave("user");
    await settle();

    expect(events().some((event) => event.type === "notice")).toBe(false);
  });
});
