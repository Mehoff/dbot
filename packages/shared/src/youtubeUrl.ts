/** What a YouTube URL points at: one video, a video inside a playlist, or a whole playlist. */
export const URL_SHAPES = ["track", "track_in_playlist", "playlist"] as const;
export type UrlShape = (typeof URL_SHAPES)[number];

export type YouTubeUrl =
  | { kind: "track"; videoId: string; playlistId?: string }
  | { kind: "playlist"; playlistId: string };

const VIDEO_ID = /^[\w-]{11}$/;
const PLAYLIST_ID = /^[\w-]{2,}$/;
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
/** Paths whose next segment is the video id. */
const ID_PATHS = new Set(["shorts", "live", "embed", "v"]);

/**
 * Parses every YouTube / YouTube Music URL shape we accept. Returns null for anything else,
 * including free-text queries, which then go to search.
 */
export function parseYouTubeUrl(input: string): YouTubeUrl | null {
  const url = toUrl(input.trim());
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  const list = validPlaylistId(url.searchParams.get("list"));

  if (host === "youtu.be") {
    const videoId = url.pathname.slice(1).split("/")[0] ?? "";
    return VIDEO_ID.test(videoId) ? track(videoId, list) : null;
  }
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const [first, second] = url.pathname.split("/").filter(Boolean);
  if (first === "watch") {
    const videoId = url.searchParams.get("v") ?? "";
    if (VIDEO_ID.test(videoId)) return track(videoId, list);
    return list ? { kind: "playlist", playlistId: list } : null;
  }
  if (first === "playlist") {
    return list ? { kind: "playlist", playlistId: list } : null;
  }
  if (first && ID_PATHS.has(first) && second && VIDEO_ID.test(second)) {
    return track(second, list);
  }
  return null;
}

function track(videoId: string, playlistId: string | undefined): YouTubeUrl {
  return playlistId ? { kind: "track", videoId, playlistId } : { kind: "track", videoId };
}

function validPlaylistId(id: string | null): string | undefined {
  return id && PLAYLIST_ID.test(id) ? id : undefined;
}

function toUrl(input: string): URL | null {
  if (/\s/.test(input)) return null;
  const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * Pure on purpose: the bot (resolving) and the board (asking "whole playlist?" before sending, F10)
 * classify links the same way.
 */
/** What a YouTube URL points at, or null if it isn't one. */
export function youTubeUrlShape(input: string): UrlShape | null {
  const parsed = parseYouTubeUrl(input);
  if (!parsed) return null;
  if (parsed.kind === "playlist") return "playlist";
  return parsed.playlistId ? "track_in_playlist" : "track";
}
