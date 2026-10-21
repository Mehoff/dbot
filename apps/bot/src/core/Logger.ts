import pino, { type Logger } from "pino";
import type { LogLevel } from "./Config.ts";

export type { Logger };

export interface LoggerOptions {
  level: LogLevel;
  /** Human-readable output. Off in production, where logs are JSON. */
  pretty: boolean;
}

export async function createLogger({ level, pretty }: LoggerOptions): Promise<Logger> {
  if (!pretty) {
    return pino({ level });
  }
  // pino-pretty is a dev dependency: only load it when asked for. It runs as a stream in this
  // thread (no transport worker), which keeps it simple under Bun.
  const { default: prettyStream } = await import("pino-pretty");
  return pino({ level }, prettyStream({ colorize: true, translateTime: "SYS:HH:MM:ss.l" }));
}
