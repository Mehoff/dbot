# hovorylka-bot (`apps/bot`)

The Discord bot half of Hovorylka. It joins voice channels and plays music from YouTube Music
in many guilds at the same time. It is the **single owner of playback state**, and it exposes
that state and accepts commands over Redis so the dashboard (`apps/board`) can control it.

Read the workspace root `CLAUDE.md` and `docs/features/README.md` first. The specs that
mainly concern this app are F02–F07 and F11.

## Current state

F02 is done: the OOP skeleton (`core/`, `discord/`) with `/ping` and `/8ball` ported as
`SlashCommand` subclasses. No music yet (F03+).

```
src/
├─ main.ts                # composition root: buildApp() + main() (only under import.meta.main)
├─ register-commands.ts   # `bun run register` (builds the graph, PUTs commands, no login)
├─ bootstrap.ts           # env → Config (exit 1 on error) + logger, shared by both entries
├─ core/                  # Config, Logger, HovorylkaClient, Lifecycle, Result
└─ discord/
   ├─ UserFacingError.ts  # throw it from a handler to show its message to the user (ephemeral)
   ├─ commands/           # SlashCommand, CommandContext, CommandRegistry, fun/*
   ├─ components/         # ButtonHandler, ComponentRegistry, customId (`<prefix>:<action>[:<arg>]`)
   └─ events/             # DiscordEvent, EventRegistry, ReadyEvent, InteractionCreateEvent
```

- Add a command: a `SlashCommand` subclass + one `.register(...)` line in `buildApp`, then `bun run register`.
- Constructors must not do I/O. Anything that connects goes in `start()` and gets added to `Lifecycle`.

## Stack

- Bun 1.4.x runtime (see the gate note below), TypeScript strict
- discord.js v14 (intents: `Guilds`, `GuildVoiceStates`; no privileged intents)
- `@discordjs/voice` + DAVE E2EE support (`@snazzah/davey`), an opus encoder, ffmpeg
- `youtubei.js` for YouTube Music search/metadata/streams, `yt-dlp` binary as fallback stream resolver
- Redis via `Bun.redis` / `RedisClient`, Postgres via Drizzle (`drizzle-orm/bun-sql`) using `@hovorylka/db`
- `@hovorylka/shared` for the bridge contract
- pino for logging

> **Bun + voice gate:** F03 starts with a spike that proves `@discordjs/voice` works under
> Bun (UDP via `node:dgram`, DAVE, opus). If it doesn't, the bot runs on Node (`tsx`) and
> this file must be updated. Don't build on top of voice before the spike passes.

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
- Prefer Bun APIs: `Bun.redis`/`RedisClient`, `Bun.sql`, `Bun.file`, `Bun.$`, `Bun.spawn` (ffmpeg/yt-dlp child processes)
- Docs for Bun APIs: `node_modules/bun-types/docs/**.mdx`

## Env

See `.env.example`: `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DEV_GUILD_ID` (optional),
`REDIS_URL`, `DATABASE_URL`, `YOUTUBE_COOKIES_PATH`/PO token settings (optional, F03),
`IDLE_TIMEOUT_SECONDS`, `ALONE_TIMEOUT_SECONDS`, `DEFAULT_VOLUME`, `LOG_LEVEL`, `NODE_ENV`.
As of F02 only `DISCORD_*`, `DEV_GUILD_ID`, `LOG_LEVEL` and `NODE_ENV` exist in `Config`.
