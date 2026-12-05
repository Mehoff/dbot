import type { GuildMeta, LoopMode, PlayerSnapshot, QueueItemDto } from "@hovorylka/shared";
import type { StreamEvent } from "./streamEvents";

/** The player page's cached state (`["player", guildId]` in TanStack Query). */
export interface PlayerView {
  snapshot: PlayerSnapshot | null;
  meta: GuildMeta | null;
  botOnline: boolean;
  /** serverNow − clientNow at the last `hello`: corrects the position ticker for clock skew. */
  clockOffsetMs: number;
}

export const playerQueryKey = (guildId: string) => ["player", guildId] as const;

/**
 * Newer by version, or by time: a guild that was idle and empty comes back at version 0 after a
 * bot restart, and must not be ignored forever.
 */
export function isNewer(next: PlayerSnapshot, current: PlayerSnapshot | null): boolean {
  if (!current) return true;
  return next.version > current.version || next.updatedAt > current.updatedAt;
}

/** Applies one SSE event. `hello` always replaces (it's a fresh read after (re)connecting). */
export function applyStreamEvent(
  view: PlayerView,
  event: StreamEvent,
  clientNow: number,
): PlayerView {
  switch (event.type) {
    case "hello":
      return {
        snapshot: event.snapshot,
        meta: event.meta,
        botOnline: event.botOnline,
        clockOffsetMs: event.serverNow - clientNow,
      };
    case "snapshot":
      return isNewer(event.snapshot, view.snapshot) ? { ...view, snapshot: event.snapshot } : view;
    case "meta":
      return { ...view, meta: event.meta };
    case "status":
      return { ...view, botOnline: event.botOnline };
    case "notice":
      return view;
  }
}

/** Where playback is at `serverNow`: interpolated while playing, clamped to the track's length. */
export function positionAt(snapshot: PlayerSnapshot, serverNow: number): number {
  const base = snapshot.positionMs;
  const elapsed =
    snapshot.status === "playing" ? Math.max(0, serverNow - snapshot.positionUpdatedAt) : 0;
  const duration = snapshot.current?.track.durationMs;
  const position = base + elapsed;
  return duration == null ? position : Math.min(position, duration);
}

/** Optimistic `queueMove`: same rule as the bot (index in the queue after removing the item). */
export function moveItem(queue: QueueItemDto[], itemId: string, toIndex: number): QueueItemDto[] {
  const from = queue.findIndex((item) => item.id === itemId);
  const item = queue[from];
  if (!item) return queue;
  const rest = queue.filter((_, i) => i !== from);
  const index = Math.max(0, Math.min(toIndex, rest.length));
  return [...rest.slice(0, index), item, ...rest.slice(index)];
}

/** The loop button's cycle (F10): off → queue → track → off. */
export function nextLoopMode(mode: LoopMode): LoopMode {
  return mode === "off" ? "queue" : mode === "queue" ? "track" : "off";
}

/** In voice (so play/add don't need the channel picker). */
export function isInVoice(snapshot: PlayerSnapshot | null): boolean {
  return snapshot !== null && snapshot.status !== "idle" && snapshot.voiceChannelId !== null;
}

export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}
