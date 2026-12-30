import type { PlayerSnapshot, QueueItemDto } from "../player.ts";

export const GUILD_ID = "876543210987654321";
export const actor = { userId: "123456789012345678", displayName: "Illia" };

export const item: QueueItemDto = {
  id: "0192f3a4-5b6c-7d8e-9f01-23456789abcd",
  track: {
    source: "youtube",
    sourceId: "lYBUbBu4W08",
    title: "Never Gonna Give You Up",
    artists: ["Rick Astley"],
    durationMs: 213_000,
    url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
    isLive: false,
  },
  requestedBy: actor,
  addedAt: 1_761_000_000_000,
};

export const snapshot: PlayerSnapshot = {
  v: 1,
  guildId: GUILD_ID,
  version: 3,
  updatedAt: 1_761_000_001_000,
  status: "playing",
  voiceChannelId: "111111111111111111",
  textChannelId: null,
  current: item,
  currentStartedAt: 1_761_000_000_900,
  positionMs: 12_345,
  positionUpdatedAt: 1_761_000_001_000,
  queue: [],
  resumeAtMs: null,
  loop: "off",
  autoplay: false,
  volume: 50,
  pausedReason: null,
  lastError: { code: "age_restricted", message: "x", at: 1_761_000_000_500 },
};
