import { type Actor, type LoopMode, MAX_VOLUME, type PlayerSnapshot } from "@hovorylka/shared";
import type { Client, Guild } from "discord.js";
import type { Logger } from "../core/Logger.ts";
import { err, ok, type Result } from "../core/Result.ts";
import type { YouTubeFailures } from "../events-log/YouTubeFailures.ts";
import type { PlaylistChoice, UrlShape } from "../music/sources/MusicSource.ts";
import type { MusicSourceRegistry } from "../music/sources/MusicSourceRegistry.ts";
import { StreamUnavailableError } from "../music/streams/StreamResolver.ts";
import type { Track, TrackSource } from "../music/Track.ts";
import type {
  EnqueueResult,
  GuildPlayer,
  QueueMode,
  SkipResult,
  StopResult,
} from "./GuildPlayer.ts";
import type { GuildPlayerManager } from "./GuildPlayerManager.ts";
import { type PlayerError, playerError } from "./playerError.ts";
import type { EnqueuePosition } from "./TrackQueue.ts";
import { canSpeakIn } from "./voicePermissions.ts";

export type PlayInput = { query: string } | { track: { source: TrackSource; sourceId: string } };

export interface PlayOptions {
  /** Explicit channel (the dashboard's picker). Otherwise the bot's channel, then the actor's. */
  voiceChannelId?: string;
  /** Set by Discord `/play`, so the Now Playing panel knows where to go. */
  textChannelId?: string;
  position?: EnqueuePosition;
  /** For a URL that carries a playlist (unset: the video for `watch?v=X&list=Y`, the list for `playlist?list=Y`). */
  playlist?: PlaylistChoice;
  /** What happens to a queue kept from before (F15). Unset: `resume`. `add` never joins voice. */
  queueMode?: QueueMode;
}

export type PlayerAction =
  | "play"
  | "pause"
  | "resume"
  | "skip"
  | "stop"
  | "leave"
  | "join"
  | "volume"
  | "loop"
  | "queue"
  | "search"
  | "related"
  | "autoplay";

type PlayerResult<T = void> = Promise<Result<T, PlayerError>>;

/**
 * The only way to control playback. Slash commands, panel buttons and bridge commands all call
 * these methods, which validate, authorize and then delegate to the guild's GuildPlayer.
 */
export class PlayerController {
  constructor(
    private readonly client: Client,
    private readonly players: GuildPlayerManager,
    private readonly sources: MusicSourceRegistry,
    private readonly failures: YouTubeFailures,
    private readonly logger: Logger,
  ) {}

  /** Any guild member may do anything for now. A DJ-role policy goes here, and only here. */
  authorize(_actor: Actor, _guildId: string, _action: PlayerAction): Result<void, PlayerError> {
    return ok();
  }

  async play(
    actor: Actor,
    guildId: string,
    input: PlayInput,
    options: PlayOptions = {},
  ): PlayerResult<EnqueueResult> {
    const target = this.target(actor, guildId, "play");
    if (!target.ok) return target;
    const { guild, player } = target.value;

    const enqueue = (tracks: readonly Track[]) =>
      player.enqueue(tracks, actor, {
        position: options.position,
        textChannelId: options.textChannelId,
        mode: options.queueMode,
      });
    // Nothing starts, so there's no voice channel to pick or join.
    if (options.queueMode === "add") {
      const tracks = await this.resolveTracks(guildId, input, options.playlist);
      return tracks.ok ? enqueue(tracks.value) : tracks;
    }

    const channel = this.pickVoiceChannel(guild, actor, player, options.voiceChannelId);
    if (!channel.ok) return channel;
    const tracks = await this.resolveTracks(guildId, input, options.playlist);
    if (!tracks.ok) return tracks;
    const joined = await player.join(channel.value);
    if (!joined.ok) return joined;
    return enqueue(tracks.value);
  }

  pause(actor: Actor, guildId: string): PlayerResult {
    return this.run(actor, guildId, "pause", (player) => player.pause());
  }

  resume(actor: Actor, guildId: string): PlayerResult {
    return this.run(actor, guildId, "resume", (player) => player.resume());
  }

  skip(actor: Actor, guildId: string): PlayerResult<SkipResult> {
    return this.run(actor, guildId, "skip", (player) => player.skip());
  }

  /** Stops and clears the queue, staying in voice. */
  stop(actor: Actor, guildId: string): PlayerResult<StopResult> {
    return this.run(actor, guildId, "stop", (player) => player.stop());
  }

  /** Disconnects and keeps the queue. */
  leave(actor: Actor, guildId: string): PlayerResult {
    return this.run(actor, guildId, "leave", (player) => player.leave());
  }

  /** Joins, or moves to, `voiceChannelId`. */
  async join(actor: Actor, guildId: string, voiceChannelId: string): PlayerResult {
    const target = this.target(actor, guildId, "join");
    if (!target.ok) return target;
    const channel = this.checkJoinable(target.value.guild, voiceChannelId);
    if (!channel.ok) return channel;
    return target.value.player.join(channel.value);
  }

  setVolume(actor: Actor, guildId: string, volume: number): PlayerResult<{ volume: number }> {
    if (!Number.isInteger(volume) || volume < 0 || volume > MAX_VOLUME) {
      return Promise.resolve(err(playerError("invalid_volume")));
    }
    return this.run(actor, guildId, "volume", (player) => player.setVolume(volume));
  }

  setLoop(actor: Actor, guildId: string, mode: LoopMode): PlayerResult<{ mode: LoopMode }> {
    return this.run(actor, guildId, "loop", (player) => player.setLoop(mode));
  }

  setAutoplay(actor: Actor, guildId: string, enabled: boolean): PlayerResult<{ enabled: boolean }> {
    return this.run(actor, guildId, "autoplay", (player) => player.setAutoplay(enabled));
  }

  removeItem(actor: Actor, guildId: string, itemId: string): PlayerResult {
    return this.run(actor, guildId, "queue", (player) => player.removeItem(itemId));
  }

  moveItem(actor: Actor, guildId: string, itemId: string, toIndex: number): PlayerResult {
    return this.run(actor, guildId, "queue", (player) => player.moveItem(itemId, toIndex));
  }

  shuffle(actor: Actor, guildId: string): PlayerResult {
    return this.run(actor, guildId, "queue", (player) => player.shuffle());
  }

  clear(actor: Actor, guildId: string): PlayerResult {
    return this.run(actor, guildId, "queue", (player) => player.clearQueue());
  }

  async search(actor: Actor, guildId: string, query: string, limit: number): PlayerResult<Track[]> {
    const allowed = this.authorize(actor, guildId, "search");
    if (!allowed.ok) return allowed;
    const search = () => this.sources.search(query, limit);
    return ok(await this.failures.watch(guildId, "Search", search));
  }

  /** Songs similar to a track (F21). */
  async related(
    actor: Actor,
    guildId: string,
    track: { source: TrackSource; sourceId: string },
  ): PlayerResult<Track[]> {
    const allowed = this.authorize(actor, guildId, "related");
    if (!allowed.ok) return allowed;
    return ok(await this.sources.related(track));
  }

  /** What a URL query points at, without any I/O (Discord asks about playlists before resolving). */
  inspectQuery(query: string): UrlShape | null {
    return this.sources.inspectUrl(query);
  }

  getSnapshot(guildId: string): PlayerSnapshot {
    return this.players.snapshot(guildId);
  }

  private async run<T>(
    actor: Actor,
    guildId: string,
    action: PlayerAction,
    operation: (player: GuildPlayer) => PlayerResult<T>,
  ): PlayerResult<T> {
    const target = this.target(actor, guildId, action);
    if (!target.ok) return target;
    return operation(target.value.player);
  }

  private target(
    actor: Actor,
    guildId: string,
    action: PlayerAction,
  ): Result<{ guild: Guild; player: GuildPlayer }, PlayerError> {
    const allowed = this.authorize(actor, guildId, action);
    if (!allowed.ok) return allowed;
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return err(playerError("not_in_guild"));
    return ok({ guild, player: this.players.getOrCreate(guild) });
  }

  private pickVoiceChannel(
    guild: Guild,
    actor: Actor,
    player: GuildPlayer,
    explicitId: string | undefined,
  ): Result<string, PlayerError> {
    if (explicitId) return this.checkJoinable(guild, explicitId);
    if (player.status !== "idle" && player.voiceChannelId) return ok(player.voiceChannelId);
    const actorChannelId = guild.voiceStates.cache.get(actor.userId)?.channelId;
    if (actorChannelId) return this.checkJoinable(guild, actorChannelId);
    return err(playerError("no_voice_channel"));
  }

  private checkJoinable(guild: Guild, channelId: string): Result<string, PlayerError> {
    const channel = guild.channels.cache.get(channelId);
    if (!channel?.isVoiceBased()) return err(playerError("voice_channel_invalid"));
    if (!canSpeakIn(channel, guild.members.me))
      return err(playerError("missing_voice_permissions"));
    return ok(channel.id);
  }

  private async resolveTracks(
    guildId: string,
    input: PlayInput,
    playlist: PlaylistChoice | undefined,
  ): Promise<Result<readonly Track[], PlayerError>> {
    try {
      if ("track" in input) {
        const { track } = input;
        const lookup = () => this.sources.getTrack(track);
        return ok([await this.failures.watch(guildId, `Track ${track.sourceId}`, lookup)]);
      }
      const resolved = await this.failures.watch(guildId, "Search or link", () =>
        this.sources.resolveQuery(input.query, { playlist }),
      );
      if (!resolved) return err(playerError("no_results"));
      const tracks = resolved.kind === "playlist" ? resolved.tracks : [resolved.track];
      return tracks.length > 0 ? ok(tracks) : err(playerError("no_results"));
    } catch (error) {
      if (error instanceof StreamUnavailableError) {
        this.logger.warn({ reason: error.reason, err: error.message }, "Track lookup failed");
        return err(playerError(error.reason));
      }
      throw error;
    }
  }
}
