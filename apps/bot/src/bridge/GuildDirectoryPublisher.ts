import { type GuildMeta, keys } from "@hovorylka/shared";
import { type Client, type ClientEvents, Events, type Guild } from "discord.js";
import type { Startable, Stoppable } from "../core/Lifecycle.ts";
import type { Logger } from "../core/Logger.ts";
import { realTimers, type Timers } from "../player/IdleWatcher.ts";
import { toGuildMeta } from "./guildMeta.ts";

export interface DirectoryStore {
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  sadd(key: string, ...members: string[]): Promise<void>;
  srem(key: string, ...members: string[]): Promise<void>;
}

export type DirectoryClient = Pick<Client, "on" | "off" | "once" | "isReady" | "guilds">;

export interface GuildDirectoryOptions {
  debounceMs?: number;
  timers?: Timers;
  now?: () => number;
  describe?: (guild: Guild, now: number) => GuildMeta;
}

/** voiceStateUpdate fires for every join/leave/mute: one write per guild per second is plenty. */
const DEBOUNCE_MS = 1_000;

/**
 * Keeps `botGuilds` and each `guildMeta` in Redis in step with the gateway cache. It binds its
 * own client listeners, unlike the EventRegistry events, because seven different events all
 * mean the same thing here: "refresh guild X soon".
 */
export class GuildDirectoryPublisher implements Startable, Stoppable {
  private readonly debounceMs: number;
  private readonly timers: Timers;
  private readonly now: () => number;
  private readonly describe: (guild: Guild, now: number) => GuildMeta;
  private readonly pending = new Map<string, () => void>();
  private readonly unbind: (() => void)[] = [];

  constructor(
    private readonly client: DirectoryClient,
    private readonly store: DirectoryStore,
    private readonly logger: Logger,
    options: GuildDirectoryOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? DEBOUNCE_MS;
    this.timers = options.timers ?? realTimers;
    this.now = options.now ?? Date.now;
    this.describe = options.describe ?? toGuildMeta;
  }

  async start(): Promise<void> {
    this.listen(Events.GuildCreate, (guild) => this.refresh(guild.id));
    this.listen(Events.GuildUpdate, (_old, guild) => this.refresh(guild.id));
    this.listen(Events.GuildDelete, (guild) => this.background(() => this.remove(guild.id)));
    this.listen(Events.ChannelCreate, (channel) => this.refresh(channel.guild.id));
    this.listen(Events.ChannelUpdate, (_old, channel) => {
      if (!channel.isDMBased()) this.refresh(channel.guild.id);
    });
    this.listen(Events.ChannelDelete, (channel) => {
      if (!channel.isDMBased()) this.refresh(channel.guild.id);
    });
    // The bot's role permissions decide `canJoin`.
    this.listen(Events.GuildRoleUpdate, (_old, role) => this.refresh(role.guild.id));
    this.listen(Events.VoiceStateUpdate, (_old, state) => this.refresh(state.guild.id));

    // Login resolves before the guild cache is filled: sync on ready.
    if (this.client.isReady()) await this.syncAll();
    else this.client.once(Events.ClientReady, () => this.background(() => this.syncAll()));
  }

  async stop(): Promise<void> {
    for (const unbind of this.unbind.splice(0)) unbind();
    for (const cancel of this.pending.values()) cancel();
    this.pending.clear();
  }

  /** Writes `guildId`'s meta within `debounceMs`, however many events arrive meanwhile. */
  refresh(guildId: string): void {
    if (this.pending.has(guildId)) return;
    const cancel = this.timers.schedule(() => {
      this.pending.delete(guildId);
      this.background(() => this.write(guildId));
    }, this.debounceMs);
    this.pending.set(guildId, cancel);
  }

  /** Replaces the whole directory: also drops guilds the bot left while it was offline. */
  private async syncAll(): Promise<void> {
    const current = new Set(this.client.guilds.cache.keys());
    const known = await this.store.smembers(keys.botGuilds());
    const gone = known.filter((guildId) => !current.has(guildId));
    await Promise.all([
      ...gone.map((guildId) => this.remove(guildId)),
      ...[...current].map((guildId) => this.write(guildId)),
    ]);
    this.logger.info({ guilds: current.size, removed: gone.length }, "Guild directory synced");
  }

  private async write(guildId: string): Promise<void> {
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return; // left meanwhile: GuildDelete removes it
    const meta = this.describe(guild, this.now());
    await Promise.all([
      this.store.sadd(keys.botGuilds(), guildId),
      this.store.set(keys.guildMeta(guildId), JSON.stringify(meta)),
    ]);
  }

  private async remove(guildId: string): Promise<void> {
    this.pending.get(guildId)?.();
    this.pending.delete(guildId);
    await Promise.all([
      this.store.srem(keys.botGuilds(), guildId),
      this.store.del(keys.guildMeta(guildId)),
    ]);
  }

  private listen<K extends keyof ClientEvents>(
    event: K,
    listener: (...args: ClientEvents[K]) => void,
  ): void {
    this.client.on(event, listener);
    this.unbind.push(() => this.client.off(event, listener));
  }

  /** The edge catch for directory writes: a stale directory is better than a crashed bot. */
  private background(operation: () => Promise<void>): void {
    operation().catch((error: unknown) => {
      this.logger.warn({ err: error }, "Guild directory write failed");
    });
  }
}
