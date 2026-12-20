import { MAX_VOLUME, SnowflakeSchema } from "@hovorylka/shared";
import { z } from "zod";

/** Treats `KEY=` (empty) in .env the same as an unset key. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

/** "a, b,c" → ["a", "b", "c"]; empty/unset → `defaults`. */
const csv = (defaults: string[] = []) =>
  z
    .string()
    .optional()
    .transform((value) => {
      const parts = (value ?? "")
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      return parts.length > 0 ? parts : defaults;
    });

const sameHost = (a: string | undefined, b: string | undefined) =>
  a !== undefined && b !== undefined && new URL(a).hostname === new URL(b).hostname;

export const RESOLVER_NAMES = ["youtubei", "yt-dlp"] as const;
export type ResolverName = (typeof RESOLVER_NAMES)[number];

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: SnowflakeSchema,
  DEV_GUILD_ID: optional(SnowflakeSchema),

  REDIS_URL: z.url().default("redis://localhost:6379"),
  /** Postgres for the play history (F11). Unset: history is off (playback never depends on it). */
  DATABASE_URL: optional(z.url()),
  /** The dashboard's public base URL, for the panel's "Open dashboard" button (no button when unset). */
  BOARD_URL: optional(z.url()),

  FFMPEG_PATH: z.string().min(1).default("ffmpeg"),
  YTDLP_PATH: z.string().min(1).default("yt-dlp"),
  /** "url": yt-dlp prints the stream URL for ffmpeg. "pipe": yt-dlp downloads into ffmpeg's stdin. */
  YTDLP_MODE: z.enum(["url", "pipe"]).default("url"),
  /** Netscape cookies.txt of a separate, age-verified Google account. yt-dlp only, retried for age-restricted videos (F13). */
  YOUTUBE_COOKIES_PATH: optional(z.string().min(1)),
  YOUTUBE_PO_TOKEN: optional(z.string().min(1)),
  YOUTUBE_VISITOR_DATA: optional(z.string().min(1)),
  /** HTTP proxy for all YouTube traffic, for servers whose own IP is bot-checked. Not SOCKS: ffmpeg and Bun can't. */
  YOUTUBE_PROXY_URL: optional(z.url({ protocol: /^http$/ })),
  /** Control endpoint of `docker/warp` (F17). Automatic resets are on only when it's the proxy's host. */
  WARP_CONTROL_URL: optional(z.url({ protocol: /^http$/ })),
  /** youtubei.js clients tried in order for streams (see YoutubeiStreamResolver for why these). */
  YOUTUBEI_CLIENTS: csv(["VISIONOS", "ANDROID_VR"]),
  /** e.g. "youtubei" to force the yt-dlp fallback while testing. */
  DISABLE_RESOLVERS: csv().pipe(z.array(z.enum(RESOLVER_NAMES))),
  MAX_PLAYLIST_TRACKS: z.coerce.number().int().min(1).max(5000).default(200),

  DEFAULT_VOLUME: z.coerce.number().int().min(0).max(MAX_VOLUME).default(50),
  MAX_QUEUE_SIZE: z.coerce.number().int().min(1).max(5000).default(500),
  /** Leave after this long in voice with nothing playing. */
  IDLE_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(300),
  /** Leave after this long with no non-bot users in the channel. */
  ALONE_TIMEOUT_SECONDS: z.coerce.number().int().min(1).default(120),
});

export type LogLevel = z.infer<typeof EnvSchema>["LOG_LEVEL"];

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

export class Config {
  readonly nodeEnv: z.infer<typeof EnvSchema>["NODE_ENV"];
  readonly logLevel: LogLevel;
  readonly discord: {
    readonly token: string;
    readonly clientId: string;
    /** When set, slash commands are registered to this guild only. */
    readonly devGuildId: string | undefined;
  };
  readonly redisUrl: string;
  readonly databaseUrl: string | undefined;
  readonly boardUrl: string | undefined;
  readonly audio: {
    readonly ffmpegPath: string;
    readonly ytDlpPath: string;
    readonly ytDlpMode: "url" | "pipe";
    readonly disabledResolvers: readonly ResolverName[];
  };
  readonly youtube: {
    readonly cookiesPath: string | undefined;
    readonly poToken: string | undefined;
    readonly visitorData: string | undefined;
    readonly proxyUrl: string | undefined;
    /** Set only when YouTube traffic goes through that WARP. */
    readonly warpControlUrl: string | undefined;
    readonly clients: readonly string[];
    readonly maxPlaylistTracks: number;
  };
  readonly player: {
    readonly defaultVolume: number;
    readonly maxQueueSize: number;
    readonly idleTimeoutMs: number;
    readonly aloneTimeoutMs: number;
  };

  private constructor(env: z.infer<typeof EnvSchema>) {
    this.nodeEnv = env.NODE_ENV;
    this.logLevel = env.LOG_LEVEL;
    this.discord = {
      token: env.DISCORD_TOKEN,
      clientId: env.DISCORD_CLIENT_ID,
      devGuildId: env.DEV_GUILD_ID,
    };
    this.redisUrl = env.REDIS_URL;
    this.databaseUrl = env.DATABASE_URL;
    this.boardUrl = env.BOARD_URL;
    this.audio = {
      ffmpegPath: env.FFMPEG_PATH,
      ytDlpPath: env.YTDLP_PATH,
      ytDlpMode: env.YTDLP_MODE,
      disabledResolvers: env.DISABLE_RESOLVERS,
    };
    this.youtube = {
      cookiesPath: env.YOUTUBE_COOKIES_PATH,
      poToken: env.YOUTUBE_PO_TOKEN,
      visitorData: env.YOUTUBE_VISITOR_DATA,
      proxyUrl: env.YOUTUBE_PROXY_URL,
      warpControlUrl: sameHost(env.WARP_CONTROL_URL, env.YOUTUBE_PROXY_URL)
        ? env.WARP_CONTROL_URL
        : undefined,
      clients: env.YOUTUBEI_CLIENTS,
      maxPlaylistTracks: env.MAX_PLAYLIST_TRACKS,
    };
    this.player = {
      defaultVolume: env.DEFAULT_VOLUME,
      maxQueueSize: env.MAX_QUEUE_SIZE,
      idleTimeoutMs: env.IDLE_TIMEOUT_SECONDS * 1_000,
      aloneTimeoutMs: env.ALONE_TIMEOUT_SECONDS * 1_000,
    };
  }

  /** Parses the environment, throwing a readable `ConfigError` on any missing/invalid value. */
  static fromEnv(source: Record<string, string | undefined> = process.env): Config {
    const parsed = EnvSchema.safeParse(source);
    if (!parsed.success) {
      throw new ConfigError(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
    }
    return new Config(parsed.data);
  }

  get isProduction(): boolean {
    return this.nodeEnv === "production";
  }
}
