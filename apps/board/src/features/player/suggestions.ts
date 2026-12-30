import type { PlayerSnapshot, TrackDto } from "@hovorylka/shared";

/** YouTube has a song and its video under different ids, so the name counts too. */
const nameOf = (track: TrackDto) =>
  `${track.title}\0${track.artists[0] ?? ""}`.trim().toLowerCase();

/** Similar songs without the ones already playing or queued. */
export function suggestions(related: TrackDto[], snapshot: PlayerSnapshot): TrackDto[] {
  const present = [snapshot.current, ...snapshot.queue].flatMap((item) =>
    item ? [item.track] : [],
  );
  const ids = new Set(present.map((track) => track.sourceId));
  const names = new Set(present.map(nameOf));
  return related.filter((track) => !ids.has(track.sourceId) && !names.has(nameOf(track)));
}
