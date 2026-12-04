# F15: Ask what to do with a kept queue on `/play`

**Status:** Implemented (live check pending) · **Apps:** bot · **Depends on:** F04, F07, F14 (`PlayPrompts` mechanism)

## Goal

When the bot left voice (alone/idle timeout, `/leave`, kicked) it keeps the unplayed queue, with the
interrupted track at the front (F04). Today the next `/play` silently resumes that old queue first and adds
the new song at the end. Instead, the bot asks the user what they want:
- **Resume + add**: continue the kept queue (the interrupted track from where it stopped) and add the new song at the end.
- **Stop + play**: drop the kept queue and play the new song now.
- **Add, don't start**: add the new song at the end and leave everything stopped.

## Locked decisions

- Asked on Discord `/play` when **nothing is playing** (`status` is `idle` or `connected`) and the queue
  still has items. That covers a leave with a kept queue and the "too many errors" stop (F04). It's never
  asked while something is playing or paused: then `/play` just adds, as today.
- The prompt is **ephemeral** with three buttons: **Resume queue + add**, **Clear queue + play this**
  and **Add to queue, don't start**. The last one doesn't join voice either (it works while the bot is
  idle). The queue then waits for `/resume`, a later `/play`, or the dashboard. It shows what would be resumed, from the snapshot (no I/O): `There are 5 songs left from before:
  **Queen – Bohemian Rhapsody** (stopped at 2:31) and 4 more.`
- The query isn't resolved before the prompt, so it appears instantly. A "nothing found" error shows
  after the choice, and in that case the kept queue is left untouched.
- "Clear queue + play this" clears the queue and starts the new song **atomically**, inside one
  `GuildPlayer` operation, so a dashboard edit can't land in between.
- Timeout 60s: nothing changes, and the prompt is edited to "No choice made, nothing was added."
- If the link is also a playlist link (F14), the kept-queue question comes **first**, then the playlist
  question, in the same ephemeral message.
- An explicit choice skips the prompt: `/play` gets a `queue` option (F07 table) with choices `resume` / `replace` / `add`.
- As built: `resumeAtMs` is `.default(null)` in the schema, so snapshots F05 stored before it still load. F05 restore
  now also brings back a kept queue's resume point from it (before, only a playing track's position survived a restart).
- After "add, don't start" the public result says how many songs wait and to use `/resume`. A `ytm:` autocomplete pick
  is kept as the prompt's query and still plays exactly that song after the answers.
- The dashboard (F10) is out of scope: it shows the kept queue already and can clear it with one click.

## Design

- `PlayOptions.queueMode?: "resume" | "replace" | "add"` on `PlayerController.play` (unset = `resume`, today's behaviour),
  passed through to `GuildPlayer.enqueue(..., { mode })`:
  - `replace` clears the queue and the resume point, then enqueues and starts, all in one operation.
  - `add` enqueues at the end and never starts. It's allowed while `idle`, and the controller skips the voice
    channel pick and the join for it.
- `GuildPlayer` exposes what the prompt needs through `toSnapshot()`: `queue`, plus the resume point's
  position. Add `resumeAtMs: number | null` on the queue head to the snapshot (F06 contract), so the dashboard can show it too.
- `/play` (Discord): before resolving, read `PlayerController.getSnapshot(guildId)`. If nothing is playing and
  `queue.length > 0` and there's no explicit `queue` option, store a `PlayPrompts` entry with the pending question
  `"kept_queue"` (plus `"playlist"` when F14 applies) and reply with the prompt.
- Answers: `play:resume:<promptId>`, `play:replace:<promptId>` and `play:add:<promptId>` set `queueMode`.
- The reply after "resume" is F04's `▶️ Resuming **X** · ➕ Added **Y** to the queue`. After "add" it's
  `➕ Added **Y** to the queue (6 songs waiting, use /resume to start)`.

## Implementation steps

1. [x] `mode` (`resume`/`replace`/`add`) in `GuildPlayer.enqueue` + `PlayOptions.queueMode` + tests
   (`replace` drops the resume point, `add` works while idle and never starts).
2. [x] `resumeAtMs` in `PlayerSnapshot` (shared schema + `toSnapshot`) + schema test.
3. [x] `"kept_queue"` question in `PlayPrompts` / `PlayPromptButton`, including the order with the F14 playlist question.
4. [x] `/play`: the `queue` option, plus the prompt when nothing is playing and the queue isn't empty.
5. [x] Update F07's `/play` row and the bot `CLAUDE.md`.

## Acceptance criteria

- Bot left alone with a kept queue → user rejoins → `/play X` shows the prompt naming the kept head and its stop position.
  - "Resume queue + add": the kept track continues from where it stopped, and X is added at the end.
  - "Clear queue + play this": X plays at once, and the old queue is gone (`queue` is empty after X).
  - "Add to queue, don't start": X is at the end of the queue, nothing plays, and the bot doesn't join voice.
    A later `/resume` (F07) continues the kept track from where it stopped.
- `/play` while something is playing or paused never prompts.
- `/play X queue:replace` / `queue:resume` / `queue:add` doesn't prompt.
- A playlist link with a kept queue asks both questions, one after the other, in one ephemeral message.
- Not answering within 60s changes nothing.

## Testing

Unit: `enqueue` with `replace` (atomic clear + start, resume point dropped) and `add` (idle, no start), the prompt condition as a pure
function of the snapshot, and the question order in `PlayPrompts`. Live: the acceptance criteria with the operator.

## Risks & gotchas

- The snapshot read and the button press are seconds apart, so the state can change in between (someone else
  used `/play`, or the dashboard cleared the queue). The answer is applied to the state at press time: "resume" on an
  empty queue is a plain play, and "replace" on a playing player still clears + plays.

## Open questions

None. "Add to queue, don't start" was asked about and is now the third button (Locked decisions).
