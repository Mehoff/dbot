import { describe, expect, test } from "bun:test";
import type { GuildMeta, PlayerEvent } from "@hovorylka/shared";
import { type StreamEvent, StreamEventSchema } from "../../features/player/streamEvents.ts";
import { playerEventStream, type StreamBridge } from "./playerEventStream.ts";

const GUILD = "876543210987654321";
const meta = (updatedAt: number): GuildMeta => ({
  v: 1,
  guildId: GUILD,
  name: "G",
  iconUrl: null,
  voiceChannels: [],
  updatedAt,
});

class FakeBridge implements StreamBridge {
  listener: ((event: PlayerEvent) => void) | null = null;
  unsubscribed = 0;
  meta = meta(1);
  online = true;
  async getSnapshot() {
    return null;
  }
  async getGuildMeta() {
    return this.meta;
  }
  async isBotOnline() {
    return this.online;
  }
  async subscribe(_guildId: string, listener: (event: PlayerEvent) => void) {
    this.listener = listener;
    return async () => {
      this.unsubscribed++;
    };
  }
}

/** Reads SSE frames as parsed events; comments are returned as "ping". */
async function* frames(stream: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk);
    let end = buffer.indexOf("\n\n");
    while (end >= 0) {
      const frame = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      end = buffer.indexOf("\n\n");
      if (frame.startsWith(":")) yield "ping" as const;
      else {
        const data =
          frame
            .split("\n")
            .find((line) => line.startsWith("data: "))
            ?.slice(6) ?? "";
        yield StreamEventSchema.parse(JSON.parse(data));
      }
    }
  }
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe("playerEventStream", () => {
  test("hello first, then events, meta and bot status changes, then pings", async () => {
    const bridge = new FakeBridge();
    const abort = new AbortController();
    const stream = playerEventStream(bridge, GUILD, abort.signal, {
      now: () => 42,
      pollMs: 15,
      pingMs: 40,
    });
    const reader = frames(stream);

    expect((await reader.next()).value).toEqual({
      type: "hello",
      serverNow: 42,
      snapshot: null,
      meta: meta(1),
      botOnline: true,
    } satisfies StreamEvent);

    bridge.listener?.({
      v: 1,
      type: "notice",
      guildId: GUILD,
      level: "info",
      code: "left_idle",
      message: "Left",
      at: 5,
    });
    expect((await reader.next()).value).toEqual({
      type: "notice",
      level: "info",
      code: "left_idle",
      message: "Left",
      at: 5,
    });

    bridge.meta = meta(2);
    bridge.online = false;
    const seen: unknown[] = [];
    for (let i = 0; i < 3; i++) seen.push((await reader.next()).value);
    expect(seen).toEqual([
      { type: "meta", meta: meta(2) },
      { type: "status", botOnline: false },
      "ping",
    ]);

    abort.abort();
    await tick(5);
    expect((await reader.next()).done).toBe(true);
    expect(bridge.unsubscribed).toBe(1);
  });

  test("an already-aborted request never subscribes", async () => {
    const bridge = new FakeBridge();
    const abort = new AbortController();
    abort.abort();
    const reader = frames(playerEventStream(bridge, GUILD, abort.signal));
    expect((await reader.next()).done).toBe(true);
    expect(bridge.listener).toBeNull();
  });
});
