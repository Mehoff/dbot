# F18: Logs in the dashboard

**Status:** Implemented (live check pending) · **Apps:** db, bot, board · **Depends on:** F08, F10, F11

## Goal

Show in the dashboard why music didn't play, without opening the server's logs. Every guild gets a **Logs** page
with its failed tracks and stopped players, plus WARP resets (F17), which concern every guild.

## Locked decisions

- Stored in Postgres (`bot_events`), written **only by the bot** and read by the board, like `play_history` (F11).
- Only meaningful events, not a copy of pino's output. Full logs stay in Docker (`scripts/dc.sh logs bot`).
- **Every member of a guild sees its errors**, the same rule as for controlling the bot.
- A guild's events are visible only in that guild. Events without a guild (WARP resets) are visible in every guild, without IP addresses.
- Kept for 30 days.
- Fire-and-forget writes: a database outage never affects playback.

## Scope

**In:** the table, the bot's recorder, retention, the Logs page with paging and a type filter.

**Out:** live updates over SSE, alerts, search, export, a page across all guilds.

## Design

### Schema (`packages/db/src/schema/events.ts`)

```ts
bot_events (
  id            uuid pk (v7),
  guild_id      text,                     -- null: concerns every guild
  type          text not null,            -- 'track_failed' | 'playback_stopped' | 'voice_failed' | 'warp_reset'
  level         text not null,            -- 'info' | 'warn' | 'error'
  code          text,                     -- PlayerErrorCode, or the outcome of a WARP reset
  message       text,                     -- technical text, sanitized (see below)
  source        text,
  source_id     text,
  title         text,                     -- the track, when there is one
  details       jsonb,                    -- operator only: never leaves the server (WARP addresses)
  created_at    timestamptz not null default now()
)
index (guild_id, created_at desc, id desc)
index (created_at)                        -- retention
```

`BOT_EVENT_TYPES` and `BOT_EVENT_LEVELS` are exported by `@hovorylka/db`, like `HISTORY_VIA`.

### Bot (`apps/bot/src/events-log/`)

- `BotEventRepository` (Drizzle): `insert(event)`, `deleteOlderThan(date)`.
- `BotEventRecorder`: `attach(player)` for player events and `record(event)` for the rest (F17). Same write policy as
  `PlayHistoryRecorder`: two retries, rate-limited outage log, never throws. Off without `DATABASE_URL`.
- What `GuildPlayer` lacks today:
  - `trackFailed` carries only the `PlayerError`; the resolver's or ffmpeg's own text is dropped in `toPlayerError`. Pass it along.
  - Stopping after `MAX_CONSECUTIVE_ERRORS` and a failed voice connect emit no event. Add them.
- **Sanitizing** happens before the insert: replace URLs and IP addresses with placeholders, cap at 500 characters.
  googlevideo URLs contain the server's address and a signature, and ffmpeg prints them in its errors.
- Retention: delete rows older than 30 days at startup and then once a day.

### Board

- `LogService.list(guildId, { cursor, type, limit = 50 })`: `guild_id = $1 OR guild_id IS NULL`, keyset on
  `(created_at, id)`. It selects columns explicitly, without `details`.
- Server action `loadLogs`, guarded by `assertCanControl` like `loadHistory`.
- **Logs** page at `/guilds/[guildId]/logs`, opened from the icon next to the user menu. The icon shows only inside a server, because
  the logs belong to one. (Until F22 this was an Errors tab on the player page.) A row shows the time, the track, the text from
  `PLAYER_ERROR_MESSAGES` for its code, and the technical message behind a "Details" toggle.

## Implementation steps

1. [x] Schema + migration.
2. [x] `GuildPlayer`: technical text in `trackFailed`, events for a stopped player and a failed voice connect.
3. [x] Repository, recorder, sanitizer, retention, wiring in `buildApp`.
4. [x] Board service, action and page.
5. [x] Update both apps' `CLAUDE.md`.

## As built

- Migration `0002_bot_events`. `GuildPlayer` gained `playbackStopped` and `voiceFailed`, and `trackFailed` carries the technical text.
- Bot: `events-log/` (`BotEventRecorder`, `BotEventRepository`, `sanitizeMessage`). Board: `LogService`, `loadLogs`, `features/logs/`.
- The page refetches every 15 seconds while it's visible. That also brings in WARP resets, which no snapshot reports.
- Paging reuses the history cursor and a "Load more" button.

## Acceptance criteria

- A track that can't be played appears in that guild's Logs page with its title, reason and technical text.
- Three failed tracks in a row produce three `track_failed` rows and one `playback_stopped`.
- Guild A's errors never appear in guild B. A WARP reset appears in both, without an address.
- No stored message contains a URL or an IP address.
- With Postgres stopped, music keeps playing and the bot logs the outage at most once a minute.
- Rows older than 30 days are gone after a restart.

## Testing

Sanitizer with real yt-dlp and ffmpeg errors, recorder with a fake repository, `GuildPlayer` events, repository and guild isolation
against real Postgres (`TEST_DATABASE_URL`, as in F11).

## Risks & gotchas

- The technical text is shown to every member, so the sanitizer is a security boundary, not cosmetics.
- A blocked YouTube address fails every track. That's at most three rows per attempt, because the player stops after three.
