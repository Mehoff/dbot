/**
 * youtubei.js node → Track. The `*Like` interfaces list only the fields we read, so mapping can
 * be tested against recorded fixtures without the (huge, class-based) youtubei.js types.
 */
import type { Track } from "../../Track.ts";
import { watchUrl } from "../../watchUrl.ts";

export interface ThumbnailLike {
  url: string;
  width?: number;
  height?: number;
}

/** A `MusicResponsiveListItem` from YouTube Music search or playlist pages. */
export interface ListItemLike {
  id?: string;
  item_type?: string;
  title?: string;
  artists?: { name: string }[];
  authors?: { name: string }[];
  author?: { name: string };
  album?: { name?: string };
  duration?: { seconds?: number };
  thumbnail?: { contents?: ThumbnailLike[] };
  badges?: unknown[];
}

/** A `PlaylistPanelVideo` from `music.getUpNext`, or a wrapper around one. */
export interface RadioItemLike {
  primary?: RadioItemLike | null;
  video_id?: string;
  /** youtubei.js `Text`. */
  title?: { toString(): string };
  artists?: { name: string }[];
  author?: string;
  album?: { name?: string };
  duration?: { seconds?: number };
  thumbnail?: ThumbnailLike[];
}

/** `VideoInfo.basic_info` from `getBasicInfo`. */
export interface BasicInfoLike {
  id?: string;
  title?: string;
  author?: string;
  duration?: number;
  is_live?: boolean;
  thumbnail?: ThumbnailLike[];
}

const PLAYABLE_ITEM_TYPES = new Set(["song", "video", undefined]);

export function trackFromListItem(item: ListItemLike): Track | null {
  if (!item.id || !item.title || !PLAYABLE_ITEM_TYPES.has(item.item_type)) return null;
  const isLive = hasLiveBadge(item.badges);
  const artists = (item.artists ?? item.authors ?? (item.author ? [item.author] : [])).map((a) =>
    cleanArtist(a.name),
  );
  const seconds = item.duration?.seconds;
  return {
    source: "youtube",
    sourceId: item.id,
    title: item.title,
    artists: artists.filter(Boolean),
    ...(item.album?.name ? { album: item.album.name } : {}),
    durationMs: isLive || seconds === undefined ? null : seconds * 1000,
    ...artwork(item.thumbnail?.contents),
    url: watchUrl(item.id),
    isLive,
  };
}

/** A live stream in a radio has no badge, but its "duration" is its uptime: days or years. */
const MAX_RADIO_ITEM_SECONDS = 24 * 60 * 60;

/** Null for live streams and for nodes that aren't tracks. */
export function trackFromRadioItem(item: RadioItemLike): Track | null {
  if (item.primary) return trackFromRadioItem(item.primary);
  const title = item.title?.toString();
  const seconds = item.duration?.seconds;
  if (!item.video_id || !title || !seconds || seconds > MAX_RADIO_ITEM_SECONDS) return null;
  const artists = item.artists?.map((artist) => artist.name) ?? (item.author ? [item.author] : []);
  return {
    source: "youtube",
    sourceId: item.video_id,
    title,
    artists: artists.map(cleanArtist).filter(Boolean),
    ...(item.album?.name ? { album: item.album.name } : {}),
    durationMs: seconds * 1000,
    ...artwork(item.thumbnail),
    url: watchUrl(item.video_id),
    isLive: false,
  };
}

export function trackFromBasicInfo(info: BasicInfoLike, videoId: string): Track {
  const isLive = info.is_live ?? false;
  return {
    source: "youtube",
    sourceId: info.id ?? videoId,
    title: info.title ?? "Unknown title",
    artists: info.author ? [cleanArtist(info.author)] : [],
    durationMs: isLive || !info.duration ? null : info.duration * 1000,
    ...artwork(info.thumbnail),
    url: watchUrl(info.id ?? videoId),
    isLive,
  };
}

/** "Rick Astley - Topic" (auto-generated music channels) → "Rick Astley". */
function cleanArtist(name: string): string {
  return name.replace(/\s+-\s+Topic$/i, "").trim();
}

function hasLiveBadge(badges: unknown[] | undefined): boolean {
  return (badges ?? []).some((badge) => {
    if (!badge || typeof badge !== "object") return false;
    const { text, label } = badge as { text?: unknown; label?: unknown };
    return [text, label].some((value) => typeof value === "string" && /^live$/i.test(value));
  });
}

/** Largest thumbnail. YouTube Music artwork URLs are resized server-side, so ask for 544px. */
function artwork(thumbnails: ThumbnailLike[] | undefined): { artworkUrl?: string } {
  const best = [...(thumbnails ?? [])].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
  if (!best?.url) return {};
  return { artworkUrl: best.url.replace(/=w\d+-h\d+/, "=w544-h544") };
}
