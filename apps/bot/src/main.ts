import { bootstrap } from "./bootstrap.ts";
import type { Config } from "./core/Config.ts";
import { HovorylkaClient } from "./core/HovorylkaClient.ts";
import { Lifecycle } from "./core/Lifecycle.ts";
import type { Logger } from "./core/Logger.ts";
import { CommandRegistry } from "./discord/commands/CommandRegistry.ts";
import { EightBallCommand } from "./discord/commands/fun/EightBallCommand.ts";
import { PingCommand } from "./discord/commands/fun/PingCommand.ts";
import { ComponentRegistry } from "./discord/components/ComponentRegistry.ts";
import { EventRegistry } from "./discord/events/EventRegistry.ts";
import { InteractionCreateEvent } from "./discord/events/InteractionCreateEvent.ts";
import { ReadyEvent } from "./discord/events/ReadyEvent.ts";

export interface App {
  client: HovorylkaClient;
  commands: CommandRegistry;
  components: ComponentRegistry;
  lifecycle: Lifecycle;
}

/**
 * Composition root: builds the whole object graph by hand. Does no I/O, so
 * `register-commands.ts` can build it too just to read the command list.
 */
export function buildApp(config: Config, logger: Logger): App {
  const client = new HovorylkaClient(config.discord.token);

  const commands = new CommandRegistry()
    .register(new PingCommand())
    .register(new EightBallCommand());

  const components = new ComponentRegistry();

  new EventRegistry(logger)
    .register(new ReadyEvent(logger))
    .register(new InteractionCreateEvent(commands, components, logger))
    .bind(client);

  // Started in this order, stopped in reverse.
  const lifecycle = new Lifecycle(logger).add("discord-client", client);

  return { client, commands, components, lifecycle };
}

async function main(): Promise<void> {
  const { config, logger } = await bootstrap();
  const app = buildApp(config, logger);

  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
  });
  process.on("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception, shutting down");
    void app.lifecycle.stop().finally(() => process.exit(1));
  });
  app.lifecycle.installSignalHandlers();

  await app.lifecycle.start();
}

if (import.meta.main) {
  await main();
}
