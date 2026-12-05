import { describe, expect, test } from "bun:test";
import type { PlayerSnapshot, PlayerStatus } from "@hovorylka/shared";
import { idleSnapshot } from "../player/GuildPlayer.ts";
import { type ChannelState, planRecovery, type RecoveryPlan } from "./planRecovery.ts";

const GUILD_ID = "876543210987654321";
const CHANNEL_ID = "111111111111111111";

const current: PlayerSnapshot["current"] = {
  id: "0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  track: {
    source: "youtube",
    sourceId: "abc",
    title: "abc",
    artists: [],
    durationMs: 60_000,
    url: "https://music.youtube.com/watch?v=abc",
    isLive: false,
  },
  requestedBy: { userId: "123456789012345678", displayName: "Illia" },
  addedAt: 1_000,
};

function snapshot(status: PlayerStatus, overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  const playing = status === "playing" || status === "paused";
  return {
    ...idleSnapshot(GUILD_ID, 50, 1_000),
    status,
    voiceChannelId: status === "idle" ? null : CHANNEL_ID,
    current: playing ? current : null,
    pausedReason: status === "paused" ? "user" : null,
    ...overrides,
  };
}

const present: ChannelState = { joinable: true, listeners: 2 };
const empty: ChannelState = { joinable: true, listeners: 0 };
const gone: ChannelState = { joinable: false, listeners: 0 };

const rejoin = (start: "play" | "paused" | null): RecoveryPlan => ({
  kind: "rejoin",
  channelId: CHANNEL_ID,
  start,
});
const stayIdle = (notice: "rejoin_failed" | "left_alone" | null): RecoveryPlan => ({
  kind: "stay-idle",
  notice,
});

describe("planRecovery", () => {
  const cases: [string, PlayerSnapshot, ChannelState, RecoveryPlan][] = [
    ["playing, listeners present", snapshot("playing"), present, rejoin("play")],
    ["paused by a user, listeners present", snapshot("paused"), present, rejoin("paused")],
    [
      "paused for being alone, listeners present",
      snapshot("paused", { pausedReason: "alone" }),
      present,
      rejoin("play"),
    ],
    ["connected with nothing playing", snapshot("connected"), present, rejoin(null)],
    ["connecting", snapshot("connecting"), present, rejoin(null)],
    ["playing, channel gone", snapshot("playing"), gone, stayIdle("rejoin_failed")],
    ["paused, channel gone", snapshot("paused"), gone, stayIdle("rejoin_failed")],
    ["connected, channel gone", snapshot("connected"), gone, stayIdle("rejoin_failed")],
    ["playing, nobody listening", snapshot("playing"), empty, stayIdle("left_alone")],
    ["paused, nobody listening", snapshot("paused"), empty, stayIdle("left_alone")],
    ["idle with a kept queue", snapshot("idle"), present, stayIdle(null)],
    ["idle, channel gone", snapshot("idle"), gone, stayIdle(null)],
  ];

  for (const [name, input, channel, expected] of cases) {
    test(name, () => {
      expect(planRecovery(input, channel)).toEqual(expected);
    });
  }
});
