import type { GuildMeta, PlayerEvent, PlayerSnapshot } from "@hovorylka/shared";
import type { StreamEvent } from "../../features/player/streamEvents.ts";

export interface StreamBridge {
  getSnapshot(guildId: string): Promise<PlayerSnapshot | null>;
  getGuildMeta(guildId: string): Promise<GuildMeta | null>;
  isBotOnline(): Promise<boolean>;
  subscribe(guildId: string, listener: (event: PlayerEvent) => void): Promise<() => Promise<void>>;
}

export interface StreamOptions {
  now?: () => number;
  /** SSE comment interval: keeps proxies from closing an idle stream. */
  pingMs?: number;
  /** How often meta (voice channels) and the bot's heartbeat are re-read. */
  pollMs?: number;
}

const encoder = new TextEncoder();

export function sseFrame(event: StreamEvent): Uint8Array {
  return encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
}

/**
 * One SSE connection for one guild: `hello` with the current state first (covers anything missed
 * between the page render and connecting), then Redis events, meta/heartbeat changes, and pings.
 * Everything stops when `signal` aborts (the browser went away). Access was checked by the caller.
 */
export function playerEventStream(
  bridge: StreamBridge,
  guildId: string,
  signal: AbortSignal,
  options: StreamOptions = {},
): ReadableStream<Uint8Array> {
  const now = options.now ?? Date.now;
  const cleanups: Array<() => unknown> = [];
  let closed = false;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: StreamEvent) => {
        if (!closed) controller.enqueue(sseFrame(event));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        for (const cleanup of cleanups) void cleanup();
        try {
          controller.close();
        } catch {
          // Already closed by the runtime.
        }
      };
      if (signal.aborted) return close();
      signal.addEventListener("abort", close, { once: true });

      // Subscribe before reading, so nothing published in between is lost (the client drops stale versions).
      const unsubscribe = await bridge.subscribe(guildId, (event) => {
        if (event.type === "snapshot") send({ type: "snapshot", snapshot: event.snapshot });
        else {
          const { level, code, message, at } = event;
          send({ type: "notice", level, code, message, at });
        }
      });
      cleanups.push(unsubscribe);
      if (closed) return void unsubscribe();

      const [snapshot, meta, botOnline] = await Promise.all([
        bridge.getSnapshot(guildId),
        bridge.getGuildMeta(guildId),
        bridge.isBotOnline(),
      ]);
      send({ type: "hello", serverNow: now(), snapshot, meta, botOnline });

      let lastMetaAt = meta?.updatedAt ?? null;
      let lastOnline = botOnline;
      const poll = setInterval(async () => {
        const [nextMeta, online] = await Promise.all([
          bridge.getGuildMeta(guildId),
          bridge.isBotOnline(),
        ]).catch(() => [null, lastOnline] as const);
        if (nextMeta && nextMeta.updatedAt !== lastMetaAt) {
          lastMetaAt = nextMeta.updatedAt;
          send({ type: "meta", meta: nextMeta });
        }
        if (online !== lastOnline) {
          lastOnline = online;
          send({ type: "status", botOnline: online });
        }
      }, options.pollMs ?? 5_000);
      const ping = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(": ping\n\n"));
      }, options.pingMs ?? 25_000);
      cleanups.push(
        () => clearInterval(poll),
        () => clearInterval(ping),
      );
    },
    cancel() {
      closed = true;
      for (const cleanup of cleanups) void cleanup();
    },
  });
}
