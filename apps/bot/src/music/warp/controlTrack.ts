import type { Track } from "../Track.ts";

/**
 * Tells a blocked address from a single problematic video. Available everywhere, never removed, and
 * it was bot-checked together with everything else when the WARP address was blocked (2026-12-20).
 */
export const WARP_CONTROL_TRACK: Track = {
  source: "youtube",
  sourceId: "lYBUbBu4W08",
  title: "Never Gonna Give You Up",
  artists: ["Rick Astley"],
  durationMs: 214_000,
  url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
  isLive: false,
};
