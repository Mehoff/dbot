# F22: Autoplay

**Status:** Implemented (live check pending) · **Apps:** shared, db, bot, board · **Depends on:** F05, F07, F10, F11, F21

## Goal

When the queue runs out, the bot carries on with songs like the last one somebody picked, until someone stops it.

## Locked decisions

- **Off by default**, one switch per guild, kept in the player snapshot next to `loop` (so it survives a restart
  exactly when `loop` does). Anyone in the guild can switch it: `/autoplay`, the panel's ♾️ button, the dashboard.
- It starts only when the queue **ran out**: the last song finished, was skipped, or failed. `/stop` and `/leave` end
  playback for good. Switching it on while nothing plays starts nothing: it takes over after the next song.
- **People come first.** Autoplay adds one song at a time and only to an empty queue, so whatever someone adds
  plays right after the current song.
- **Loop wins:** with loop on, the queue never runs out by itself.
- **The seed is the last song a person picked**, not the last one autoplay picked. Its radio (F21) is played in
  order, so the music doesn't drift away and one YouTube request covers about 50 songs. Once that radio is used up,
  the last played song becomes the seed.
- No repeats: the guild's last 100 songs are skipped, by id and by `songKey` (title without bracketed versions + artist).
  Without that, "Together Forever" was followed by its "(2022 Remaster)" in a live check. The list is in memory only: a repeat after a restart isn't worth storing it.
- An autoplay song keeps the seed's requester with `origin: "autoplay"`. Every UI shows "Autoplay" instead of the name,
  and history stores `via: "autoplay"` (a plain text column, so no migration).

## Design

- `GuildPlayer`: `autoplay` flag, `setAutoplay`, event `queueEnded(item)`, and `continueWith(track, after)`, which starts
  the pick. The lookup runs outside the player's operation chain, so `continueWith` checks that the player is still
  waiting for exactly this pick. A stop, leave, new song or switching off in the meantime cancels it.
- `player/Autoplay.ts`: listens to every player like `IdleWatcher` does, remembers the seed and the recent songs, asks
  `MusicSourceRegistry.related` (cached for 2 hours) and calls `continueWith`.
- Bridge action `setAutoplay { enabled }` → `PlayerController.setAutoplay`, the same method Discord uses.

## Steps

- [x] shared: `autoplay` in the snapshot (default `false`), `setAutoplay` action, `autoplay` origin, `songKey`
- [x] db: `autoplay` in `HISTORY_VIA`
- [x] bot: `GuildPlayer`, `Autoplay`, `PlayerController`, bridge dispatch, history `via`
- [x] Discord: `/autoplay`, panel button and status line, skip card, "Autoplay" as the requester
- [x] board: toggle next to loop/skip, "Autoplay" as the requester in the player and history
- [ ] Live check with the operator

## Acceptance criteria

- With autoplay on and one song queued, a similar song starts by itself within about 5 seconds of its end.
- Skipping an autoplay song starts another one. Stop stays stopped.
- A song added during an autoplay song plays next.
- An hour of autoplay has no repeated song.
- With nobody listening, the bot still pauses and leaves as before (alone timeout).

## Edge cases

- Songs that fail: a failed pick counts as played, so the next one is tried. The player's limit of 3 failures in a row
  still stops everything.
- YouTube refuses the lookup, or the seed is a live stream: playback ends as without autoplay, with a log line.

## Risks and later

- Someone who falls asleep in voice keeps the bot playing all night. This also holds back the nightly WARP
  reconnect (F17), which waits for silence. If that happens, add a limit such as "stop after 3 hours without a command".
- Possible later: show the next pick in advance, and prepare its stream for a shorter gap.
