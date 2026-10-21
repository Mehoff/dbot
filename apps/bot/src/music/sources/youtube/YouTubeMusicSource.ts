import type { Innertube } from "youtubei.js";
import type { Logger } from "../../../core/Logger.ts";
import { classifyUnavailableReason, StreamUnavailableError } from "../../streams/StreamResolver.ts";
import type { ResolvedInput, Track } from "../../Track.ts";
import type { MusicSource, ResolveOptions } from "../MusicSource.ts";
import type { InnertubeProvider } from "./InnertubeProvider.ts";
import { type ListItemLike, trackFromBasicInfo, trackFromListItem } from "./mapTrack.ts";
import { parseYouTubeUrl } from "./youtubeUrl.ts";

/** Metadata lookups use a client that needs no PO token and returns basic info for most videos. */
const METADATA_CLIENT = "ANDROID_VR";

export class YouTubeMusicSource implements MusicSource {
  readonly id = "youtube" as const;

  constructor(
    private readonly innertube: InnertubeProvider,
    private readonly maxPlaylistTracks: number,
    private readonly logger: Logger,
  ) {}

  canHandle(input: string): boolean {
    return parseYouTubeUrl(input) !== null;
  }

  async resolve(input: string, options: ResolveOptions = {}): Promise<ResolvedInput> {
    const parsed = parseYouTubeUrl(input);
    if (!parsed) throw new Error(`Not a YouTube URL: ${input}`);
    if (parsed.kind === "playlist") return this.getPlaylist(parsed.playlistId);
    if (parsed.playlistId && options.playlist) return this.getPlaylist(parsed.playlistId);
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

  private async getPlaylist(playlistId: string): Promise<ResolvedInput> {
    return this.withSession(async (yt) => {
      let page = await yt.music.getPlaylist(playlistId);
      const name = page.header && "title" in page.header ? String(page.header.title) : "Playlist";
      const tracks: Track[] = this.mapItems(page.items, this.maxPlaylistTracks);
      while (tracks.length < this.maxPlaylistTracks && page.has_continuation) {
        page = await page.getContinuation();
        tracks.push(...this.mapItems(page.items, this.maxPlaylistTracks - tracks.length));
      }
      return {
        kind: "playlist",
        name,
        tracks,
        truncated: tracks.length >= this.maxPlaylistTracks && page.has_continuation,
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
