import { SnowflakeSchema } from "@hovorylka/shared";
import { z } from "zod";

/** Treats `KEY=` (empty) in .env the same as an unset key. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: SnowflakeSchema,
  DEV_GUILD_ID: optional(SnowflakeSchema),
  // Redis, Postgres and audio settings are added by F03–F06.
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

  private constructor(env: z.infer<typeof EnvSchema>) {
    this.nodeEnv = env.NODE_ENV;
    this.logLevel = env.LOG_LEVEL;
    this.discord = {
      token: env.DISCORD_TOKEN,
      clientId: env.DISCORD_CLIENT_ID,
      devGuildId: env.DEV_GUILD_ID,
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
