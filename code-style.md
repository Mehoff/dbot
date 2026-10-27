# Hovorylka code style

Rules for every code change in this repo, human or agent. They describe how the existing code is
already written. When this file and the surrounding code disagree, ask. Formatting is Biome's job
(`bun run lint:fix`), so this file covers what a formatter can't.

## Scope of a change

- Do the task. Small, obvious fixes (typos, a clear bug) in files you're already editing are fine.
  List them in the summary. No drive-by refactors, renames or reformatting.
- Delete code that a change makes unused: functions, exports, files, tests, env vars, docs. No compat
  shims, `@deprecated` aliases, `_unused` names or `// removed X` comments. Git has the history.
- **New npm dependencies need the owner's OK first**, with the reason and the alternatives considered.
  Prefer Bun/Node built-ins and deps already in the workspace.
- Specs and docs move with the code: tick the spec steps, update `Status`, and update the app's `CLAUDE.md`
  when its layout, env or rules change.

## Comments

- Comment the **why**: constraints, gotchas, YouTube/Discord quirks, why the obvious approach is wrong.
  Never restate what the code does.
- One-line `/** ... */` on an export, field or schema entry when its name isn't enough (units, format,
  who sets it). No `@param`/`@returns` boilerplate.

```ts
/** Epoch ms, when the resolver knows it (googlevideo `expire` param). */
expiresAt?: number;

// Lost the race: don't leak the process behind a late pipe stream.
if ((timedOut || signal.aborted) && stream.kind === "pipe") stream.dispose();
```

## Types and validation

- Validate at boundaries only: env (`Config`/`env.ts`), Discord input, Redis/bridge payloads, external API
  responses. Use zod there. Inside, **trust the types**: no redundant null checks, impossible-branch
  handling or "just in case" try/catch.
- zod schemas are the source of truth: `FooSchema` + `type Foo = z.infer<typeof FooSchema>`.
- Explicit return types on exported functions and public methods. Inference is fine for locals and private helpers.
- No `any`, no non-null `!`. An `as` cast needs a comment saying why it's safe.
- Closed sets are `as const` arrays + a derived union, not `enum`:
  `export const UNAVAILABLE_REASONS = [...] as const; type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];`
- Imports: relative with the `.ts` extension, `import type` / inline `type` for type-only imports
  (`verbatimModuleSyntax`). Workspace packages by name (`@hovorylka/shared`). No default exports, except
  where a tool requires one (drizzle config, Next pages/layouts).

## Errors

- Expected failures are values: `Result` (`ok()`/`err()`) from `PlayerController`, or typed errors
  (`StreamUnavailableError` with a `reason`) at I/O seams.
- Unexpected errors propagate to **one catch at the edge** of each entry point (interaction handler,
  bridge consumer, pipeline event), which logs and tells the user. No catch-log-rethrow in between.
  A local `catch` only when it recovers (retry, fallback, cleanup) or converts to a typed error.
- User-facing text comes from one messages map (F04/F06), never ad-hoc strings at the call site.

## Structure

- Classes for anything with state or dependencies: constructor injection via `private readonly` params,
  wired by hand in the composition root. Constructors do no I/O (`start()` + `Lifecycle` does).
- Plain functions for pure helpers (parsing, formatting, arg building), in camelCase files named after them.
- Interfaces for I/O seams and the plug points the specs name (`MusicSource`, `StreamResolver`,
  `ProcessRunner`, `RedisConnection`). Otherwise write concrete code, and extract shared code
  at the **third** occurrence, not before. No factories, generic base classes or `I`-prefixed interfaces for a single implementation.
- Split a function when the piece gets a meaningful name or is reused, not to hit a line count. Prefer
  early returns/`continue` over nesting.
- Named constants for tunables (`const EVAL_TIMEOUT_MS = 2_000`), with numeric separators. Options
  objects with defaults for things tests need to override (`now`, `timeoutMs`).
- Bun-only APIs only behind their adapters (`ProcessRunner`, `RedisConnection`). Redis keys only via `keys.*`.

## Naming

- Short domain words: `track`, `guild`, `resolver`, `ctx`, `log`, `err` (in log objects). No
  `Manager`/`Helper`/`Util`/`Data` suffixes unless the class really manages something (`GuildPlayerManager`).
- Files: PascalCase for a file whose main export is a class/interface (`StreamResolverChain.ts`), camelCase
  for function modules (`ffmpegArgs.ts`). Tests sit next to the file as `*.test.ts`, with fixtures in `__fixtures__/`.

## Logging

- pino, structured: a context object first, then a short sentence-case message without a trailing period.
  Use `logger.child({ component })` / `child({ sourceId })` instead of repeating fields.
- `info`: lifecycle and state changes. `debug`: per-step detail. `warn`: degraded but working. `error`: the edge catch.
- Never log secrets, tokens, cookie values or full env. Booleans like `cookies: true` are fine.

```ts
log.warn(
  { resolver: resolver.name, reason: unavailable.reason, err: unavailable.message },
  "Stream resolver failed",
);
```

## Tests

- `bun test`, `describe` per unit, one `test` per observable behaviour, named as a sentence
  (`"falls back when a resolver fails"`).
- Fake I/O with small hand-written classes implementing the interface (`FakeResolver`), not `mock()` with
  call-count assertions on internals. Silent logger: `pino({ level: "silent" })`.
- Test pure logic, state machines, schemas and seams. Skip trivial getters and composition glue.
- Inject time and randomness (`now`, `random`) rather than mocking globals.

## Commits

- Conventional prefix, imperative summary: `feat: ...`, `fix: ...`, `docs: ...`, `refactor: ...`, `test: ...`, `chore: ...`.
