import { describe, expect, test } from "bun:test";
import { keys, type PlayerSnapshot } from "@hovorylka/shared";
import pino from "pino";
import { idleSnapshot } from "../../player/GuildPlayer.ts";
import type { Timers } from "../../player/IdleWatcher.ts";
import type { Card } from "../cards/card.ts";
import { NowPlayingPanelManager, type PanelStore } from "./NowPlayingPanelManager.ts";
import { PanelGoneError, type PanelMessenger, type PanelRef } from "./PanelMessenger.ts";

const GUILD_ID = "876543210987654321";
const TEXT_A = "222222222222222222";
const TEXT_B = "333333333333333333";

/** Records every Discord call; `gone` messages fail to edit like deleted ones. */
class FakeMessenger implements PanelMessenger {
  readonly calls: string[] = [];
  readonly gone = new Set<string>();
  blockedChannels = new Set<string>();
  private nextId = 1;

  async send(channelId: string, _card: Card): Promise<PanelRef> {
    if (this.blockedChannels.has(channelId)) throw new PanelGoneError("no access");
    const messageId = `m${this.nextId++}`;
    this.calls.push(`send ${channelId} ${messageId}`);
    return { channelId, messageId };
  }

  async edit(ref: PanelRef, _card: Card): Promise<void> {
    if (this.gone.has(ref.messageId)) throw new PanelGoneError("deleted");
    this.calls.push(`edit ${ref.messageId}`);
  }

  async delete(ref: PanelRef): Promise<void> {
    this.calls.push(`delete ${ref.messageId}`);
  }
}

class MapStore implements PanelStore {
  readonly values = new Map<string, string>();
  async get(key: string) {
    return this.values.get(key) ?? null;
  }
  async set(key: string, value: string) {
    this.values.set(key, value);
  }
  async del(key: string) {
    this.values.delete(key);
  }
}

/** Timers on a fake clock: `advance` fires whatever came due. */
class Clock implements Timers {
  now = 0;
  private pending: { at: number; callback: () => void }[] = [];

  schedule(callback: () => void, ms: number): () => void {
    const entry = { at: this.now + ms, callback };
    this.pending.push(entry);
    return () => {
      this.pending = this.pending.filter((e) => e !== entry);
    };
  }

  async advance(ms: number): Promise<void> {
    this.now += ms;
    const due = this.pending.filter((e) => e.at <= this.now);
    this.pending = this.pending.filter((e) => e.at > this.now);
    for (const entry of due) entry.callback();
    // Let the renders (async messenger + store calls) finish.
    for (let i = 0; i < 10; i++) await Promise.resolve();
  }
}

let version = 0;
const snapshot = (overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot => ({
  ...idleSnapshot(GUILD_ID, 50, 0),
  version: ++version,
  status: "playing",
  voiceChannelId: "111111111111111111",
  textChannelId: TEXT_A,
  ...overrides,
});

async function setup(options: { started?: boolean } = {}) {
  const messenger = new FakeMessenger();
  const store = new MapStore();
  const clock = new Clock();
  const panels = new NowPlayingPanelManager(messenger, store, pino({ level: "silent" }), {
    timers: clock,
    now: () => clock.now,
  });
  if (options.started ?? true) await panels.start();
  return { messenger, store, clock, panels };
}

describe("NowPlayingPanelManager", () => {
  test("posts the panel in the /play channel and remembers it", async () => {
    const { messenger, store, clock, panels } = await setup();
    panels.update(snapshot());
    await clock.advance(0);

    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`]);
    expect(JSON.parse(store.values.get(keys.panel(GUILD_ID)) ?? "")).toEqual({
      channelId: TEXT_A,
      messageId: "m1",
    });
  });

  test("edits at most once per 2s, always ending on the latest state", async () => {
    const { messenger, clock, panels } = await setup();
    panels.update(snapshot());
    await clock.advance(0);
    for (let i = 0; i < 5; i++) panels.update(snapshot({ volume: 60 + i }));
    await clock.advance(1_000);
    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`]);
    await clock.advance(1_000);
    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`, "edit m1"]);
    await clock.advance(5_000);
    expect(messenger.calls).toHaveLength(2);
  });

  test("posts again when the panel message was deleted", async () => {
    const { messenger, clock, panels } = await setup();
    panels.update(snapshot());
    await clock.advance(0);
    messenger.gone.add("m1");
    panels.update(snapshot());
    await clock.advance(2_000);
    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`, `send ${TEXT_A} m2`]);
  });

  test("a /play from another channel moves the panel there", async () => {
    const { messenger, clock, panels } = await setup();
    panels.update(snapshot());
    await clock.advance(0);
    panels.follow(GUILD_ID, TEXT_B);
    await clock.advance(2_000);
    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`, "delete m1", `send ${TEXT_B} m2`]);
  });

  test("/nowplaying re-posts even in the same channel", async () => {
    const { messenger, clock, panels } = await setup();
    panels.update(snapshot());
    await clock.advance(0);
    panels.bump(GUILD_ID, TEXT_A);
    await clock.advance(2_000);
    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`, "delete m1", `send ${TEXT_A} m2`]);
  });

  test("going idle disables the panel once and forgets it", async () => {
    const { messenger, store, clock, panels } = await setup();
    panels.update(snapshot());
    await clock.advance(0);
    panels.update(snapshot({ status: "idle", voiceChannelId: null }));
    await clock.advance(2_000);
    panels.update(snapshot({ status: "idle", voiceChannelId: null }));
    await clock.advance(2_000);

    expect(messenger.calls).toEqual([`send ${TEXT_A} m1`, "edit m1"]);
    expect(store.values.has(keys.panel(GUILD_ID))).toBe(false);
    panels.update(snapshot());
    await clock.advance(2_000);
    expect(messenger.calls.at(-1)).toBe(`send ${TEXT_A} m2`);
  });

  test("a dashboard session without a text channel uses the voice channel's chat", async () => {
    const { messenger, clock, panels } = await setup();
    panels.update(snapshot({ textChannelId: null }));
    await clock.advance(0);
    expect(messenger.calls).toEqual(["send 111111111111111111 m1"]);
  });

  test("after a restart it re-attaches to the stored message, once recovery is done", async () => {
    const { messenger, store, clock, panels } = await setup({ started: false });
    await store.set(keys.panel(GUILD_ID), JSON.stringify({ channelId: TEXT_A, messageId: "old" }));
    // Recovery: the restored player passes through idle on its way back into voice.
    panels.update(snapshot({ status: "idle", voiceChannelId: null }));
    panels.update(snapshot());
    await clock.advance(0);
    expect(messenger.calls).toEqual([]);

    await panels.start();
    await clock.advance(0);
    expect(messenger.calls).toEqual(["edit old"]);
  });

  test("gives up quietly when it can't post in the channel", async () => {
    const { messenger, store, clock, panels } = await setup();
    messenger.blockedChannels.add(TEXT_A);
    panels.update(snapshot());
    await clock.advance(0);
    expect(messenger.calls).toEqual([]);
    expect(store.values.has(keys.panel(GUILD_ID))).toBe(false);
  });
});
