# F14: Ask before enqueuing a playlist link

**Status:** Implemented (live check pending) · **Apps:** bot · **Depends on:** F04, F07 (`/play` options)

## Goal

When someone pastes a YouTube / YouTube Music link that carries a playlist into `/play`, the bot asks
whether to add the **whole playlist** or **just the one video**, instead of silently picking one.
Today (F03/F04) a `watch?v=X&list=Y` link adds only X and a pure `playlist?list=Y` link adds the whole
list, and neither is obvious to the user.

## Locked decisions

- Applies to Discord `/play` with a URL whose parse result has a playlist:
  - `watch?v=X&list=Y` (also `youtu.be/X?list=Y`, `shorts/X?list=Y`, ...): "just this video" = **X**.
  - `playlist?list=Y` (no video): "just this video" = the **first track** of the playlist.
- An explicit `playlist` option on `/play` (F07) skips the prompt: `true` = whole list, `false` = single.
- The prompt is an **ephemeral** reply to the invoker with two buttons, **Whole playlist** and **Just this
  video**, so only that user can answer. No extra I/O before the prompt: it appears instantly and
  doesn't show the playlist's name or size.
- After a choice, the ephemeral message is edited to "Adding…" and the normal **public** `/play` result
  follows ("▶️ Playing ..." / "➕ Added N tracks"), so the channel still sees who queued what.
- Timeout **60s**: nothing is added, and the prompt is edited to "No choice made, nothing was added."
- The voice channel is picked when the button is pressed (the user may have moved), through the normal
  `PlayerController.play` path.
- The dashboard (F10) is out of scope here. It sends the `playlist` option directly, and F10 asks the same question
  in its own UI when a playlist link is pasted (owner, 2026-12-04).
- Timeout: nothing is added (owner, 2026-12-04), no fallback to "just this video".
- `MusicSource.canHandle` was replaced by `inspectUrl` (non-null = handled). The bridge keeps its boolean
  `play.playlist` (true = `all`, false = `single`).
- After a choice the ephemeral prompt is deleted once the public result is posted. On a play error the prompt
  is replaced by the error instead. The prompt's single-choice button reads "Just the first track" for a bare
  playlist link.

## Design

### URL inspection (pure, no I/O)

`MusicSource.inspectUrl(input): { kind: "track" } | { kind: "track_in_playlist" } | { kind: "playlist" } | null`
(null = not this source's URL). `YouTubeMusicSource` maps `parseYouTubeUrl()` onto it, and
`MusicSourceRegistry.inspectUrl(input)` asks the source that `canHandle` it. This keeps `/play`
source-agnostic.

### Controller option

`PlayOptions.playlist` becomes `"all" | "single"` (unset = today's default: `track_in_playlist` → single,
`playlist` → all). `"single"` on a pure playlist URL resolves the list and takes its first track. The
bridge's `play.playlist` (F06) maps `true/false` onto it.

### Pending choices

Generic, because [F15](F15-kept-queue-prompt.md) asks a second question through the same mechanism.

`PlayPrompts` (bot, `src/discord/prompts/`): an in-memory `Map<promptId, { guildId, userId, query,
options: PlayOptions, pending: PlayQuestion[], expiresAt }>`, where `PlayQuestion` is a closed set
(`"playlist"` here, `"kept_queue"` in F15). `promptId` is a short random id, because the URL can be
longer than a `customId` allows (100 chars). Buttons: `play:<answer>:<promptId>` (here `all` / `single`).
Entries expire after 60s (one timer per prompt, which also edits the message). Lost on a bot restart:
the button then answers "This button is no longer active." (existing `InteractionCreateEvent` behaviour).

`PlayPromptButton` (a `ButtonHandler`): takes the entry (once only, so a double click can't enqueue
twice) and applies the answer to `options`. If another question is pending, it edits the same ephemeral
message to ask it (and stores the entry again). Otherwise `interaction.update` → "Adding…", then
`PlayerController.play(...)` with the collected options, then a public follow-up with the result (errors
as an ephemeral follow-up from the shared messages map).

## Implementation steps

1. [x] `inspectUrl` on `MusicSource` / `YouTubeMusicSource` / `MusicSourceRegistry` + tests.
2. [x] `PlayOptions.playlist: "all" | "single"` in `PlayerController.resolveTracks` (first track for a pure
   playlist + `"single"`) + tests.
3. [x] `PlayPrompts` store (TTL, take-once, pending questions) + tests with injected timers.
4. [x] `/play`: when there's no `playlist` option and `inspectUrl` says `track_in_playlist`/`playlist`, reply with the prompt.
5. [x] `PlayPromptButton`, registered in `ComponentRegistry`.
6. [x] Update F07's `/play` row and the bot `CLAUDE.md`.

## Acceptance criteria

- `/play https://music.youtube.com/watch?v=X&list=Y` shows the prompt. "Just this video" adds X only and
  "Whole playlist" adds the list (capped by `MAX_PLAYLIST_TRACKS`).
- `/play https://music.youtube.com/playlist?list=Y` shows the prompt, and "Just this video" adds the list's first track.
- `/play <url> playlist:true` / `playlist:false` doesn't prompt.
- Plain video links and search text never prompt.
- Clicking a button twice adds the tracks once. Not choosing within 60s adds nothing and says so.
- Other users don't see the prompt, and the result message is public.

## Testing

Unit: `inspectUrl` for every URL shape in the `youtubeUrl` tests, the `"single"`/`"all"` resolution,
and the prompt store (take-once, expiry with fake timers). Live: the acceptance criteria above with the operator.

## Risks & gotchas

- The interaction token lasts 15 minutes, so editing the ephemeral prompt at the 60s timeout is safe.
- YouTube Music "radio"/mix lists (`list=RD...`) are endless auto-generated lists. "Whole playlist" takes
  up to `MAX_PLAYLIST_TRACKS` of them, which is fine, but worth knowing.

## Open questions

None (both answered, see Locked decisions).
