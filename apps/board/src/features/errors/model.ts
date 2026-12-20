import type { BotEventLevel, BotEventType } from "@hovorylka/db";
import { PLAYER_ERROR_MESSAGES } from "@hovorylka/shared";

export interface ErrorEntry {
  id: string;
  type: BotEventType;
  level: BotEventLevel;
  code: string | null;
  /** Technical text, already sanitized by the bot. */
  message: string | null;
  track: { source: string; sourceId: string; title: string } | null;
  /** Concerns every guild, not just this one (WARP resets). */
  everyGuild: boolean;
  createdAt: number;
}

export interface ErrorPage {
  entries: ErrorEntry[];
  /** Pass back for the next (older) page; null at the end. */
  nextCursor: string | null;
}

export const EVENT_TYPE_LABELS: Record<BotEventType, string> = {
  track_failed: "Track failed",
  playback_stopped: "Playback stopped",
  voice_failed: "Voice connection failed",
  warp_reset: "YouTube connection reset",
};

/** The user-facing sentence for an entry. Codes from another bot version fall back to the type. */
export function describeEntry({ type, code }: Pick<ErrorEntry, "type" | "code">): string {
  const messages: Record<string, string> = PLAYER_ERROR_MESSAGES;
  return (code && Object.hasOwn(messages, code) && messages[code]) || EVENT_TYPE_LABELS[type];
}
