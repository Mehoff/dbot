import { Config, ConfigError } from "./core/Config.ts";
import { createLogger, type Logger } from "./core/Logger.ts";

/** Shared start of every entry point: parse env (exit 1 with a readable message) + logger. */
export async function bootstrap(): Promise<{ config: Config; logger: Logger }> {
  let config: Config;
  try {
    config = Config.fromEnv();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
  const logger = await createLogger({ level: config.logLevel, pretty: !config.isProduction });
  return { config, logger };
}
