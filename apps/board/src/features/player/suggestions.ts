import { type PlayerSnapshot, songKey, type TrackDto } from "@hovorylka/shared";

/** Similar songs without the ones already playing or queued. */
export function suggestions(related: TrackDto[], snapshot: PlayerSnapshot): TrackDto[] {
  const present = [snapshot.current, ...snapshot.queue].flatMap((item) =>
    item ? [item.track] : [],
  );
  const ids = new Set(present.map((track) => track.sourceId));
  const names = new Set(present.map(songKey));
  return related.filter((track) => !ids.has(track.sourceId) && !names.has(songKey(track)));
}
