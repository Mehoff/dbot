import type { Guild } from "discord.js";
import type { Stoppable } from "../../../core/Lifecycle.ts";
import type { Logger } from "../../../core/Logger.ts";
import { AudioPipeline, type AudioPipelineDeps } from "../../../music/audio/AudioPipeline.ts";
import type { MusicSourceRegistry } from "../../../music/sources/MusicSourceRegistry.ts";
import { formatTrack, type Track } from "../../../music/Track.ts";
import { VoiceSession } from "../../../music/voice/VoiceSession.ts";
import { UserFacingError } from "../../UserFacingError.ts";

interface GuildAudio {
  session: VoiceSession;
  pipeline: AudioPipeline;
}

/**
 * TEMPORARY (F03): just enough per-guild glue to prove the audio engine end to end.
 * F04 replaces it with GuildPlayerManager / GuildPlayer / PlayerController.
 */
export class DebugPlayback implements Stoppable {
  private readonly guilds = new Map<string, GuildAudio>();

  constructor(
    private readonly sources: MusicSourceRegistry,
    private readonly pipelineDeps: Omit<AudioPipelineDeps, "logger">,
    private readonly logger: Logger,
  ) {}

  async play(
    guild: Guild,
    channelId: string,
    query: string,
  ): Promise<{ track: Track; resolver: string }> {
    const resolved = await this.sources.resolveQuery(query);
    const track = resolved?.kind === "playlist" ? resolved.tracks[0] : resolved?.track;
    if (!track) throw new UserFacingError("Nothing found for that.");

    const audio = this.forGuild(guild);
    await audio.session.join(channelId);
    const { resolver } = await audio.pipeline.play(track);
    return { track, resolver };
  }

  setVolume(guildId: string, percent: number): boolean {
    const audio = this.guilds.get(guildId);
    audio?.pipeline.setVolume(percent);
    return Boolean(audio?.pipeline.track);
  }

  /** Stops playback and leaves voice in one guild. */
  stopGuild(guildId: string): void {
    const audio = this.guilds.get(guildId);
    if (!audio) return;
    this.guilds.delete(guildId);
    audio.pipeline.destroy();
    audio.session.leave();
  }

  async stop(): Promise<void> {
    for (const guildId of [...this.guilds.keys()]) this.stopGuild(guildId);
  }

  private forGuild(guild: Guild): GuildAudio {
    const existing = this.guilds.get(guild.id);
    if (existing) return existing;

    const logger = this.logger.child({ guildId: guild.id });
    const session = new VoiceSession(guild.id, guild.voiceAdapterCreator, logger);
    const pipeline = new AudioPipeline({ ...this.pipelineDeps, logger });
    session.subscribe(pipeline.player);

    session.on("disconnected", () => {
      logger.info("Disconnected from voice, stopping");
      this.stopGuild(guild.id);
    });
    session.on("moved", (channelId) => logger.info({ channelId }, "Moved to another channel"));
    pipeline.on("trackStart", (track) =>
      logger.info({ track: formatTrack(track) }, "Track started"),
    );
    pipeline.on("trackEnd", (track, reason) =>
      logger.info(
        { track: formatTrack(track), reason, positionMs: pipeline.positionMs },
        "Track ended",
      ),
    );
    pipeline.on("trackError", (track, error) =>
      logger.warn({ track: formatTrack(track), err: error }, "Track error"),
    );

    const audio = { session, pipeline };
    this.guilds.set(guild.id, audio);
    return audio;
  }
}
