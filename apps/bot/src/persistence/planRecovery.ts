import type { NoticeCode, PlayerSnapshot } from "@hovorylka/shared";

/** What the gateway cache says about the snapshot's voice channel right now. */
export interface ChannelState {
  /** It still exists and the bot may connect and speak there. */
  joinable: boolean;
  /** Non-bot members in it. */
  listeners: number;
}

export type RecoveryPlan =
  /** Restore the queue without joining voice, optionally telling the dashboard why. */
  | { kind: "stay-idle"; notice: NoticeCode | null }
  /** Rejoin, then start the queue (`play`), start it paused, or just sit there (`null`). */
  | { kind: "rejoin"; channelId: string; start: "play" | "paused" | null };

/** Decides how one persisted player comes back after a restart. */
export function planRecovery(snapshot: PlayerSnapshot, channel: ChannelState): RecoveryPlan {
  if (snapshot.status === "idle" || !snapshot.voiceChannelId) {
    return { kind: "stay-idle", notice: null };
  }
  if (!channel.joinable) return { kind: "stay-idle", notice: "rejoin_failed" };
  // Same outcome as the alone timeout: nobody to play for, so keep the queue and stay out.
  if (channel.listeners === 0) return { kind: "stay-idle", notice: "left_alone" };

  const channelId = snapshot.voiceChannelId;
  if (!snapshot.current) return { kind: "rejoin", channelId, start: null };
  // Paused for being alone, and now someone is there: the alone rule would resume it anyway.
  const paused = snapshot.status === "paused" && snapshot.pausedReason === "user";
  return { kind: "rejoin", channelId, start: paused ? "paused" : "play" };
}
