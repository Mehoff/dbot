import type { QueueItemDto, TrackDto } from "@hovorylka/shared";

export const DISC_PHASES = ["entering", "on", "leaving"] as const;
export type DiscPhase = (typeof DISC_PHASES)[number];

/** A record on (or moving on/off) the platter. Keyed by the queue item id, not the track. */
export interface Disc {
  id: string;
  track: TrackDto;
  phase: DiscPhase;
  /** Entering after another disc was taken off: waits for it to clear the platter. */
  delayed: boolean;
}

/** On first render the current record is already on the platter: no animation on page load. */
export function initialDiscs(current: QueueItemDto | null): Disc[] {
  return current ? [{ id: current.id, track: current.track, phase: "on", delayed: false }] : [];
}

/**
 * The current item changed: every other record is taken off, and the new one (if any) is put on.
 * Switching back to a record that is still sliding off puts it on again instead of doubling it.
 */
export function swapDiscs(discs: Disc[], current: QueueItemDto | null): Disc[] {
  const kept: Disc[] = discs
    .filter((disc) => disc.id !== current?.id)
    .map((disc) => (disc.phase === "leaving" ? disc : { ...disc, phase: "leaving" }));
  if (!current) return kept;
  const present = discs.find((disc) => disc.id === current.id);
  if (present && present.phase !== "leaving") return [...kept, present];
  return [
    ...kept,
    { id: current.id, track: current.track, phase: "entering", delayed: kept.length > 0 },
  ];
}

/** A disc's animation finished: a record that left is gone, one that entered is on. */
export function settleDisc(discs: Disc[], id: string): Disc[] {
  return discs.flatMap((disc) => {
    if (disc.id !== id) return [disc];
    if (disc.phase === "leaving") return [];
    return [{ ...disc, phase: "on" as const }];
  });
}

/** Parked beside the platter. */
export const ARM_REST_DEG = 6;
/** The stylus on the outer groove, and next to the label at the end of the track: never over the cover. */
const ARM_START_DEG = 37.5;
const ARM_END_DEG = 44.5;
/** Live streams have no end: park the stylus on the first third of the record. */
const LIVE_PROGRESS = 0.3;

/** Tonearm angle (clockwise from straight down): it tracks inward as the song plays. */
export function tonearmAngle(onRecord: boolean, progress: number | null): number {
  if (!onRecord) return ARM_REST_DEG;
  const clamped = Math.min(1, Math.max(0, progress ?? LIVE_PROGRESS));
  return ARM_START_DEG + (ARM_END_DEG - ARM_START_DEG) * clamped;
}
