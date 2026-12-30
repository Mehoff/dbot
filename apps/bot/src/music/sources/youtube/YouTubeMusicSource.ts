import { parseYouTubeUrl, youTubeUrlShape } from "@hovorylka/shared";
import type { Innertube } from "youtubei.js";
import type { Logger } from "../../../core/Logger.ts";
import { classifyUnavailableReason, StreamUnavailableError } from "../../streams/StreamResolver.ts";
import type { ResolvedInput, Track } from "../../Track.ts";
import type { MusicSource, ResolveOptions, UrlShape } from "../MusicSource.ts";
import type { InnertubeProvider } from "./InnertubeProvider.ts";
import {
  type ListItemLike,
  type RadioItemLike,
  trackFromBasicInfo,
  trackFromListItem,
  trackFromRadioItem,
} from "./mapTrack.ts";

/** Metadata lookups use a client that needs no PO token and returns basic info for most videos. */
const METADATA_CLIENT = "ANDROID_VR";

/** What youtubei.js throws when a video has no radio. */
const NO_RADIO_MESSAGE = "Automix item not found";

export class YouTubeMusicSource implements MusicSource {
  readonly id = "youtube" as const;

  constructor(
    private readonly innertube: InnertubeProvider,
    private readonly maxPlaylistTracks: number,
    private readonly logger: Logger,
  ) {}

  inspectUrl(input: string): UrlShape | null {
    return youTubeUrlShape(input);
  }

  async resolve(input: string, options: ResolveOptions = {}): Promise<ResolvedInput> {
    const parsed = parseYouTubeUrl(input);
    if (!parsed) throw new Error(`Not a YouTube URL: ${input}`);
    if (parsed.kind === "playlist") {
      if (options.playlist !== "single") return this.getPlaylist(parsed.playlistId);
      // "Just this video" on a bare playlist link: its first track.
      // An empty list goes back as it is: the controller reports "nothing found".
      const list = await this.getPlaylist(parsed.playlistId, 1);
      const [first] = list.tracks;
      return first ? { kind: "track", track: first } : list;
    }
    if (parsed.playlistId && options.playlist === "all") return this.getPlaylist(parsed.playlistId);
    return { kind: "track", track: await this.getTrack(parsed.videoId) };
  }

  /** Songs first (clean metadata: artists, album). Falls back to videos if there are none. */
  async search(query: string, limit: number): Promise<Track[]> {
    return this.withSession(async (yt) => {
      const songs = await yt.music.search(query, { type: "song" });
      const songTracks = this.mapItems(songs.songs?.contents, limit);
      if (songTracks.length > 0) return songTracks;
      const videos = await yt.music.search(query, { type: "video" });
      return this.mapItems(videos.videos?.contents, limit);
    });
  }

  async getTrack(videoId: string): Promise<Track> {
    return this.withSession(async (yt) => {
      try {
        const info = await yt.getBasicInfo(videoId, { client: METADATA_CLIENT });
        const status = info.playability_status;
        if (status && status.status !== "OK") {
          // Not fatal: another client or yt-dlp may still play it. A bot check shows up here first.
          const message = status.reason || status.status;
          this.logger.warn(
            { sourceId: videoId, reason: classifyUnavailableReason(message), err: message },
            "Track metadata is restricted",
          );
        }
        return trackFromBasicInfo(info.basic_info, videoId);
      } catch (error) {
        // youtubei.js throws for removed/unavailable videos instead of returning a status.
        const message = error instanceof Error ? error.message : String(error);
        throw new StreamUnavailableError(classifyUnavailableReason(message), message, {
          cause: error,
        });
      }
    }, false);
  }

  /** The track's radio, up to 50 songs. `getRelated` has no durations, so it isn't used. */
  async related(sourceId: string): Promise<Track[]> {
    // No retry with a fresh session: this is an extra, and resetting would disturb playback.
    return this.withSession(async (yt) => {
      try {
        const radio = await yt.music.getUpNext(sourceId);
        return radio.contents.flatMap((item) => {
          const track = trackFromRadioItem(item as RadioItemLike); // Every field is optional.
          return track && track.sourceId !== sourceId ? [track] : [];
        });
      } catch (error) {
        if (error instanceof Error && error.message === NO_RADIO_MESSAGE) return [];
        throw error;
      }
    }, false);
  }

  private async getPlaylist(
    playlistId: string,
    limit = this.maxPlaylistTracks,
  ): Promise<Extract<ResolvedInput, { kind: "playlist" }>> {
    return this.withSession(async (yt) => {
      let page = await yt.music.getPlaylist(playlistId);
      const name = page.header && "title" in page.header ? String(page.header.title) : "Playlist";
      const tracks: Track[] = this.mapItems(page.items, limit);
      while (tracks.length < limit && page.has_continuation) {
        page = await page.getContinuation();
        tracks.push(...this.mapItems(page.items, limit - tracks.length));
      }
      return {
        kind: "playlist",
        name,
        tracks,
        truncated: tracks.length >= limit && page.has_continuation,
      };
    });
  }

  private mapItems(items: Iterable<unknown> | undefined, limit: number): Track[] {
    const tracks: Track[] = [];
    for (const item of items ?? []) {
      const track = trackFromListItem(item as ListItemLike);
      if (track) tracks.push(track);
      if (tracks.length >= limit) break;
    }
    return tracks;
  }

  /** Runs `fn`; on an unexpected error, retries once with a fresh session. */
  private async withSession<T>(fn: (yt: Innertube) => Promise<T>, retry = true): Promise<T> {
    try {
      return await fn(await this.innertube.get());
    } catch (error) {
      if (!retry || error instanceof StreamUnavailableError) throw error;
      this.logger.warn({ err: error }, "youtubei.js call failed, retrying with a fresh session");
      this.innertube.reset();
      return fn(await this.innertube.get());
    }
  }
}
