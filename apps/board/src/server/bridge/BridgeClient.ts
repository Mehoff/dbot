import {
  type Actor,
  BRIDGE_ERROR_MESSAGES,
  BRIDGE_PROTOCOL_VERSION,
  type BridgeAction,
  type BridgeCommand,
  type BridgeReply,
  BridgeReplySchema,
  COMMAND_STREAM_FIELD,
  COMMAND_STREAM_MAX_LEN,
  COMMAND_TTL_MS,
  type GuildMeta,
  GuildMetaSchema,
  keys,
  type PlayerEvent,
  PlayerEventSchema,
  type PlayerSnapshot,
  PlayerSnapshotSchema,
} from "@hovorylka/shared";

/** The plain Redis commands the bridge needs (node-redis in `server/redis.ts`, a fake in tests). */
export interface BridgeRedis {
  get(key: string): Promise<string | null>;
  sMembers(key: string): Promise<string[]>;
  exists(key: string): Promise<boolean>;
  mGet(keys: string[]): Promise<(string | null)[]>;
  xAdd(stream: string, fields: Record<string, string>, maxLen: number): Promise<string>;
}

/** A connection in subscriber mode: it can't run other commands. */
export interface BridgeSubscriber {
  subscribe(channel: string, listener: (message: string) => void): Promise<void>;
  unsubscribe(channel: string): Promise<void>;
}

export interface BridgeClientOptions {
  instanceId: string;
  newId: () => string;
  now?: () => number;
  /** Reply wait for most commands. */
  timeoutMs?: number;
  /** Reply wait for `play` / `search` / `related` (they resolve YouTube). */
  slowTimeoutMs?: number;
}

const SLOW_ACTIONS: ReadonlySet<BridgeAction["type"]> = new Set(["play", "search", "related"]);

interface Pending {
  resolve: (reply: BridgeReply) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * The board's side of the F06 bridge: commands go out on the Redis stream and their replies come
 * back on this instance's pub/sub channel; snapshots and guild data are plain reads. Callers must
 * have checked `GuildAccessService.assertCanControl` and built the actor from the session.
 */
export class BridgeClient {
  private readonly pending = new Map<string, Pending>();
  /** guildId → listeners of its event channel: one Redis SUBSCRIBE per guild, however many SSE clients. */
  private readonly listeners = new Map<string, Set<(event: PlayerEvent) => void>>();
  private started: Promise<void> | null = null;
  private readonly now: () => number;

  constructor(
    private readonly redis: BridgeRedis,
    private readonly subscriber: BridgeSubscriber,
    private readonly options: BridgeClientOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  async send(guildId: string, actor: Actor, action: BridgeAction): Promise<BridgeReply> {
    await this.start();
    const issuedAt = this.now();
    const command: BridgeCommand = {
      v: BRIDGE_PROTOCOL_VERSION,
      id: this.options.newId(),
      guildId,
      actor,
      issuedAt,
      expiresAt: issuedAt + COMMAND_TTL_MS,
      replyTo: this.options.instanceId,
      action,
    };
    const timeoutMs = SLOW_ACTIONS.has(action.type)
      ? (this.options.slowTimeoutMs ?? 10_000)
      : (this.options.timeoutMs ?? 5_000);

    // Registered before XADD, so a fast reply can't be missed.
    const reply = new Promise<BridgeReply>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(command.id);
        resolve(unavailable(command.id));
      }, timeoutMs);
      this.pending.set(command.id, { resolve, timer });
    });
    try {
      await this.redis.xAdd(
        keys.commands(),
        { [COMMAND_STREAM_FIELD]: JSON.stringify(command) },
        COMMAND_STREAM_MAX_LEN,
      );
    } catch {
      this.settle(unavailable(command.id));
    }
    return reply;
  }

  async getSnapshot(guildId: string): Promise<PlayerSnapshot | null> {
    return parseJson(await this.redis.get(keys.player(guildId)), PlayerSnapshotSchema);
  }

  async getGuildMeta(guildId: string): Promise<GuildMeta | null> {
    return parseJson(await this.redis.get(keys.guildMeta(guildId)), GuildMetaSchema);
  }

  /** One MGET for many guilds (the overview), in the order given. */
  async getSnapshots(guildIds: string[]): Promise<(PlayerSnapshot | null)[]> {
    if (guildIds.length === 0) return [];
    const raw = await this.redis.mGet(guildIds.map((id) => keys.player(id)));
    return raw.map((value) => parseJson(value ?? null, PlayerSnapshotSchema));
  }

  async getGuildMetas(guildIds: string[]): Promise<(GuildMeta | null)[]> {
    if (guildIds.length === 0) return [];
    const raw = await this.redis.mGet(guildIds.map((id) => keys.guildMeta(id)));
    return raw.map((value) => parseJson(value ?? null, GuildMetaSchema));
  }

  getBotGuildIds(): Promise<string[]> {
    return this.redis.sMembers(keys.botGuilds());
  }

  isBotOnline(): Promise<boolean> {
    return this.redis.exists(keys.botHeartbeat());
  }

  /** Live events of one guild. Returns the unsubscribe function. */
  async subscribe(
    guildId: string,
    listener: (event: PlayerEvent) => void,
  ): Promise<() => Promise<void>> {
    let set = this.listeners.get(guildId);
    if (!set) {
      set = new Set();
      this.listeners.set(guildId, set);
      await this.subscriber.subscribe(keys.playerEvents(guildId), (message) => {
        const event = parseJson(message, PlayerEventSchema);
        if (!event) return;
        for (const each of this.listeners.get(guildId) ?? []) each(event);
      });
    }
    set.add(listener);
    return async () => {
      const current = this.listeners.get(guildId);
      if (!current?.delete(listener) || current.size > 0) return;
      this.listeners.delete(guildId);
      await this.subscriber.unsubscribe(keys.playerEvents(guildId));
    };
  }

  private start(): Promise<void> {
    this.started ??= this.subscriber
      .subscribe(keys.replies(this.options.instanceId), (message) => {
        const reply = parseJson(message, BridgeReplySchema);
        if (reply) this.settle(reply);
      })
      .catch((error: unknown) => {
        this.started = null;
        throw error;
      });
    return this.started;
  }

  private settle(reply: BridgeReply): void {
    const pending = this.pending.get(reply.commandId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(reply.commandId);
    pending.resolve(reply);
  }
}

function unavailable(commandId: string): BridgeReply {
  return {
    v: BRIDGE_PROTOCOL_VERSION,
    commandId,
    ok: false,
    error: { code: "bot_unavailable", message: BRIDGE_ERROR_MESSAGES.bot_unavailable },
  };
}

/** Bad or old-protocol data reads as missing: the bot rewrites it on its next change. */
function parseJson<T>(
  raw: string | null,
  schema: { safeParse(data: unknown): { success: true; data: T } | { success: false } },
): T | null {
  if (raw === null) return null;
  try {
    const result = schema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
