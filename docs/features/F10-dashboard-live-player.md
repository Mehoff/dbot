# F10: Dashboard live player & controls

**Status:** Implemented (live check pending) · **Apps:** board · **Depends on:** F06, F08, F09

## Goal

A per-guild player page with feature parity with Discord: live now-playing with a smooth
progress bar, transport controls, volume, loop, search & add (play now / next / end), queue
editing (drag reorder, remove, shuffle, clear), a voice channel picker, and toasts for bot
notices. All of it is updated live over SSE.

## Locked decisions

- Live updates use **SSE** from a Next.js route handler subscribing to Redis pub/sub via `BridgeClient.subscribe` (F06).
- Initial render: an RSC fetches the snapshot + guild meta, which hydrate the TanStack Query cache (`['player', guildId]`). SSE events then `setQueryData` if `event.snapshot.version > cached.version`.
- Commands go through **Server Actions** (`"use server"`, zod-validated input, `assertCanControl`, `toActor`, `BridgeClient.send`), returning a serializable `ActionResult`.
- **Channel picker:** when the bot isn't connected, Play/Add opens a picker of joinable voice channels (from `guildMeta`).
  Any guild member may pick any joinable channel. When connected, a "Move to…" menu offers the same list.
- Optimistic UI only for pause/resume, volume and queue reorder. Everything else waits for the snapshot.

## Design

### Routes

- `app/guilds/[guildId]/page.tsx` (RSC): `requireSession` → `assertCanControl` → `getSnapshot`, `getGuildMeta`, `isBotOnline` → `<PlayerPage initial=...>`.
- `app/api/guilds/[guildId]/events/route.ts`: `export const dynamic = "force-dynamic"`, `runtime = "nodejs"`.
  Auth + `assertCanControl` → `ReadableStream` that:
  - sends `event: snapshot` with the current snapshot immediately (guards against events missed between the RSC render and connecting),
  - forwards `snapshot`/`notice` events from Redis,
  - forwards `guildMeta` changes as `event: meta` (the bot publishes meta changes on the events channel, or the route polls meta every 10s, whichever is simpler; pick one in implementation),
  - sends `: ping` comments every 25s (keeps proxies/Caddy from closing the stream),
  - unsubscribes on `request.signal` abort. Headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`.
- `features/player/actions.ts`: one server action per bridge action (or a single `controlPlayer(guildId, action)` with the zod discriminated union from shared). `search(guildId, query)` uses the `search` bridge command.

### Client components (`features/`)

- `usePlayerStream(guildId)`: `EventSource` with auto-reconnect (exponential backoff, max 10s), writes into the Query cache, exposes `connectionState` (live/reconnecting/offline badge).
- `usePlaybackPosition(snapshot)`: `requestAnimationFrame`/250ms ticker computing `positionMs + (now - positionUpdatedAt)` while playing, clamped to the duration.
  Correct for client clock skew with the server time (send `serverNow` in the SSE hello event).
- `NowPlayingCard`: large artwork, title/artists/album, requested-by avatar, progress bar (read-only, since there's no seek in iteration 1), elapsed/remaining.
- `TransportControls`: play/pause, skip, stop, loop cycle (off → queue → track), leave. Buttons are disabled while their action is pending and when the bot is offline.
- `VolumeSlider`: MUI Slider 0–150, local state while dragging, a debounced (150ms) `setVolume` + a final commit on release.
- `SearchPanel`: debounced (600ms) search input → results list (artwork, title, artists, duration) with actions **Play next** / **Add to queue**,
  plus a "paste a URL" path (no search; sends `play { query: url }`). Results are cached in Query by query string.
  A pasted link that carries a playlist (`watch?v=X&list=Y`, `playlist?list=Y`) asks "Whole playlist or just this
  video?" first, like Discord's F14 prompt (owner, 2026-12-04), and sends the answer as `play.playlist` (true / false).
  Detect the shape on the board with a small URL check mirroring the bot's `youTubeUrlShape`.
- `QueueList`: virtualized if > 100 items. Drag & drop reorder with `@dnd-kit/sortable` (optimistic move, `queueMove { itemId, toIndex }`, rollback on error),
  remove button per item, shuffle + clear (clear asks for confirmation), total duration, requester avatar per item.
- `VoiceChannelPicker`: dialog listing `guildMeta.voiceChannels` (name, member count, disabled if `!canJoin`). Used by Play/Add when `status === "idle"` and by "Move to…".
- `NoticeToaster`: shows `notice` events and action errors (shared `PlayerErrorCode` messages) as MUI Snackbars.

### Layout

**Superseded by [F20](F20-dashboard-redesign.md)** (two columns, new palette, `SessionControls`, `MiniPlayer`). The record deck stays.

Desktop: one centered column: the now-playing card (record deck + title, progress, controls, volume), then tabs
**Queue** / **Search** / **History** (F11) under it. Mobile: single column with a bottom tab bar. When nothing is
playing, the deck is empty and the card says so.

Look (owner, 2026-12-10): Solarized palette for both schemes (`theme/theme.ts`). The now-playing card is a record
deck (`Turntable.tsx`): a black record with the track's artwork as its large label, spinning at 33⅓ rpm while playing (paused in place
otherwise); the tonearm rests off the record and tracks inward with progress, over the grooves only, so it never covers the artwork. A song change takes the old record off
to the left and puts the next one on (only if there is one). The swap state is pure (`discSwap.ts`, tested).
`prefers-reduced-motion` turns the motion off.

## Implementation steps

1. [x] The SSE route + `usePlayerStream` + Query hydration. Verify with two browsers that state syncs both ways with Discord.
2. [x] Server actions with the shared zod schemas, `ActionResult` type, and error mapping.
3. [x] Now playing card + position ticker + transport + volume.
4. [x] Search panel + channel picker flow.
5. [x] Queue list with dnd-kit and optimistic reorder.
6. [x] Toasts, connection badge, bot-offline state, loading/error boundaries.

## As built

- **SSE** (`/api/guilds/[guildId]/events`, `server/player/playerEventStream.ts`): `hello` (snapshot, meta, botOnline,
  serverNow) right after subscribing, then `snapshot` / `notice` from Redis, plus `meta` and `status` (bot heartbeat up/down)
  from a **5s poll** (chosen over a new bot-side meta event: no bot change, and it also covers "bot killed / restarted"
  without a reload). `: ping` every 25s. With Cache Components there is no `dynamic = "force-dynamic"`: reading the
  request makes the handler dynamic, and the stream is returned as is.
- **Freshness:** a snapshot replaces the cached one if its `version` **or** `updatedAt` is higher (an idle, empty guild
  restarts at version 0 after a bot restart). `hello` always replaces.
- **Actions:** `controlPlayer(guildId, action)` and `searchTracks(guildId, query)` (`features/player/actions.ts`), both
  thin over `PlayerCommandService` (zod on every argument, `assertCanControl`, actor from the session, reply mapped to
  `ActionResult`). Optimistic: pause/resume, volume, reorder, rolled back on failure unless a newer snapshot already landed.
- **Kept queue:** Play on an idle player with songs left → channel picker → `join` → `resume` (the bot starts the queue
  once it is in voice). Play/Add from search while idle → picker → `play` with `voiceChannelId` (the bot's default
  "resume" mode: kept songs first, then the new one).
- **Links:** `parseYouTubeUrl` / `youTubeUrlShape` moved from the bot into `@hovorylka/shared`, so the board asks
  "Whole playlist or just this video?" with the very same rules (no mirrored copy).
- **Queue:** `@dnd-kit/sortable` + `@tanstack/react-virtual` (owner, 2026-12-04) for every length, not just > 100.
- Mobile: one column with a bottom navigation (Player / Queue / Search / History). Desktop: the deck centered, Queue / Search / History tabs under it.
- The 403 criterion: the page shows the error, actions return `forbidden`, the SSE route answers 403 (all via
  `assertCanControl`, covered by `PlayerCommandService` tests).

## Acceptance criteria

- Skip in Discord → the dashboard updates in < 1s. Skip in the dashboard → the Discord panel updates (≤ 2s, panel throttle).
- The progress bar moves smoothly, stays within ±1s of the real playback, and freezes on pause.
- With the bot idle, "Add to queue" opens the channel picker. Choosing a channel joins it and starts playing.
- Reordering by drag is instant locally and consistent after the next snapshot, even when another user edits at the same time (last-writer-wins by item id; no crash, no duplicates).
- Killing the bot shows "Bot offline" and disables controls. Restarting it restores the live view without a page reload.
- A user who isn't a member of the guild gets 403 for the page, actions and the SSE route.

## Testing

Unit: position interpolation, version gating in the cache updater, the server-action input schemas. Integration (optional, later): Playwright with a fake bot that answers the bridge from a script.

## Risks & gotchas

- Route handlers that stream must not be statically optimized or buffered (`force-dynamic`, no compression on `text/event-stream` in Caddy).
- One SSE connection per tab. Browsers cap ~6 HTTP/1.1 connections per origin; Caddy serves HTTP/2, so this is fine.
- Server actions are POST endpoints. Never trust the `guildId` argument without `assertCanControl`.

## Open questions

- Should the dashboard also allow seeking later (needs the internal `restartAt` exposed as `seek`)? Out of scope for now, but the progress bar is built so it can become draggable.
