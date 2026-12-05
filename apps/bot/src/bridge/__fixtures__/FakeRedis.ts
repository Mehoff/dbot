import type { ReadGroupOptions, StreamEntry } from "../../core/RedisConnection.ts";
import type { StateRedis } from "../../persistence/PlayerStateStore.ts";
import type { HeartbeatStore } from "../BotHeartbeat.ts";
import type { CommandStream, ReplyPublisher } from "../BridgeCommandConsumer.ts";
import type { DirectoryStore } from "../GuildDirectoryPublisher.ts";
import type { EventBus } from "../PlayerEventPublisher.ts";

/** In-memory stand-in for the RedisConnection calls the bridge makes. One stream, one consumer. */
export class FakeRedis
  implements EventBus, StateRedis, DirectoryStore, HeartbeatStore, ReplyPublisher, CommandStream
{
  readonly values = new Map<string, string>();
  readonly ttls = new Map<string, number>();
  readonly sets = new Map<string, Set<string>>();
  readonly published: { channel: string; message: string }[] = [];
  readonly acked: string[] = [];
  /** Delivered to the consumer but not acked yet (what XREADGROUP "0" returns). */
  readonly pending: StreamEntry[] = [];
  private readonly unread: StreamEntry[] = [];
  private wake: (() => void) | null = null;
  private nextId = 1;

  /** Like Redis, a plain SET clears the key's TTL. */
  async set(key: string, value: string): Promise<void> {
    this.values.set(key, value);
    this.ttls.delete(key);
  }

  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.values.set(key, value);
    this.ttls.set(key, ttlSeconds);
  }

  async mget(keys: string[]): Promise<(string | null)[]> {
    return keys.map((key) => this.values.get(key) ?? null);
  }

  async mset(entries: [key: string, value: string][]): Promise<void> {
    for (const [key, value] of entries) await this.set(key, value);
  }

  async del(key: string): Promise<void> {
    this.values.delete(key);
  }

  async smembers(key: string): Promise<string[]> {
    return [...(this.sets.get(key) ?? [])];
  }

  async sadd(key: string, ...members: string[]): Promise<void> {
    const set = this.sets.get(key) ?? new Set();
    for (const member of members) set.add(member);
    this.sets.set(key, set);
  }

  async srem(key: string, ...members: string[]): Promise<void> {
    for (const member of members) this.sets.get(key)?.delete(member);
  }

  async publish(channel: string, message: string): Promise<void> {
    this.published.push({ channel, message });
  }

  async ensureGroup(): Promise<void> {}

  async readGroup(_stream: string, options: ReadGroupOptions): Promise<StreamEntry[]> {
    if (options.fromId === "0") return this.pending.slice(0, options.count);
    if (this.unread.length === 0 && options.blockMs !== undefined) {
      const blockMs = options.blockMs;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, blockMs);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    const entries = this.unread.splice(0, options.count);
    this.pending.push(...entries);
    return entries;
  }

  async ack(_stream: string, _group: string, id: string): Promise<void> {
    this.acked.push(id);
    const index = this.pending.findIndex((entry) => entry.id === id);
    if (index >= 0) this.pending.splice(index, 1);
  }

  /** XADD: wakes a blocked read. */
  add(fields: Record<string, string> | null): string {
    const id = `${this.nextId++}-0`;
    this.unread.push({ id, fields });
    this.wake?.();
    this.wake = null;
    return id;
  }

  /** An entry delivered before a restart and never acked. */
  addPending(fields: Record<string, string> | null): string {
    const id = `${this.nextId++}-0`;
    this.pending.push({ id, fields });
    return id;
  }

  messagesOn(channel: string): unknown[] {
    return this.published
      .filter((message) => message.channel === channel)
      .map((message) => JSON.parse(message.message));
  }
}

/** Polls until `condition` holds (the consumer's loop and handlers run in the background). */
export async function waitFor(condition: () => boolean, timeoutMs = 1_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("waitFor timed out");
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}
