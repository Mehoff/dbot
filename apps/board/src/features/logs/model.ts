import type { BotEventLevel, BotEventType, WarpResetOutcome } from "@hovorylka/db";
import { PLAYER_ERROR_MESSAGES } from "@hovorylka/shared";

export interface LogEntry {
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

export interface LogPage {
  entries: LogEntry[];
  /** Pass back for the next (older) page; null at the end. */
  nextCursor: string | null;
}

export const EVENT_TYPE_LABELS: Record<BotEventType, string> = {
  track_failed: "Track failed",
  playback_stopped: "Playback stopped",
  voice_failed: "Voice connection failed",
  voice_left: "Left voice",
  stream_interrupted: "Audio stream broke off",
  stream_fallback: "Backup audio source used",
  youtube_failed: "YouTube request failed",
  warp_reset: "YouTube connection reset",
  autoplay_ended: "Autoplay ended",
  bot_started: "Bot started",
};

const WARP_MESSAGES: Record<WarpResetOutcome, string> = {
  ok: "YouTube was reached through a new address.",
  still_blocked: "YouTube also blocks the new addresses. The bot will try again later.",
  failed: "Getting a new address didn't work. The bot will try again later.",
  postponed: "YouTube blocks the bot's address, and it's too soon to get another one.",
};

const LEAVE_MESSAGES: Record<string, string> = {
  user: "Someone asked the bot to leave.",
  idle: "Nothing had been playing for a while.",
  alone: "Nobody was listening.",
  disconnected: "The bot was kicked, the channel was deleted, or the connection was lost.",
};

/** Types whose code has its own texts. The rest use the shared player error texts. */
const CODE_MESSAGES: Partial<Record<BotEventType, Record<string, string>>> = {
  warp_reset: WARP_MESSAGES,
  voice_left: LEAVE_MESSAGES,
  youtube_failed: {
    ...PLAYER_ERROR_MESSAGES,
    unknown: "A search or link lookup didn't work.",
  },
  autoplay_ended: {
    ...PLAYER_ERROR_MESSAGES,
    unknown: "Looking up similar songs didn't work.",
    nothing_similar: "There were no more similar songs to play.",
  },
};

/** Types that mean the same whatever their code is: the reason is in the details. */
const FIXED_MESSAGES: Partial<Record<BotEventType, string>> = {
  stream_interrupted: "The bot tried to continue from the same spot.",
  stream_fallback: "The usual way to get this track's audio failed, but another one worked.",
  bot_started: "The bot was restarted or updated.",
};

/** The page's filter: one type, or everything that isn't just information. */
export const PROBLEMS = "problems";
export type LogFilter = BotEventType | typeof PROBLEMS;

/** The user-facing sentence for an entry. Codes from another bot version fall back to the type. */
export function describeEntry({ type, code }: Pick<LogEntry, "type" | "code">): string {
  const fixed = FIXED_MESSAGES[type];
  if (fixed) return fixed;
  const messages: Record<string, string> = CODE_MESSAGES[type] ?? PLAYER_ERROR_MESSAGES;
  return (code && Object.hasOwn(messages, code) && messages[code]) || EVENT_TYPE_LABELS[type];
}
