import { songKey } from "@hovorylka/shared";
import type { Logger } from "../core/Logger.ts";
import type { BotEvent } from "../events-log/BotEventRepository.ts";
import { toStreamUnavailable } from "../music/streams/StreamResolver.ts";
import { formatTrack, type Track } from "../music/Track.ts";
import type { GuildPlayer } from "./GuildPlayer.ts";
import type { QueueItem } from "./TrackQueue.ts";

/** Songs like the given one, best first (`MusicSourceRegistry.related`). */
export type RelatedLookup = (track: Track) => Promise<Track[]>;

const RECENT_TRACKS = 100;

interface Watch {
  player: GuildPlayer;
  /** The song whose radio is playing: the last one a person picked. */
  seed: Track | null;
  /** Newest last. Never picked again while in here. */
  recent: Track[];
}

/** F22: when a guild's queue runs out with autoplay on, continues with a similar song. */
export class Autoplay {
  constructor(
    private readonly related: RelatedLookup,
    private readonly record: (event: BotEvent) => void,
    private readonly logger: Logger,
  ) {}

  watch(player: GuildPlayer): void {
    const watch: Watch = { player, seed: null, recent: [] };
    player.on("trackStarted", (item) => remember(watch, item.track));
    player.on("queueEnded", (item) => {
      this.continue(watch, item).catch((error: unknown) => {
        this.logger.warn({ err: error, guildId: player.guildId }, "Autoplay found no next song");
        const { reason, message } = toStreamUnavailable(error);
        this.recordEnd(player.guildId, item.track, "warn", reason, message);
      });
    });
  }

  private async continue(watch: Watch, ended: QueueItem): Promise<void> {
    const { player } = watch;
    // After a restart the seed is unknown: the song that was playing takes its place.
    if (ended.requestedBy.origin !== "autoplay" || !watch.seed) watch.seed = ended.track;
    // It may have failed before it ever started.
    remember(watch, ended.track);

    let next = await this.pick(watch, watch.seed);
    if (!next && watch.seed.sourceId !== ended.track.sourceId) {
      watch.seed = ended.track;
      next = await this.pick(watch, ended.track);
    }
    const log = this.logger.child({ guildId: player.guildId });
    if (!next) {
      log.info({ seed: formatTrack(watch.seed) }, "Autoplay has nothing similar to play");
      this.recordEnd(player.guildId, ended.track, "info", "nothing_similar", null);
      return;
    }
    if (await player.continueWith(next, ended)) {
      log.info({ track: formatTrack(next), seed: formatTrack(watch.seed) }, "Autoplay continues");
    }
  }

  private recordEnd(
    guildId: string,
    track: Track,
    level: BotEvent["level"],
    code: string,
    message: string | null,
  ): void {
    this.record({ guildId, type: "autoplay_ended", level, code, message, track });
  }

  private async pick(watch: Watch, seed: Track): Promise<Track | undefined> {
    // YouTube's suggestions for a live stream are close to random.
    if (seed.isLive) return undefined;
    const related = await this.related(seed);
    const ids = new Set(watch.recent.map((track) => track.sourceId));
    const songs = new Set(watch.recent.map(songKey));
    return related.find((track) => !ids.has(track.sourceId) && !songs.has(songKey(track)));
  }
}

function remember(watch: Watch, track: Track): void {
  watch.recent = [
    ...watch.recent.filter((other) => other.sourceId !== track.sourceId),
    track,
  ].slice(-RECENT_TRACKS);
}
