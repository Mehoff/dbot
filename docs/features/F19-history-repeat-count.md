# F19: Repeats count in play history

**Status:** Implemented (live check pending) · **Apps:** db, bot, shared, board · **Depends on:** F11

## Goal

With `loop=track`, every replay of the song used to add a new history row, so one song on repeat
filled the History tab with copies. Now a track that plays again back to back stays **one row** with
a play count ("×5"), until something else plays.

## Locked decisions

- A repeat means **the same queue item** (same `QueueItem.id`) starting again right after it
  **finished**. That covers `loop=track`, and `loop=queue` with one item in the queue.
- Not a repeat: the same song queued again (a new item), a replay after a skip/stop/error, a
  different track in between, or a restart (the restored track gets its own `restore` row, as in F11).
- `play_count integer not null default 1` on `play_history`. Existing rows read as 1.
- `started_at` stays the **first** play (the row keeps its place in the list). `ended_at` /
  `end_reason` describe the **latest** play: a repeat reopens the row (both back to null, shown as
  "Playing"), and the next end closes it again.

## Design

- **db:** column `play_count` (migration `0003_history_play_count`).
- **bot:** `PlayHistoryStore.repeat(id)`: `play_count + 1`, `ended_at = null`, `end_reason = null`.
  `PlayHistoryRecorder` remembers per guild the row whose track just finished. When the next start is
  the same item (and not a restore), it reopens that row and calls `repeat` instead of inserting.
  The writes of one row are chained, so a repeat never lands before the finish it follows. A row
  whose insert failed stays skipped, as in F11.
- **shared:** `PlayerSnapshot.currentStartedAt` (epoch ms the current item last started, null while
  resolving; defaults to null so stored snapshots still parse). A repeat keeps `current.id`, so the
  board can't tell from the id alone that a new play started.
- **board:** `HistoryEntry.playCount`. The History tab refetches on `current.id` + `currentStartedAt`
  (it used to wait for a new item), and shows a `×N` chip when the count is above 1.

## Implementation steps

1. [x] Schema + migration.
2. [x] Repository `repeat`, recorder merge logic, tests.
3. [x] Snapshot `currentStartedAt` (shared + `GuildPlayer`).
4. [x] Board: `playCount` in the entry, refetch key, `×N` chip.

## Acceptance criteria

- `loop=track` on one song, let it play 3 times, then skip: the History tab shows one row, `×3`,
  "Skipped". The count goes up live while it repeats.
- The same song added twice to the queue (without loop) still shows two rows.
- Song A on repeat, then song B, then A again: three rows.
- Restarting the bot while a song repeats: the old row is closed as `interrupted`, the resumed play
  starts a new `restore` row.

## Testing

Recorder merge/no-merge cases with the fake store, `repeat` in the Postgres repository test (runs with
`TEST_DATABASE_URL`), `currentStartedAt` on a `loop=track` repeat in `GuildPlayer`, and the snapshot
schema reading old snapshots.

## Risks & gotchas

- Durations: a merged row has no per-play times. If stats need them later, add a separate plays table
  instead of splitting rows.
