# F07: Discord UX: slash commands + Now Playing panel

**Status:** Implemented (live check pending) · **Apps:** bot · **Depends on:** F04 (F05 for panel re-attach)

## Goal

Complete Discord-side control: slash commands for every player action, `/play` autocomplete from
YouTube Music search, and one persistent, self-updating **Now Playing panel** per guild with buttons.

## Locked decisions

- Slash commands only (no prefix commands, no MessageContent intent).
- One panel message per guild, edited in place (not re-posted per track).
- Permissions: any guild member. Commands are guild-only (`setContexts(InteractionContextType.Guild)`).
- Command replies are short. Most are **ephemeral** confirmations, except `/play`'s "Added X" which is public
  so the channel can see who queued what.
- Every reply, the panel and `/queue` are **Components V2 cards** built from `discord/cards/`
  ([F16](F16-rich-reply-cards.md)): tones, track card, list card, `CommandContext.reply(card, { ephemeral })`.
  Where this spec says "embed", read "card".
- **Panel channel follows `/play`** (owner, 2026-12-04): a successful `/play` from another text channel deletes the old panel
  message and posts it there. `/nowplaying` re-posts it at the bottom of the current channel. Without a Discord `/play`
  (dashboard sessions) it goes to the voice channel's built-in chat.
- **`/play` replies compactly** (owner): one public success line ("▶️ Playing X" / "➕ Added X · #3 in queue" /
  "➕ Added 12 tracks · 45:00" + "Requested by @user"). The panel carries the details, so they aren't repeated.
- **Idle panel** (owner): edited once to "Nothing playing" with its buttons disabled, then forgotten (Redis key deleted),
  so the next session posts a fresh panel at the bottom of the chat.
- **`BOARD_URL`** (owner): optional bot env now. Unset → no "Open dashboard" button.
- The panel renders nothing until F05 recovery has finished (`Lifecycle`: `panels` starts after `player-recovery`):
  a restored player passes through idle, and rendering that would forget the old message instead of re-attaching.
- Confirmations for every other command are ephemeral (`/skip` and `/stop` included). A `connecting` player gets no
  panel render (it's a moment away from playing).

## Commands

| Command                                         | Options                                                                                                             | Behavior                                                                                                                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/play`                                         | `query` (string, required, **autocomplete**), `next` (bool), `playlist` (bool), `channel` (voice channel, optional) | Enqueue (or play next). Joins the user's VC (or `channel`) if not connected. A playlist link without `playlist` asks first (F14); songs left from before ask first too, unless `queue` (resume/replace/add) is set (F15) |
| `/pause`, `/resume`, `/skip`, `/stop`, `/leave` | n/a                                                                                                                 | As in F04                                                                                                                                                                                                                |
| `/join`                                         | `channel` (optional)                                                                                                | Join or move to the given channel or the user's channel                                                                                                                                                                  |
| `/volume`                                       | `level` (int 0–150, optional)                                                                                       | No option → show the current volume                                                                                                                                                                                      |
| `/queue`                                        | `page` (optional)                                                                                                   | Ephemeral embed, 10 items/page, prev/next buttons (`queue:page:<n>`), total duration                                                                                                                                     |
| `/nowplaying`                                   | n/a                                                                                                                 | Re-posts/bumps the panel to the current channel                                                                                                                                                                          |
| `/remove`                                       | `position` (int, autocomplete shows titles)                                                                         | Remove by 1-based position → resolved to item id                                                                                                                                                                         |
| `/move`                                         | `from`, `to`                                                                                                        | Reorder                                                                                                                                                                                                                  |
| `/shuffle`, `/clear`                            | n/a                                                                                                                 |                                                                                                                                                                                                                          |
| `/loop`                                         | `mode` (choices off/track/queue)                                                                                    |                                                                                                                                                                                                                          |
| `/ping`, `/8ball`                               | n/a                                                                                                                 | Kept from the original bot                                                                                                                                                                                               |

Without the `playlist` option, a playlist link makes `/play` ask "whole playlist or just this video?" ([F14](F14-playlist-link-prompt.md)).
With nothing playing but songs left in the queue, `/play` asks "resume the queue + add, or clear + play this?"
([F15](F15-kept-queue-prompt.md), which also adds a `queue` option: `resume` / `replace` / `add`).

Autocomplete for `/play`: a query under 2 chars → no results. Otherwise `PlayerController.search` through
`SearchCache`, with up to 10 choices formatted as `Title · Artist · 3:45` (≤100 chars), where the value is
`ytm:<videoId>` so the selected item resolves exactly. Must answer within Discord's 3s window: race
the search against a 2.5s timeout and return cached/empty on timeout. URLs typed directly skip autocomplete.

Always `deferReply()` for `/play` (resolution can exceed 3s).

## Now Playing panel

- `NowPlayingPanelManager` (bot, `src/discord/panel/`): one `NowPlayingPanel` per guild. It subscribes to `stateChanged`.
- **Channel:** the `textChannelId` of the last Discord `/play`. For dashboard-started sessions with no text channel,
  use the voice channel's built-in text chat. The panel message id is stored in Redis (`hovorylka:guild:{id}:panel`, add a `keys.panel` builder). On boot, after F05's recovery, the panel re-attaches to that message, or posts a new one (moved here from F05 step 4).
- **Content (V2 card, `brand` tone, buttons in action rows inside the container):** artwork thumbnail, title (linked), artists, `requested by @user`, duration with the
  **Discord timestamp** of the expected end (`<t:...:R>`) instead of a live progress bar (no edit spam), volume,
  loop mode, the next 3 queue items, status line (paused / alone-paused / error notice).
- **Buttons** (`player:<action>`): ⏯ pause/resume, ⏭ skip, ⏹ stop, 🔉 vol −10, 🔊 vol +10, 🔁 loop cycle, 📜 queue (ephemeral).
  Plus a link button "Open dashboard" (`BOARD_URL/guilds/<id>`) when `BOARD_URL` is set.
- **Edit rate limiting:** coalesce changes, at most 1 edit per 2s per guild (trailing edit guaranteed). If the
  message was deleted or is missing permissions → post a new one. When the player goes idle → edit to an "idle" state with the buttons disabled.
- Button handlers are `ButtonHandler` subclasses calling `PlayerController` with `actor` from the interaction.
  They respond with `deferUpdate()` (the panel updates itself through the state event), and errors go to an ephemeral follow-up.

## Implementation steps

1. [x] Command classes (one file each under `discord/commands/music/`), sharing a `MusicCommand` base that resolves
   `guildId`/`actor`/voice channel and maps `PlayerError` → message (shared messages map from `@hovorylka/shared`).
2. [x] `/play` autocomplete + the `ytm:` value scheme.
3. [x] Panel manager, card builder in `discord/cards/` (a pure function from `PlayerSnapshot` → `Card`, for testability), button handlers.
   Panel edits must keep sending V2 components: a V2 message can't go back to `content`/`embeds`.
4. [x] Queue paging buttons. Re-register commands (`bun run register`, done by the operator at the live check).

## Acceptance criteria

- Every action in the table works, with friendly errors (not in voice, nothing playing, ...).
- Autocomplete shows YouTube Music songs while typing, and selecting one queues exactly that song.
- Panel: one message per guild, updates on track/pause/volume/loop/queue changes, never more than once per 2s, and survives a bot restart (re-attaches).
- Actions from the dashboard update the Discord panel too (via the shared state event).

## Testing

Snapshot → embed payload (pure, golden tests), the edit throttle with fake timers, and option → `PlayerController` call mapping.

## Risks & gotchas

- Interaction tokens expire after 15 min, so don't use the `/play` interaction to edit the panel. The panel is a normal message.
- Autocomplete is called on every keystroke. Cache aggressively and debounce on query prefix.

## Open questions

None. (Panel channel: answered above. A fixed per-guild music channel can come later as a setting.)
