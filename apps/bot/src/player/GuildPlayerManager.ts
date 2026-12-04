import { EventEmitter } from "node:events";
import type { PlayerSnapshot } from "@hovorylka/shared";
import type { Guild } from "discord.js";
import type { Stoppable } from "../core/Lifecycle.ts";
import type { Logger } from "../core/Logger.ts";
import { AudioPipeline, type AudioPipelineDeps } from "../music/audio/AudioPipeline.ts";
import { VoiceSession } from "../music/voice/VoiceSession.ts";
import { GuildPlayer, idleSnapshot } from "./GuildPlayer.ts";

export interface GuildPlayerManagerEvents {
  /** Subscribe here to wire per-player listeners (idle watcher, persistence, bridge, panel). */
  created: [player: GuildPlayer];
}

export interface GuildPlayerManagerOptions {
  pipeline: Omit<AudioPipelineDeps, "logger">;
  defaultVolume: number;
  maxQueueSize: number;
}

/** One GuildPlayer per guild, created on first use. There is never a global "current player". */
export class GuildPlayerManager
  extends EventEmitter<GuildPlayerManagerEvents>
  implements Stoppable
{
  private readonly players = new Map<string, GuildPlayer>();

  constructor(
    private readonly options: GuildPlayerManagerOptions,
    private readonly logger: Logger,
  ) {
    super();
  }

  get(guildId: string): GuildPlayer | undefined {
    return this.players.get(guildId);
  }

  list(): GuildPlayer[] {
    return [...this.players.values()];
  }

  getOrCreate(guild: Guild): GuildPlayer {
    const existing = this.players.get(guild.id);
    if (existing) return existing;

    const logger = this.logger.child({ guildId: guild.id });
    const voice = new VoiceSession(guild.id, guild.voiceAdapterCreator, logger);
    const audio = new AudioPipeline({ ...this.options.pipeline, logger });
    voice.subscribe(audio.player);
    const player = new GuildPlayer(guild.id, voice, audio, {
      defaultVolume: this.options.defaultVolume,
      maxQueueSize: this.options.maxQueueSize,
      logger,
    });
    this.players.set(guild.id, player);
    this.emit("created", player);
    return player;
  }

  snapshot(guildId: string): PlayerSnapshot {
    return (
      this.players.get(guildId)?.toSnapshot() ??
      idleSnapshot(guildId, this.options.defaultVolume, Date.now())
    );
  }

  destroy(guildId: string): void {
    this.players.get(guildId)?.destroy();
    this.players.delete(guildId);
  }

  /** Shutdown: kills every ffmpeg and drops every voice connection. */
  async stop(): Promise<void> {
    for (const guildId of [...this.players.keys()]) this.destroy(guildId);
  }
}
