# F16: Rich reply cards (Components V2)

**Status:** Implemented, waiting for the live check · **Apps:** bot · **Depends on:** F04

## Goal

Every message the bot sends to a Discord user is a styled **card** instead of plain text: command
results, track announcements, errors and notices. The look is defined once in `discord/cards/`, and
everything that comes later (F07's Now Playing panel and `/queue`, F14/F15's prompts) builds on it.

## Locked decisions

Picked by the operator (2026-10-27):
- **Discord Components V2**, not classic embeds: a `ContainerBuilder` with an accent color, holding text
  displays, sections with a thumbnail and separators. Every reply sets `MessageFlags.IsComponentsV2`, so a
  card message has no `content` and no `embeds`.
- **Status colors.** One brand color for music and info, plus green for success, amber for warnings and red for errors:

  | Tone      | Color     | Used for                                                  |
  | --------- | --------- | --------------------------------------------------------- |
  | `brand`   | `#7C5CFF` | Now playing / resuming, `/ping`, `/8ball`, neutral info   |
  | `success` | `#3BA55D` | Added to the queue, skipped, stopped                      |
  | `warning` | `#F0B232` | Degraded but fine (F07+: alone-paused, prompts timed out) |
  | `error`   | `#ED4245` | Every error reply (`❌` + the shared message)             |

- **Rich track card:** a small heading (`-# ▶️ Now playing`), the title as a `###` link, artists · album,
  the artwork as the section thumbnail, then a divider and a subtext meta line:
  `⏱ 3:45 · #3 in queue · Requested by @user`. Live tracks show `🔴 Live`.
- **Errors and notices are cards too:** a one-container card in the `error` tone with `❌` and the text
  from `PLAYER_ERROR_MESSAGES` (or the generic message), still ephemeral.
- Cards never ping: every card message sends `allowedMentions: { parse: [] }`. The requester is shown as a
  mention (rendered as a name pill), and user text in `/8ball` can't `@everyone`.
- Text from YouTube (titles, artists, album) is escaped before it goes into markdown, brackets included, so a
  title like `Song [Live]` can't break the masked link.

## Scope

In: `/play` (single track, multi-track, resumed queue), `/skip`, `/stop`, `/ping`, `/8ball`, every error reply
from `InteractionCreateEvent`, plus the card building blocks F07/F14/F15 reuse.

Out: the Now Playing panel and `/queue` (F07 builds them from these cards), localisation.

## Design

`src/discord/cards/` holds pure functions that turn data into `ContainerBuilder`s. No I/O, so they're
unit-tested through `toJSON()`.
- `card.ts`: `CardTone`, `CARD_COLORS`, `type Card = readonly ContainerBuilder[]`, building blocks
  (`container(tone)`, `textDisplay`, `divider`, `addBody` (text plus an optional thumbnail section)), `noticeCard`,
  `errorCard`, and the payload builders `cardReply(card, { ephemeral })` / `cardEdit(card)`.
- `format.ts`: `formatDuration`, `durationLabel` (live-aware), `escapeText`, `countLabel`.
- `trackCards.ts`: `trackCard` (one item) and `trackListCard` (several items: the first 5, then "…and N more",
  total duration).
- `playerCards.ts`: what a player command shows for its result: `playResultCard`, `skipCard`, `stopCard`.

`CommandContext.reply(card, { ephemeral })` is the only way a command replies. It picks reply / editReply
(deferred) / followUp, and always sends the V2 flag (an edited deferred reply can take the flag because the
deferred message is still empty).

To show more on the cards, the player results carry a bit more data:
- `GuildPlayer.enqueue` → `{ added, started, position }`, where `position` is the 1-based queue position of
  the first added item that's still queued (null when none is).
- `GuildPlayer.skip` → `{ skipped, next }`, the item that was skipped and the one now playing (or null).
- `GuildPlayer.stop` → `{ cleared }`, how many queued items were dropped.

### `/play` result

| Result                                        | Card(s)                                                                |
| --------------------------------------------- | ---------------------------------------------------------------------- |
| One track, starts                             | `▶️ Now playing` track card (brand)                                    |
| One track, queued                             | `➕ Added to the queue` track card with `#N in queue` (success)        |
| Several tracks, the first starts              | `▶️ Now playing` card + `➕ Added to the queue` list card for the rest |
| Several tracks, queued                        | `➕ Added to the queue` list card                                      |
| A kept queue resumes and the new tracks queue | `▶️ Resuming the queue` card for the resumed item + an "added" card    |

## Implementation steps

- [x] `cards/` module (`card.ts`, `format.ts`, `trackCards.ts`, `playerCards.ts`) + tests.
- [x] `GuildPlayer` / `PlayerController` results: `position`, `{ skipped, next }`, `{ cleared }` + tests.
- [x] `CommandContext.reply(card, options)`. The string overload and `replyEphemeral` are removed.
- [x] `/play`, `/skip`, `/stop`, `/ping`, `/8ball` and `InteractionCreateEvent`'s error replies use cards.
- [x] Update F07 (panel and `/queue` are V2 cards built from `cards/`) and the bot `CLAUDE.md`.
- [ ] Live check with the operator (acceptance criteria below).

## Acceptance criteria

- `/play <song>` with nothing playing shows a brand-colored card with the artwork, linked title, artists,
  duration and "Requested by @you", and the mention doesn't notify anyone.
- `/play` while something plays shows a green "Added to the queue" card with the right `#N in queue`.
- `/play <playlist>` shows the now-playing card plus a list card (5 titles, "…and N more", total duration).
- `/skip` shows the skipped title and what's up next, and `/stop` shows how many tracks were cleared.
- Errors (e.g. `/play` while not in voice, `/skip` with nothing playing) are red cards that only the user sees.
- `/8ball @everyone hi?` doesn't ping anyone.
- A title containing `[`, `]`, `*` or `_` renders literally, and its link still works.

## Testing

Pure card functions through `toJSON()` (accent color, heading, presence of the thumbnail section, meta line,
list truncation), `format.ts` helpers, and the new `GuildPlayer` result fields.

## Risks & gotchas

- A V2 message can't carry `content` or `embeds`, and once a message has the flag it can't be removed. Every
  later edit of a card message (F07's panel) must keep sending V2 components.
- Limits: 40 components per message, 4000 characters of text in total. The list card caps itself at 5 lines,
  and titles are short, so one reply stays well under both.
- After a public `deferReply`, Discord turns the first follow-up into an edit of the "thinking…" message and
  ignores the ephemeral flag, so a `/play` error after the defer is visible to the channel. That's existing
  behaviour, not changed here.
- Thumbnails need an `https` URL. YouTube artwork URLs are, and a track without artwork just has no section.

## Open questions

- Should the brand color be configurable per deployment (env)? (Default: a constant in `card.ts`.)
