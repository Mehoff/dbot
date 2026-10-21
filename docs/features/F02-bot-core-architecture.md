# F02: Bot core architecture (OOP skeleton)

**Status:** Done (2026-10-21) · **Apps:** bot · **Depends on:** F01

> **Implementation notes**
> - `Actor` is defined once in `@hovorylka/shared` (`ActorSchema`, zod) instead of locally in the bot,
>   so F06 reuses it as-is. `SnowflakeSchema` lives there too (also used by `Config`).
> - `main.ts` exports `buildApp(config, logger)` (no I/O in constructors) and only runs `main()` under
>   `import.meta.main`. `register-commands.ts` builds the same graph to read the command list, so adding
>   a command really is one line in `buildApp`.
> - `bootstrap.ts` is shared by both entry points: it parses env (prints the zod error and exits 1) and creates the logger.
> - pino-pretty is a dev dependency, loaded with a dynamic import only when `NODE_ENV !== "production"`, and used
>   as an in-thread stream instead of a transport worker.
> - Expected handler errors use `UserFacingError` (message shown to the user as-is). Anything else is logged and
>   answered with a generic ephemeral message. `CommandContext.requireGuild()` throws it.
> - `CommandRegistry.toJSON()` sets `contexts: [Guild]` for `guildOnly` commands. `/ping` and `/8ball` are
>   `guildOnly = false` to keep their old reach (DMs).
> - `Lifecycle` stops components in reverse with a 10s timeout each. A second Ctrl+C forces exit 1.
> - `bun run register --clear-global` (with `DEV_GUILD_ID` set) also wipes global commands. Use it once to remove
>   the global `/ping` and `/8ball` the old script registered, which otherwise still show up twice in the dev guild.
> - New env: `NODE_ENV` (`development` | `production` | `test`, default `development`).

## Goal

Replace the single-file script with a class-based, multi-guild-ready skeleton: config,
logging, client, command/component/event registries, command registration, graceful shutdown.
The existing `/ping` and `/8ball` commands get ported onto it. No music yet.

## Locked decisions

- OOP: classes with constructor injection, wired by hand in the composition root `src/main.ts`.
  No DI framework and no decorators.
- discord.js v14. Intents: `Guilds`, `GuildVoiceStates` only (no privileged intents).
- Slash commands are registered by a **separate script** (`bun run register`), not on every boot.
  Guild-scoped when `DEV_GUILD_ID` is set (instant updates), global otherwise. Never both at once:
  the current code does both and shows duplicate commands.
- Env validated with zod in a `Config` class. A missing or invalid value crashes the boot with a readable message.
- Logging: pino (JSON in prod, pretty in dev), with a child logger per guild (`logger.child({ guildId })`).

## Design

```
src/
├─ main.ts                       # composition root + shutdown hooks
├─ register-commands.ts          # entry for `bun run register`
├─ core/
│  ├─ Config.ts                  # zod-parsed env, typed getters
│  ├─ Logger.ts                  # pino factory
│  ├─ HovorylkaClient.ts         # extends Client; holds intents/partials setup
│  ├─ Result.ts                  # Result<T, E> + helpers (ok, err)
│  └─ Lifecycle.ts               # Startable/Stoppable interfaces, ordered shutdown
├─ discord/
│  ├─ commands/
│  │  ├─ SlashCommand.ts         # abstract: data (SlashCommandBuilder), execute(ctx), autocomplete?(ctx)
│  │  ├─ CommandRegistry.ts      # register(cmd), get(name), toJSON()
│  │  ├─ CommandContext.ts       # wraps ChatInputCommandInteraction: guild, member, voiceChannel, reply helpers
│  │  └─ fun/PingCommand.ts, fun/EightBallCommand.ts
│  ├─ components/
│  │  ├─ ButtonHandler.ts        # abstract: prefix (e.g. "player"), handle(interaction, args)
│  │  └─ ComponentRegistry.ts    # routes customId "prefix:action:arg" to a handler
│  └─ events/
│     ├─ DiscordEvent.ts         # abstract<K extends keyof ClientEvents>: name, once, execute(...args)
│     ├─ EventRegistry.ts        # binds events to the client
│     ├─ ReadyEvent.ts
│     └─ InteractionCreateEvent.ts  # dispatch: chat input → CommandRegistry, autocomplete, buttons → ComponentRegistry
└─ (music/, bridge/, persistence/ come in later features)
```

Key contracts:

```ts
export abstract class SlashCommand {
  abstract readonly data: SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder;
  readonly guildOnly: boolean = true;
  abstract execute(ctx: CommandContext): Promise<void>;
  autocomplete?(interaction: AutocompleteInteraction): Promise<void>;
}
```

- `InteractionCreateEvent` wraps every handler in try/catch. On an error it logs with guildId/user/command
  and replies (or follows up if already deferred) with a generic ephemeral error.
  One guild's failure never crashes the process.
- Add `process.on("unhandledRejection")` logging. On SIGINT/SIGTERM, `Lifecycle` stops components
  in reverse order (later: persist player state, destroy voice connections, quit Redis, destroy the client).
- `CommandContext` exposes `requireGuild()`, `memberVoiceChannel()` and `actor` (`{ userId, displayName }`).
  `actor` is the same `Actor` shape the bridge uses (F06), so `PlayerController` gets the same input
  from both entry points.

## Implementation steps

1. Add deps: `pino`, `pino-pretty` (dev), `zod`. Create `Config` with `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`,
   `DEV_GUILD_ID?`, `LOG_LEVEL`, and leave room for the Redis/DB/audio settings added later.
2. Implement `core/*`, then the registries, abstract bases and `InteractionCreateEvent`.
3. Port `/ping` and `/8ball` as classes (keep their replies and the answer list exactly as they are).
4. `register-commands.ts`: builds the `CommandRegistry` without logging in and PUTs via REST (guild or global).
5. `main.ts`: build the graph, bind events, log in, register shutdown handlers.
6. Delete the old `src/index.ts`. Scripts: `dev` (`bun --watch src/main.ts`), `start`, `register`, `typecheck`, `test`.

## Acceptance criteria

- `bun run register` with `DEV_GUILD_ID` set registers guild commands only. Without it, global only.
- `/ping` and `/8ball` behave as before, in two different guilds at the same time.
- A command that throws gives the user an ephemeral error, and the bot keeps serving others.
- Ctrl+C shuts down cleanly (client destroyed, process exits 0).
- Adding a new command = a new class + one line in the composition root.

## Testing

- `CommandRegistry`/`ComponentRegistry`: registration, duplicate-name rejection, customId parsing.
- `Config`: valid/invalid env cases.

## Risks & gotchas

- Global command propagation can take a while. Use `DEV_GUILD_ID` while developing.
- Keep the `customId` format stable (`<prefix>:<action>[:<arg>]`, ≤100 chars). F07 depends on it.

## Open questions

None. Defaults chosen above.
