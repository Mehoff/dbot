import type { Actor } from "@hovorylka/shared";
import type { Track } from "../music/Track.ts";

export interface QueueItem {
  /** uuid v7. Stable across edits: the dashboard targets items by id, since indexes go stale. */
  readonly id: string;
  readonly track: Track;
  readonly requestedBy: Actor;
  /** Epoch ms. */
  readonly addedAt: number;
}

export type EnqueuePosition = "end" | "next";

/** The upcoming tracks of one guild. Pure data structure, no I/O. */
export class TrackQueue {
  private items: QueueItem[] = [];

  constructor(readonly maxSize: number) {}

  get size(): number {
    return this.items.length;
  }

  /** Live tracks count as 0. */
  get totalDurationMs(): number {
    return this.items.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);
  }

  list(): QueueItem[] {
    return [...this.items];
  }

  /** Adds as many items as fit under `maxSize`, keeping their order. Returns the ones added. */
  enqueue(items: readonly QueueItem[], position: EnqueuePosition = "end"): QueueItem[] {
    const added = items.slice(0, Math.max(0, this.maxSize - this.items.length));
    if (position === "next") {
      this.items.unshift(...added);
    } else {
      this.items.push(...added);
    }
    return added;
  }

  dequeue(): QueueItem | undefined {
    return this.items.shift();
  }

  remove(itemId: string): boolean {
    const index = this.indexOf(itemId);
    if (index === -1) return false;
    this.items.splice(index, 1);
    return true;
  }

  /** Moves the item so it ends up at `toIndex` (clamped to the queue). */
  move(itemId: string, toIndex: number): boolean {
    const index = this.indexOf(itemId);
    const item = this.items[index];
    if (!item) return false;
    this.items.splice(index, 1);
    const target = Math.max(0, Math.min(this.items.length, Math.trunc(toIndex)));
    this.items.splice(target, 0, item);
    return true;
  }

  /** Fisher–Yates. `random` returns [0, 1), like Math.random. */
  shuffle(random: () => number): void {
    const items = this.items;
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      // Both indexes are within 0..i, so the casts only drop noUncheckedIndexedAccess's undefined.
      [items[i], items[j]] = [items[j] as QueueItem, items[i] as QueueItem];
    }
  }

  clear(): void {
    this.items = [];
  }

  private indexOf(itemId: string): number {
    return this.items.findIndex((item) => item.id === itemId);
  }
}
