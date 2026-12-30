# hovorylka-bot (`apps/bot`)

The Discord bot half of Hovorylka. It joins voice channels and plays music from YouTube Music
in many guilds at the same time. It is the **single owner of playback state**, and it exposes
that state and accepts commands over Redis so the dashboard (`apps/board`) can control it.

Read the workspace root `CLAUDE.md` and `docs/features/README.md` first. The specs that
mainly concern this app are F02–F07 and F11.

## Current state

F02 (skeleton), F03 (audio engine) and F04 (player + queue) are done. Playback is controlled through
`PlayerController` (`player/`). F07 added every music slash command (`discord/commands/music/`, `/play` with
autocomplete) and the self-updating Now Playing panel with buttons (`discord/panel/`). F06's bot side (`bridge/`) publishes snapshots,
notices, the guild directory and a heartbeat, and runs board commands from the Redis stream. F05 (`persistence/`)
saves every snapshot to Redis and restores players (queue, position, voice channel) on boot. F11 (`history/`) records
every playback start/end in Postgres (`play_history`); optional, off without `DATABASE_URL`. F18 (`events-log/`) writes failures to
`bot_events` the same way.

```
src/
├─ main.ts                # composition root: buildApp() + main() (only under import.meta.main)
├─ register-commands.ts   # `bun run register` (builds the graph, PUTs commands, no login)
├─ bootstrap.ts           # env → Config (exit 1 on error) + logger, shared by both entries
├─ core/                  # Config, Logger, HovorylkaClient, Lifecycle, Result,
│                         # ProcessRunner (Bun.spawn adapter), RedisConnection (Bun.redis adapter), streamReply
├─ history/              # F11: PlayHistoryRepository (Drizzle on bun-sql, `core/Database.ts`), PlayHistoryRecorder
│                         # (trackStarted/trackEnded → rows, retries, rate-limited outage logs, closes crash leftovers;
│                         # F19: a back-to-back repeat of the same item bumps play_count instead)
├─ events-log/            # F18: BotEventRecorder (failures, stream trouble, leaving, starts → `bot_events`, 30 days), YouTubeFailures (lookups), sanitizeMessage
│                         # (every guild member can read the messages: no URLs or addresses)
├─ persistence/           # F05: PlayerStateStore (snapshot SET/TTL, active set, 5s position checkpoints, final save),
│                         # planRecovery (pure boot decision), PlayerRecoveryService (restore + rejoin on boot)
├─ bridge/                # F06: PlayerEventPublisher (snapshot save + PUBLISH, notices), GuildDirectoryPublisher
│                         # (botGuilds + guildMeta), BotHeartbeat, BridgeCommandConsumer (stream → dispatchCommand
│                         # → PlayerController → reply), guildMeta (Guild → GuildMeta)
├─ discord/
│  ├─ UserFacingError.ts  # throw it from a handler to show its message to the user (ephemeral); `unwrap(result)` for PlayerController results
│  ├─ actor.ts            # actorOf(interaction): the Actor PlayerController takes
│  ├─ cards/              # F16: Components V2 cards (pure): card (tones, payloads), format, trackCards, playerCards,
│  │                      # panelCards (F07: Now Playing panel + /queue pages, from a PlayerSnapshot)
│  ├─ commands/           # SlashCommand, CommandContext, CommandRegistry, fun/*, music/* (MusicCommand base, one file
│  │                      # per command, autocompleteChoices: `ytm:<videoId>` picks, queue positions)
│  ├─ components/         # ButtonHandler, ComponentRegistry, customId (`<prefix>:<action>[:<arg>]`),
│  │                      # PlayerButtonHandler (`player:*`, panel), QueueButtonHandler (`queue:page:<n>`),
│  │                      # PlayPromptButton (`play:<answer>:<promptId>`, F14)
│  ├─ prompts/            # F14/F15: PlayPrompts (in-memory `/play` questions: take-once, 60s expiry, reopen for
│  │                      # the next question), applyAnswer, questionsFor (kept queue first, then playlist)
│  ├─ panel/              # F07: NowPlayingPanelManager (one message per guild, ≤1 edit/2s, re-attach via `keys.panel`),
│  │                      # PanelMessenger (Discord send/edit/delete seam), panelControls (loop cycle, volume step)
│  └─ events/             # DiscordEvent, EventRegistry, ReadyEvent, InteractionCreateEvent, VoiceStateUpdateEvent
├─ player/
│  ├─ PlayerController.ts # the ONLY control entry point: authorize, pick the voice channel, resolve, delegate
│  ├─ GuildPlayer.ts      # per guild: state machine, op mutex, loop/advance rules, stateChanged, toSnapshot
│  ├─ GuildPlayerManager.ts # Map<guildId, GuildPlayer>, "created" event for per-player wiring, shutdown
│  ├─ TrackQueue.ts       # pure queue (+ QueueItem with uuid v7 id)
│  ├─ IdleWatcher.ts      # idle / alone auto-leave timers (alone pauses, rejoin resumes)
│  ├─ Autoplay.ts         # F22: on `queueEnded`, picks a similar song (seed = last song a person picked) → continueWith
│  └─ playerError.ts      # PlayerError { code, message } from the shared messages map
└─ music/
   ├─ Track.ts            # Track value object (zod) + ResolvedInput
   ├─ sources/            # MusicSource, MusicSourceRegistry, youtube/ (mapping, Innertube; URL parsing is `parseYouTubeUrl` in @hovorylka/shared)
   ├─ streams/            # StreamResolver, StreamResolverChain, Youtubei- and YtDlpStreamResolver
   ├─ warp/               # F17: UnblockingStreamSource (wraps the chain for players: bot check → reset → retry), WarpResetter (control
   │                      # video, pause in `keys.warpReset`), WarpSchedule (nightly), WarpControl (`docker/warp/control.sh`)
   ├─ search/SearchCache.ts
   ├─ related/RelatedCache.ts # F21: similar songs per track, 2h in Redis
   ├─ voice/VoiceSession.ts   # per guild: join/move/leave, reconnect, kick detection
   └─ audio/              # AudioPipeline (per guild: ffmpeg → PCM → AudioPlayer), ffmpegArgs, BinaryCheck
```

- Add a command: a `SlashCommand` subclass + one `.register(...)` line in `buildApp`, then `bun run register`.
- Player commands: call `PlayerController`, and on `!result.ok` throw `UserFacingError(result.error.message)`.
  Never write error text at the call site: it comes from `PLAYER_ERROR_MESSAGES` in `@hovorylka/shared`.
- Every message to a user is a **card** (F16): build it in `discord/cards/` and send it with
  `ctx.reply(card, { ephemeral })`. No plain `content` or classic embeds. Escape YouTube text with `escapeText`.
  Cards send `allowedMentions: { parse: [] }`, so mentions render without pinging anyone.
- Per-player listeners (persistence, bridge, panel) attach in `players.on("created", ...)` in `buildApp`
  and subscribe to `GuildPlayer`'s `stateChanged` / `trackStarted` / `trackEnded` / `trackFailed` / `left`.
- `core/ids.ts` (`newId`, uuid v7) is the only place that calls `Bun.randomUUIDv7`.
- Constructors must not do I/O. Anything that connects goes in `start()` and gets added to `Lifecycle`.

## Stack

- Bun 1.4.x runtime (see the gate note below), TypeScript strict
- discord.js v14 (intents: `Guilds`, `GuildVoiceStates`; no privileged intents)
- `@discordjs/voice` 0.19 + DAVE E2EE (`@snazzah/davey`), **`opusscript`** for opus, native AES-256-GCM
- `youtubei.js` 18 for YouTube Music search/metadata/streams, `yt-dlp` binary as fallback stream resolver
- Redis via `Bun.redis` / `RedisClient`, Postgres via Drizzle (`drizzle-orm/bun-sql`) using `@hovorylka/db`
- `@hovorylka/shared` for the bridge contract
- pino for logging

> **Bun + voice gate: passed (2026-10-21, Bun 1.4.3).** UDP, `aead_aes256_gcm_rtpsize` and DAVE v1 work, and the audio
> was confirmed audible (`scripts/voice-spike.ts`). Don't add `@discordjs/opus`: it has no prebuild for Bun's Node ABI and
> fails to load. prism-media falls back to `opusscript`.

### System binaries

- **ffmpeg** (required: startup fails without it) and **yt-dlp** (fallback: only warns), on PATH or via
  `FFMPEG_PATH` / `YTDLP_PATH`. On Windows: `winget install Gyan.FFmpeg yt-dlp.yt-dlp`.
- yt-dlp needs a JS runtime (**deno**) on PATH for YouTube's challenges. The winget yt-dlp package installs it.

### YouTube gotchas (expect these to change)

- youtubei.js runs YouTube's decipher script through our sandboxed `vm` evaluator (`InnertubeProvider`).
- Stream clients are tried in `YOUTUBEI_CLIENTS` order. Only `VISIONOS` serves whole files without a PO token (2026-10).
  If playback breaks, try other clients or set `YOUTUBE_PO_TOKEN`, then fall back to `DISABLE_RESOLVERS=youtubei`.
- yt-dlp's URLs answer 403 until `available_at` (~6s after the lookup): the resolver waits for it. Don't go back to `--get-url`.
- `YOUTUBE_PROXY_URL` (HTTP only) must cover every YouTube request: use `InnertubeProvider.fetch`, yt-dlp `--proxy`, and `proxyUrl` on
  the resolved stream for ffmpeg. URLs are bound to the IP that asked, so one direct request breaks playback. Production uses WARP (F12).
- Is YouTube blocking this IP? Look for `"reason":"bot_check"` in the logs (`youtubei client failed`, `Stream resolver failed`,
  `Track metadata is restricted`). A bare HTTP 403 is a different problem.
  With WARP the bot reconnects it for a new address by itself (F17); all guilds share that address, so a reset cuts every stream.
- YouTube sends some videos in bursts with sub-second gaps (seen on `2bZQOXiWsy4`). `AudioPipeline` raises `maxMissedFrames` for that:
  with the library's default a 100ms gap ends the track, and ffmpeg's log says `Broken pipe`.
- Never test a stream URL by fetching its first bytes: googlevideo serves those to blocked clients too. Probe the end.
- Cookies (F13, `YOUTUBE_COOKIES_PATH`) go to **yt-dlp only**, and only to retry an `age_restricted` failure (or when
  youtubei.js already said so, or the video is in the 1h age memo). youtubei.js is always anonymous. A cookie retry that
  still fails is `cookies_rejected` (re-export them: runbook in `README.md`). Cookie runs hold a `Mutex` (url mode) or use a
  temp copy (pipe mode) because yt-dlp writes the jar back to the file.

## Architecture (OOP)

Composition root `src/main.ts` builds everything by hand (constructor injection, no DI container):

```
Config ─┬─ Logger
        ├─ HovorylkaClient (extends discord.js Client)
        ├─ CommandRegistry ── SlashCommand subclasses (PlayCommand, SkipCommand, ...)
        ├─ ComponentRegistry ── ButtonHandler subclasses (now-playing panel buttons)
        ├─ EventRegistry ── DiscordEvent subclasses (ready, interactionCreate, voiceStateUpdate, ...)
        ├─ MusicSourceRegistry ── YouTubeMusicSource
        ├─ StreamResolverChain ── YoutubeiStreamResolver → YtDlpStreamResolver
        ├─ GuildPlayerManager ── GuildPlayer (per guild) ── TrackQueue, VoiceSession, AudioPipeline
        ├─ PlayerController   ◀── the ONLY entry point for control (Discord + bridge)
        ├─ PlayerStateStore (Redis snapshots) / PlayerEventPublisher (pub/sub)
        ├─ BridgeCommandConsumer (Redis stream → PlayerController)
        ├─ NowPlayingPanelManager, IdleWatcher
        └─ PlayHistoryRepository (Postgres)
```

Rules:
- Classes for anything with state or dependencies. Plain functions only for pure helpers (formatting, parsing).
- Commands, buttons and bridge consumers stay thin: validate input, call `PlayerController`, render the result.
- `PlayerController` methods return a typed `Result` (`{ ok: true, ... } | { ok: false, error: PlayerError }`)
  instead of throwing for expected failures (nothing playing, user not found, etc.).
- Every player mutation goes through `GuildPlayer`, which emits a change event. Persistence,
  pub/sub and the Discord panel subscribe to that event. Never call them ad hoc.
- Never keep stream URLs past playback: resolve the stream at play time, because YouTube URLs expire and are IP-bound.

## Commands (Bun)

- `bun install`, `bun run dev` (`bun --watch src/main.ts`), `bun test`
- `bun run register` registers slash commands (guild-scoped if `DEV_GUILD_ID` is set, else global).
  `--clear-global` also wipes global commands (to remove stale duplicates)
- Bun loads `.env` automatically, so don't use dotenv
- Bun APIs go through adapters: child processes via `ProcessRunner`, Redis via `RedisConnection`. Don't call
  `Bun.spawn`/`Bun.redis` elsewhere (keeps a Node switch cheap and lets tests fake them)
- `bun scripts/voice-spike.ts [--file x.mp3] [--channel id]`: standalone voice check (no Redis, no music stack)
- `bun run bridge <action> <guildId> [args] [--user id] [--channel id]`: send one bridge command to the running bot
  and print the reply. `bun run bridge watch <guildId>` prints that guild's player events
- Redis connections: `redis` (everything) and `redis-stream` (blocking XREADGROUP only). A subscribed connection
  can't run other commands, so anything that subscribes needs its own `RedisConnection`
- Docs for Bun APIs: `node_modules/bun-types/docs/**.mdx`

## Env

See `.env.example`: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DEV_GUILD_ID` (optional),
`REDIS_URL`, `DATABASE_URL` (optional, F11 history), `YOUTUBE_COOKIES_PATH` (optional, F13: yt-dlp, age-restricted only), PO token settings (optional, F03),
`IDLE_TIMEOUT_SECONDS`, `ALONE_TIMEOUT_SECONDS`, `DEFAULT_VOLUME`, `LOG_LEVEL`, `NODE_ENV`. `BOARD_URL` (optional, F07: the panel's "Open dashboard" button).
As of F03 `Config` has `DISCORD_*`, `DEV_GUILD_ID`, `LOG_LEVEL`, `NODE_ENV`, `REDIS_URL`, `FFMPEG_PATH`,
`YTDLP_PATH`, `YTDLP_MODE`, `YOUTUBE_COOKIES_PATH`, `YOUTUBE_PO_TOKEN`, `YOUTUBE_VISITOR_DATA`, `YOUTUBE_PROXY_URL`, `WARP_CONTROL_URL` (F17), `YOUTUBEI_CLIENTS`,
`DISABLE_RESOLVERS` and `MAX_PLAYLIST_TRACKS`. F04 added `DEFAULT_VOLUME` (0–150), `MAX_QUEUE_SIZE`,
`IDLE_TIMEOUT_SECONDS` and `ALONE_TIMEOUT_SECONDS` (`config.player`). Redis must be running (`bun run dev:infra`): startup fails without it.
