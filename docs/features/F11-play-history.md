# F11: Play history

**Status:** Planned · **Apps:** db, bot, board · **Depends on:** F04, F08 (F10 for the UI tab)

## Goal

Record every track that started playing in each guild, who requested it and how it ended. Show
it in the dashboard with one-click re-queue. This is also the data foundation for later stats/autoplay.

## Locked decisions

- Postgres table owned by `@hovorylka/db`, written **only by the bot** and read by the board.
- One row per playback start. Updated on end with `ended_at` + `end_reason`.
- Writes are fire-and-forget with a small retry. A DB outage must never affect playback.

## Design

### Schema (`packages/db/src/schema/history.ts`)

```ts
play_history (
  id               uuid pk (v7),
  guild_id         text not null,
  source           text not null,          -- 'youtube'
  source_id        text not null,          -- videoId
  title            text not null,
  artists          text[] not null,
  album            text,
  duration_ms      integer,
  artwork_url      text,
  requested_by_id  text not null,          -- Discord user id
  requested_by_name text not null,         -- denormalized display name at the time
  via              text not null,          -- 'discord' | 'dashboard' | 'restore'
  started_at       timestamptz not null default now(),
  ended_at         timestamptz,
  end_reason       text                    -- 'finished' | 'skipped' | 'stopped' | 'error' | 'interrupted'
)
index (guild_id, started_at desc)
index (guild_id, source, source_id)
```

`via` requires the `Actor` (or the command metadata) to carry the origin. Add `origin: "discord" | "dashboard"` to `QueueItem.requestedBy` context in F04/F06 if it isn't there yet.

### Bot

- `PlayHistoryRepository` (Drizzle on `bun-sql`): `recordStart(guildId, item, via) → id`, `recordEnd(id, reason)`.
- `PlayHistoryRecorder`: subscribes to `trackStarted`/`trackEnded` on all players, keeps `Map<guildId, historyRowId>`.
  On startup, close rows left open by a crash: `UPDATE ... SET end_reason='interrupted', ended_at=now() WHERE ended_at IS NULL`.
  Restored playback (F05) creates a new row with `via='restore'`.

### Board

- `HistoryService.list(guildId, { cursor, limit = 50 })`: keyset pagination on `(started_at, id)`.
- Route `/guilds/[guildId]/history` (also embedded as the **History** tab in F10): table/list with artwork, title, artists,
  requester avatar/name, relative time, end reason chip, and a **Re-queue** button (sends `play { track: { source, sourceId } }`).
- Infinite scroll with TanStack `useInfiniteQuery`. Access is guarded by `assertCanControl`.

## Implementation steps

1. Schema + migration.
2. Bot repository + recorder + crash cleanup + wiring.
3. Board service, server action/route for pages, the History tab UI.

## Acceptance criteria

- Playing, skipping and stopping 3 tracks produces 3 rows with the correct reasons and requesters, for the right guild.
- Stopping Postgres while playing: music continues, errors are logged (rate-limited), and rows resume once the DB is back.
- The History tab paginates past 50 rows and Re-queue adds the exact track.

## Testing

Repository against a real Postgres (compose) in an integration test, and the recorder logic with a fake repository.

## Risks & gotchas

- Don't log every failed insert at error level in a loop. Rate-limit DB outage logs.

## Open questions

- Retention: keep forever (default) or prune after N days?
