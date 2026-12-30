# F20: Dashboard redesign and holiday decorations

**Status:** Implemented (live check pending) · **Apps:** board · **Depends on:** F08, F09, F10

## Goal

A more readable and livelier dashboard: the Solarized palette had weak contrast (secondary text 3.6 to 4.1:1 on cards), the
queue was below the fold, and Stop sat next to Skip and cleared the queue without asking.

## Decisions

- **Theme "warm vinyl"** (`theme/theme.ts`): near-black violet surfaces, amber accent, neutral light theme. Text on
  surfaces keeps at least 4.5:1. Inter for text, Unbounded (has Cyrillic) for the logo and page headings.
- **Player:** deck on the left, Queue / Search / History on the right; one column with a bottom bar and a `MiniPlayer` on
  phones. Play is the central button. Move, Leave and Stop are in `SessionControls`, and Stop asks first when it would
  clear a queue. The logs (F18) open from the top bar. The blurred cover tints the page (`ArtworkGlow`).
- Search is focused only when the user opens it: focusing on load scrolled the deck away.
- 4:3 YouTube thumbnails are zoomed so their black bars fall outside the square crop (`artworkZoom`).
- **Guilds:** servers with music first (`byActivity`), alphabetical otherwise.
- **Adding a server:** the last card opens `/guilds/add` (servers the user manages without the bot). The invite opens in the
  same tab, and Discord returns to `/api/guilds/added` after adding or cancelling, which waits up to 3s for the bot to
  publish the new guild and redirects to `/guilds`. That URL must be a registered OAuth2 redirect of the Discord app.
- No guild switcher and no "Refresh" button: the logo and the back arrow lead to the list, and it polls by itself. The
  user's own Discord guilds are cached for 2 minutes, so a server they just joined can take that long to show up.
- **Holidays** (`features/holidays/`): from 1 December to 14 January in the visitor's time zone. Falling snow, a garland whose
  bulbs switch the lights (steady → twinkle → wave → off), snow on the deck and a peppermint ring around the record label. The snowflake
  button turns it all off. Both choices are kept in localStorage. No motion with `prefers-reduced-motion`.
  Snow is an SVG image per layer, never CSS gradients per flake: those dropped Firefox to 35 fps.
  The lights can't follow the music: the sound goes to Discord, not to the browser.

## Acceptance criteria

- Both themes are readable on `/`, `/guilds` and the player, on desktop and phones, without horizontal scrolling.
- Everything F10 could do is still reachable, including the logs.
- Adding the bot and cancelling both end on `/guilds`; after adding, the new server is there.
- Outside the season nothing from `features/holidays/` is rendered.
