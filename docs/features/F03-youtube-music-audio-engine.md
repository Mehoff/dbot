# F03: YouTube Music audio engine

**Status:** Done (2026-10-22). Not yet verified live: two guilds at once (bot is in one guild) and the network-drop recovery (covered by unit tests only) · **Apps:** bot · **Depends on:** F02

> **Implementation notes**
> - **Bun voice gate: passed** on Bun 1.4.3 / Windows (`scripts/voice-spike.ts`): Ready in ~0.9s over UDP,
>   `aead_aes256_gcm_rtpsize` via native `node:crypto`, DAVE protocol v1 via `@snazzah/davey` 0.1.12, audible.
>   `@discordjs/opus` has **no prebuild for Bun's Node ABI (v147)**, so the bot uses **`opusscript`**. The bot stays on Bun.
> - **youtubei.js 18.2 needs a JS evaluator** for deciphering. `InnertubeProvider` installs one that runs YouTube's
>   player script in an empty `node:vm` context with a 2s timeout (remote code never runs in our globals).
> - **Client choice is the fragile part.** As of 2026-10 only the **`VISIONOS`** client gets whole files without a PO token.
>   ANDROID_VR/IOS/YTMUSIC/TV get the first ~1 KB, then 403. The default is `YOUTUBEI_CLIENTS=VISIONOS,ANDROID_VR`.
>   Each URL is probed on its **last KB** (`probeRange`), so a blocked client falls through instead of failing in ffmpeg.
>   Metadata (`getBasicInfo`) still works on ANDROID_VR.
> - yt-dlp needs a JS runtime (**deno**) on PATH for YouTube's challenges. winget's `yt-dlp.yt-dlp` installs it.
> - `AudioPipeline.play()` keeps the current track playing until the new stream resolves. A failed request leaves playback
>   untouched, and a newer `play()`/`stop()` aborts an in-flight resolve (`PlaybackError`).
> - Bun-specific APIs sit behind `ProcessRunner` (`BunProcessRunner`) and `RedisConnection`. `SearchCache` fails soft
>   when Redis is down. `keys.searchCache()` was added to `@hovorylka/shared`.
> - `BinaryCheck` fails startup without ffmpeg and only warns without yt-dlp.
> - Temporary dev commands `/debugplay`, `/debugvolume`, `/debugstop` (only with `DEV_GUILD_ID`) go through
>   `DebugPlayback`. **F04 deletes `discord/commands/debug/`**.
> - Measured (dev machine, residential IP): youtubei ≈ 0.2–0.3s resolve and 1.4s command → audio; yt-dlp ≈ 2.3s resolve
>   and 4.3s command → audio; mid-track volume is instant; 0 leftover ffmpeg/yt-dlp processes after repeated skips.
> - New env: `REDIS_URL`, `FFMPEG_PATH`, `YTDLP_PATH`, `YTDLP_MODE`, `YOUTUBE_COOKIES_PATH`, `YOUTUBE_PO_TOKEN`,
>   `YOUTUBE_VISITOR_DATA`, `YOUTUBEI_CLIENTS`, `DISABLE_RESOLVERS`, `MAX_PLAYLIST_TRACKS`.
> - PO token _generation_ (`bgutils-js`) is not implemented: only a static `YOUTUBE_PO_TOKEN` is passed through. Add it
>   if VISIONOS stops working.

## Goal

Turn a user query or URL into audio in a Discord voice channel, reliably, for many guilds at
once, with the YouTube-specific failure modes (expired/IP-bound URLs, signature deciphering,
PO tokens, throttling, age/region blocks) contained behind interfaces. They will keep
changing, so swapping or adding a resolver must not touch player code.

## Locked decisions

- The bot runs on **Bun** (the voice gate passed), with `opusscript` as the opus encoder.
- A `watch?v=X&list=Y` URL enqueues just X by default. `MusicSource.resolve(input, { playlist: true })` takes the
  whole list, which is what `/play playlist:true` (F07) and the dashboard's "add whole playlist" (F10) use.
- In-process voice: `@discordjs/voice` (latest) inside the bot process. No Lavalink.
- `youtubei.js` (latest) for **search, metadata, playlists** (YouTube Music endpoints) and as the
  **primary stream resolver**.
- `yt-dlp` (standalone binary, pinned via env `YTDLP_PATH`) as the **fallback stream resolver**.
  It's the most aggressively maintained extractor, so it is the safety net when youtubei.js breaks after a YouTube change.
- `ffmpeg` (system binary, `FFMPEG_PATH`) decodes the stream to raw PCM s16le 48kHz stereo, and
  `@discordjs/voice` encodes opus with `inlineVolume: true`. This makes volume changes instant and
  keeps the internal seek path (resume after restart, F05) possible.
- Resolve stream URLs **at play time, never at enqueue time**. Queue items only store a source id
  (`videoId`). Stream URLs expire (~6h) and are bound to the resolving IP.
- Source abstraction ready for later providers (SoundCloud, Spotify→YT mapping, ...).

## Scope

**In:** spike/gate on Bun, source + resolver interfaces, YouTube Music implementation (search,
URL parsing for `music.youtube.com`/`youtube.com`/`youtu.be` tracks and playlists), voice session
handling (join/move/leave/reconnect), the audio pipeline, track-end/error events.

**Out:** queue semantics and control API (F04), user-facing seek, other sources, filters/EQ.

## Design

### Step 0: Bun voice gate (do first, timebox ~half a day)

Write `scripts/voice-spike.ts`: join a VC in `DEV_GUILD_ID` and play a local mp3 through
ffmpeg → `createAudioResource(..., { inputType: StreamType.Raw, inlineVolume: true })`. Verify on Bun 1.4.x:
- UDP via `node:dgram` works (the connection reaches `Ready` and audio is audible).
- **DAVE (Discord E2EE voice)** works: current `@discordjs/voice` needs `@snazzah/davey`. Check the
  version-specific requirements in the `@discordjs/voice` README at implementation time.
- An encryption mode is negotiated (`aead_aes256_gcm_rtpsize` via `node:crypto`, or an xchacha
  lib if required). Run `generateDependencyReport()` from `@discordjs/voice` and log it.
- Opus encoder loads: try `@discordjs/opus` (native) first. If its native binding fails under
  Bun, use `opusscript` (wasm/js, slower but fine for a few guilds).

**If the gate fails** and there's no quick fix: run the bot on Node 22+ (`tsx`) instead of Bun,
keep Bun as package manager, update `apps/bot/CLAUDE.md`, and replace Bun-only APIs (`Bun.redis` →
node-redis, `Bun.sql` → postgres-js, `Bun.spawn` → `child_process`). To keep that switch cheap,
**wrap all Bun-specific APIs in small adapter classes from the start** (`ProcessRunner`, `RedisConnection`).

### Domain types (in bot; the serializable parts are mirrored in `@hovorylka/shared` by F06)

```ts
interface Track {
  // immutable value object
  source: "youtube"; // union grows later
  sourceId: string; // videoId
  title: string;
  artists: string[];
  album?: string;
  durationMs: number | null; // null for live streams
  artworkUrl?: string;
  url: string; // canonical music.youtube.com/watch?v=...
  isLive: boolean;
}
```

### Interfaces

```ts
interface MusicSource {
  readonly id: Track["source"];
  canHandle(input: string): boolean; // URL detection
  resolve(input: string): Promise<ResolvedInput>; // URL → { kind: "track", track } | { kind: "playlist", name, tracks }
  search(query: string, limit: number): Promise<Track[]>;
}

interface StreamResolver {
  readonly name: string;
  supports(track: Track): boolean;
  resolveStream(track: Track, signal: AbortSignal): Promise<ResolvedStream>;
}
type ResolvedStream =
  | { kind: "url"; url: string; headers?: Record<string, string>; expiresAt?: number }
  | { kind: "pipe"; stream: ReadableStream<Uint8Array> }; // e.g. yt-dlp -o - stdout
```

Classes:
- `MusicSourceRegistry`: picks a source by `canHandle`, defaults to YouTube Music search for free text.
  A `ytm:`/`yt:` prefix forces a source later.
- `YouTubeMusicSource implements MusicSource`: holds one shared `Innertube` instance (created lazily,
  recreated on auth/cipher errors). Search uses the YouTube Music search filtered to **songs** first;
  if that returns nothing, fall back to videos. Parses `watch?v=`, `youtu.be/`, `music.youtube.com/playlist?list=`,
  `watch?v=..&list=..` (asks via F04 options: enqueue playlist or single track; default single track
  unless the URL is a pure playlist URL). Playlist cap: `MAX_PLAYLIST_TRACKS` (default 200).
- `YoutubeiStreamResolver`: picks the best **audio-only** format (prefer opus/webm itag 251, then m4a 140)
  and deciphers the URL. Current youtubei.js versions need a JavaScript evaluator for
  signature/`n` deciphering (`Platform.shim.eval`) and may need a **PO token** (via `bgutils-js`)
  depending on the client used. Check the youtubei.js docs/issues at implementation time and
  encapsulate all of it in this class.
- `YtDlpStreamResolver`: `yt-dlp -f bestaudio[acodec=opus]/bestaudio --print available_at/url` (fast; waits until `available_at`, YouTube answers 403 before it), or
  pipe mode `-o -` if URL mode is blocked. Supports `--cookies` (`YOUTUBE_COOKIES_PATH`) for age-restricted content.
- `StreamResolverChain`: tries resolvers in order with a per-resolver timeout (25s), records which
  one succeeded (metrics/logs), and remembers per-video failures for a few minutes so the broken
  resolver isn't retried for the same video. Throws a typed `StreamUnavailableError` (reasons:
  `age_restricted`, `region_blocked`, `private`, `removed`, `live_unsupported`, `unknown`).
- `SearchCache`: Redis cache for search results (`keys.searchCache(hash(query))`, TTL 10 min), shared
  with autocomplete (F07) and dashboard search (F06/F10).

### Voice & pipeline

- `VoiceSession` (one per guild): wraps `joinVoiceChannel`/`VoiceConnection`. It owns join/move/leave,
  waits for `Ready` (`entersState`, 20s), handles `Disconnected` (try to reconnect for 5s, then
  destroy and emit `disconnected`), and reacts to being moved or kicked (`voiceStateUpdate` for the
  bot's own member). Self-deafen on join.
- `AudioPipeline` (one per guild): owns the `AudioPlayer` and the current ffmpeg child process.
  - `play(track, { startAtMs = 0, volume })`: resolve the stream via the chain, spawn ffmpeg:
    `-reconnect 1 -reconnect_streamed 1 -reconnect_delay_max 5 [-ss <startAt>] -i <url|pipe:0> -vn -f s16le -ar 48000 -ac 2 pipe:1`
    (for URL inputs add `-user_agent`/headers if the resolver returned any).
  - `setVolume(v)`: `resource.volume.setVolume(v / 100)` with a perceptual curve (`setVolumeLogarithmic`), no restart.
  - `pause()`/`unpause()`: `AudioPlayer.pause(true)`/`unpause()`. Add `NoSubscriberBehavior.Pause` so audio isn't
    lost if the connection drops briefly.
  - `positionMs`: `startAtMs + resource.playbackDuration`.
  - Kills ffmpeg on stop/skip/error and listens for `exit` to catch errors. There must be no leaked processes.
  - Emits typed events: `trackStart`, `trackEnd { reason: "finished" | "skipped" | "stopped" | "error" }`, `trackError { error }`.
  - On a **mid-track stream failure** (ffmpeg exits early and position < duration − 5s), retry once by
    re-resolving and restarting at the current position (`-ss`). This covers URL expiry and transient 403s.

## Implementation steps

1. Bun voice gate spike (see above). Record the result and the working dependency set in `apps/bot/CLAUDE.md`.
2. Add deps: `@discordjs/voice`, the DAVE lib, opus lib, `youtubei.js` (+ `bgutils-js` if needed).
   Document the required system binaries (`ffmpeg`, `yt-dlp`) in the bot README/CLAUDE.md and `Config`.
3. Implement `Track`, the interfaces, `MusicSourceRegistry`, `YouTubeMusicSource` (search + URL parsing + playlist).
4. Implement the resolvers + chain, then `VoiceSession` and `AudioPipeline`, using a `ProcessRunner` abstraction for spawning.
5. A temporary `/debugplay <query>` dev-only command plays the first search result end-to-end.
   F04 replaces it with the real player.

## Acceptance criteria

- `/debugplay never gonna give you up` plays audible audio within ~3s in a dev guild, and two guilds can play different tracks at once.
- Volume changes mid-track take effect within ~200ms with no audible restart.
- Forcing the youtubei resolver to fail (env flag `DISABLE_RESOLVERS=youtubei`) still plays via yt-dlp.
- Killing the network for a few seconds mid-track recovers or ends the track cleanly. No zombie ffmpeg processes (check after 20 skips).
- An age-restricted or removed video produces a `StreamUnavailableError` with the right reason, not a crash.

## Testing

- URL parsing table tests (all URL shapes → `{ kind, id }`).
- `StreamResolverChain` with fake resolvers: order, timeout, fallback, failure memo.
- `YouTubeMusicSource.search` mapping from youtubei.js responses, using recorded fixtures (no network in tests).

## Risks & gotchas

- **YouTube breakage is the norm.** Expect youtubei.js and yt-dlp updates to be needed. Keep both
  upgradable on their own; the prod image (F12) should allow updating yt-dlp without a rebuild
  (`yt-dlp -U` on container start, or mount the binary).
- Datacenter (VPS) IPs get bot-checked by YouTube more often than residential ones. Support cookies
  (`YOUTUBE_COOKIES_PATH`) and PO tokens from day one, and treat "sign in to confirm you're not a bot"
  as a distinct error reason (`bot_check`) with a clear log message.
- Live streams: allowed (`isLive`, no duration, no resume position). They need the HLS manifest URL, and yt-dlp handles them best.
- Memory/CPU: one ffmpeg + opus encode per active guild, which is fine for tens of guilds. Note it for later scaling.

## Open questions

None. Both earlier questions are now locked decisions (see above).
