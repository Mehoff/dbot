# F21: Similar songs for the current track

**Status:** Implemented (live check pending) · **Apps:** shared, bot, board · **Depends on:** F06, F10, F20

## Goal

Under the queue, the dashboard shows songs similar to the one playing, ready to add with one click.

## Locked decisions

- Source: YouTube Music's **radio** (`music.getUpNext`), up to 50 tracks. Not `getRelated`: its songs come without a
  duration (0 of 20 in a live check), which the UI would show as LIVE, and it is empty for non-music videos.
- A new bridge action `related`, next to `search`. The bot talks to YouTube, the board never does.
- Results are cached in Redis for **2 hours** per track, for every guild (`keys.relatedCache`): the same song coming up
  again, a page reload or a second viewer costs no YouTube request.
- Shown only for the current track, and never for live streams. Any failure just hides the list: this is an extra.

### What the cache keeps

| Field                                                        | Kept | Why                                                                          |
| ------------------------------------------------------------ | ---- | ---------------------------------------------------------------------------- |
| `sourceId`, `title`, `artists`, `durationMs`, `artworkUrl`   | yes  | The row in the list, and enough to enqueue the track as it is (F22)          |
| `url`                                                        | no   | Built from `sourceId`                                                        |
| `source`                                                     | no   | Part of the key                                                              |
| `isLive`                                                     | no   | Always false: live streams are dropped when mapping                          |
| `album`                                                      | no   | Not shown in the list                                                        |
| The seed track itself                                        | no   | The radio starts with it, and it is never a suggestion                       |
| What to hide (already queued, just played), who asked, guild | no   | Changes by the minute and per guild: filtered on every use, not in the cache |
| An empty list                                                | yes  | "This has no radio" is an answer too, so it isn't asked again on every view  |
| Errors                                                       | no   | Usually temporary (bot check, timeout)                                       |

## Design

- **shared:** action `{ type: "related", track: { source, sourceId } }`, result `{ tracks: TrackDto[] }`.
- **bot:** `MusicSource.related(sourceId)` (YouTube: `trackFromRadioItem` in `mapTrack.ts`), `RelatedCache`
  (`music/related/`, joins concurrent requests for one track), `MusicSourceRegistry.related`, `PlayerController.related`.
- **board:** `relatedTracks` server action → `PlayerCommandService.related`. `RelatedList` under the queue shows 6 songs, then
  "Show more". `suggestions()` drops the current song and queued ones, by id and by `songKey`, because YouTube has a
  song, its video and its remasters under different ids.

## Acceptance criteria

- With a song playing, similar songs appear under the queue within about 2 seconds, and at once when it was played recently.
- Adding one puts it in the queue, and it leaves the suggestions.
- A live stream, or YouTube refusing the request, shows no list and no error.

## Risks

- `youtubei.js` is unofficial: YouTube can change this response. Only the suggestions break, not playback.
- Not verified yet from the production server, where YouTube traffic goes through WARP.
