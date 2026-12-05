# F13: Age-restricted playback via cookies

**Status:** Implemented (live check pending) · **Apps:** bot (+ one message in shared) · **Depends on:** F03, F04 (user-facing error messages map)

## Goal

Play age-restricted YouTube videos ("Sign in to confirm your age") by logging yt-dlp into a **separate,
age-verified Google account** with exported cookies. Normal plays stay anonymous, so the account sees as
little traffic as possible and the main Google account is never at risk.

## Background

- YouTube only serves age-restricted videos to a logged-in account it considers adult. In some regions
  that account has to pass YouTube's age verification first, so a brand-new throwaway may not qualify.
- yt-dlp's wiki: _"By using your account with yt-dlp, you run the risk of it being banned (temporarily
  or permanently)."_ Rough limits: ~300 videos/h as a guest, ~2000/h logged in. A friends' server is far
  below that, but the risk is not zero. Hence a **secondary account** and **cookies only when needed**.
- Exported cookies rotate (and die) while the same session stays open in a browser. Exporting from a
  private window that is then closed for good keeps them valid for weeks to months. That's unmeasured and
  not guaranteed (see the runbook below).
- yt-dlp writes the cookie jar back to the `--cookies` file when it exits, so cookies YouTube refreshes
  during a request are kept. That can extend their life, but **it never logs in again**. A revoked or expired
  session always needs a manual re-export.
- As of F03, `YOUTUBE_COOKIES_PATH` goes to **both** resolvers (youtubei.js gets it as a `Cookie` header), so
  every search, autocomplete and metadata call would run as the account. F13 removes that.

## Locked decisions

- **Cookies go to yt-dlp only, and only on retry.** youtubei.js never gets cookies (search, metadata and
  streams stay anonymous). yt-dlp runs without cookies first. Only a failure classified as `age_restricted`
  is retried with `--cookies`. `bot_check` is **not** retried with cookies (it would put routine traffic on
  the account). Revisit in F12 if the VPS IP gets bot-checked a lot.
- **Delivery: a file.** `YOUTUBE_COOKIES_PATH` (Netscape cookies.txt) keeps its name. In dev, it lives in
  the gitignored `secrets/youtube-cookies.txt` (or outside the repo). In prod (F12), it is mounted
  **writable** so yt-dlp can save refreshed cookies. No base64 env variant.
- **Expiry feedback: warn log + user-facing message.** When a cookie retry still fails as age-restricted,
  the error gets a new reason `cookies_rejected`: a `warn` log saying to re-export, and a user-facing text
  saying the bot's YouTube login needs refreshing. Without a cookies file, age-restricted tracks keep the
  plain `age_restricted` reason and text. No owner DM, no health flag, no startup validation.
- **No gating, no marking.** Age-restricted tracks play like any other. Nothing about NSFW channels, and no badge.
- **One writer at a time.** Cookie-using yt-dlp runs in URL mode are serialized with an in-process mutex, so
  two guilds can't write the file at the same time. Pipe mode (the yt-dlp process lives for the whole track)
  uses a per-process temp copy of the file instead and gives up the write-back.

## Scope

**In:** resolver/provider changes, the new reason and its message, Config/env doc updates, the operator
runbook, the F12 mount change.

**Out:** automatic re-login, cookie health monitoring/alerts, PO-token generation, cookies for `bot_check`,
other sources.

## Design

### Resolver hints

The chain already collects each failed attempt's `StreamUnavailableError`. Pass the reasons forward so
yt-dlp can skip a pointless anonymous attempt after youtubei.js has already said "age-restricted":

```ts
interface ResolveHints {
  /** Reasons from resolvers that already failed for this track in this chain run. */
  priorReasons: readonly UnavailableReason[];
}

interface StreamResolver {
  readonly name: string;
  supports(track: Track): boolean;
  resolveStream(track: Track, signal: AbortSignal, hints?: ResolveHints): Promise<ResolvedStream>;
}
```

`YoutubeiStreamResolver` ignores the hints. `StreamResolverChain` builds them from `errors` before each attempt.

### `YtDlpStreamResolver`

```
needsCookies = cookiesPath && (priorReasons has "age_restricted" || ageMemo.has(videoId))

url mode:
  needsCookies ? runWithCookies() : runAnonymous()
  anonymous failed with age_restricted && cookiesPath → ageMemo.add(videoId), runWithCookies()
  runWithCookies failed with age_restricted → StreamUnavailableError("cookies_rejected") + warn log
pipe mode:
  needsCookies ? spawn with a temp copy of the cookies (deleted in dispose()) : spawn anonymous
  (no retry: stderr arrives only after the stream has started)
```

- `ageMemo`: a bounded in-memory set (same size cap as the chain's failure memo, about 1h TTL) of video ids
  known to be age-restricted, so replays and loops go straight to cookies.
- `runWithCookies()` holds a `Mutex` (small class in `core/`, unit-tested) for the duration of the
  `--get-url` process.
- The anonymous attempt plus the cookie retry is roughly 2× yt-dlp's ~2.3s, which is still under the
  chain's 8s per-attempt timeout. If logs show timeouts, give yt-dlp its own timeout via `ChainOptions`.

### `InnertubeProvider` / Config

- Drop `cookiesPath` from `InnertubeOptions` and stop reading the file in `create()`. `cookieHeaderFromNetscape`
  and its test become unused: delete them.
- `Config`: the `YOUTUBE_COOKIES_PATH` doc comment changes to "yt-dlp only, retried for age-restricted videos".
  Keep `config.youtube.cookiesPath`. `.env.example` gets the same wording.

### Reason + message

- `UNAVAILABLE_REASONS` (in `@hovorylka/shared` `playerErrors.ts` since F04) gains `cookies_rejected`.
  `classifyUnavailableReason` never returns it: only the yt-dlp resolver sets it. `mostSpecific` already
  prefers any non-`unknown` reason.
- Messages map (`PLAYER_ERROR_MESSAGES` in shared; `age_restricted` already exists since F04):
  - `age_restricted`: "This video is age-restricted and the bot isn't logged in to YouTube."
  - `cookies_rejected`: "This video is age-restricted and the bot's YouTube login has expired. Ask the bot
    owner to refresh the cookies."
- Warn log (once per failure, never the file contents):
  `{ sourceId, cookiesPath } "YouTube rejected the cookies: re-export them (see F13 runbook)"`.

### Operator runbook (also goes into `apps/bot/README.md`)

1. Create a **separate** Google account. Make sure it can watch an age-restricted video in a normal browser
   (complete YouTube's age verification if asked).
2. Open a **private/incognito** window, log into that account on youtube.com, then open
   `https://www.youtube.com/robots.txt` in the same tab. It should be the only private tab.
3. Export `youtube.com` cookies with a cookies.txt extension (Netscape format). Not `--cookies-from-browser`,
   which can't see private sessions.
4. **Close the private window** and never open that session in a browser again.
5. Save the file as `secrets/youtube-cookies.txt` and set `YOUTUBE_COOKIES_PATH`. Prod: see F12.
6. When users see the "login has expired" message or the warn log appears, repeat steps 2–5.

## Implementation steps

1. [x] `ResolveHints` + chain passes `priorReasons` (tests: hints reach the second resolver).
2. [x] `Mutex` in `core/` + tests.
3. [x] `YtDlpStreamResolver`: anonymous-first, cookie retry, `ageMemo`, pipe-mode temp copy, `cookies_rejected`.
4. [x] Remove cookies from `InnertubeProvider`. Delete `cookies.ts` + test.
5. [x] `cookies_rejected` reason, messages, Config/`.env.example` comments.
6. [x] Docs: runbook in `apps/bot/README.md`, env notes in `apps/bot/CLAUDE.md`, F12 mount, this spec's status.
7. [ ] Manual check (owner, live) with a real age-restricted video: no cookies, valid cookies, then a deliberately broken
   cookies file.

## Acceptance criteria

- A normal (non-restricted) track: yt-dlp, if used at all, runs **without** `--cookies`, and youtubei.js
  never sends a `Cookie` header.
- An age-restricted track with valid cookies plays. Logs show the anonymous failure, then the cookie retry
  succeeding (or going straight to cookies when youtubei.js already reported `age_restricted`).
- Replaying the same age-restricted track goes straight to cookies (memo).
- With an invalid/expired cookies file: the user gets the "login has expired" message, there's one warn log,
  and the bot keeps running other guilds.
- Without `YOUTUBE_COOKIES_PATH`: the same behaviour as today (`age_restricted` message).
- Two guilds resolving age-restricted tracks at once never run two cookie-using `--get-url` processes at the same time.

## Testing

- `YtDlpStreamResolver` with a fake `ProcessRunner`: asserts on args (`--cookies` present/absent),
  retry only on `age_restricted`, no retry on `bot_check`/`removed`, `cookies_rejected` on a failed retry,
  hint short-circuit, memo hit, pipe-mode temp file created and removed on `dispose()`.
- `StreamResolverChain`: `priorReasons` accumulate in order.
- `Mutex`: FIFO, release on throw.

## Risks & gotchas

- **Account ban.** Possible but unlikely at this volume. That's why it's a separate account. Never put your main account's cookies here.
- **The cookies file is a login.** Never commit it, never log its contents, and keep it in `secrets/` (gitignored) or outside the repo.
- **Write-back races.** Covered by the mutex (url mode) and temp copies (pipe mode). Anything else that
  writes the file (manual edits while the bot runs) can still clobber it: stop the bot or just
  replace the file between plays.
- **Classification drift.** Age-restriction detection depends on yt-dlp's error text (`REASON_PATTERNS`).
  If YouTube or yt-dlp rewords it, retries silently stop. Keep the pattern test fixtures current.
- **Some age-restricted videos also need a PO token** or are blocked for embedded/TV clients. yt-dlp
  handles this itself, so nothing to do unless logs show it.
- **Region-based age verification.** If YouTube asks the account to verify age again, cookies "work" but
  playback still fails as age-restricted, which shows up as `cookies_rejected`. The runbook's step 1 covers it.

## Open questions

- How long do the private-window cookies actually last on this setup? Record the observed lifetime here
  after a few weeks.
