import { bootstrap } from "./bootstrap.ts";
import type { Config, ResolverName } from "./core/Config.ts";
import { HovorylkaClient } from "./core/HovorylkaClient.ts";
import { Lifecycle } from "./core/Lifecycle.ts";
import type { Logger } from "./core/Logger.ts";
import { BunProcessRunner } from "./core/ProcessRunner.ts";
import { RedisConnection } from "./core/RedisConnection.ts";
import { CommandRegistry } from "./discord/commands/CommandRegistry.ts";
import {
  DebugPlayCommand,
  DebugStopCommand,
  DebugVolumeCommand,
} from "./discord/commands/debug/DebugCommands.ts";
import { DebugPlayback } from "./discord/commands/debug/DebugPlayback.ts";
import { EightBallCommand } from "./discord/commands/fun/EightBallCommand.ts";
import { PingCommand } from "./discord/commands/fun/PingCommand.ts";
import { ComponentRegistry } from "./discord/components/ComponentRegistry.ts";
import { EventRegistry } from "./discord/events/EventRegistry.ts";
import { InteractionCreateEvent } from "./discord/events/InteractionCreateEvent.ts";
import { ReadyEvent } from "./discord/events/ReadyEvent.ts";
import { BinaryCheck } from "./music/audio/BinaryCheck.ts";
import { SearchCache } from "./music/search/SearchCache.ts";
import { MusicSourceRegistry } from "./music/sources/MusicSourceRegistry.ts";
import { InnertubeProvider } from "./music/sources/youtube/InnertubeProvider.ts";
import { YouTubeMusicSource } from "./music/sources/youtube/YouTubeMusicSource.ts";
import type { StreamResolver } from "./music/streams/StreamResolver.ts";
import { StreamResolverChain } from "./music/streams/StreamResolverChain.ts";
import { YoutubeiStreamResolver } from "./music/streams/YoutubeiStreamResolver.ts";
import { YtDlpStreamResolver } from "./music/streams/YtDlpStreamResolver.ts";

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
  const runner = new BunProcessRunner();
  const redis = new RedisConnection(config.redisUrl, logger.child({ component: "redis" }));

  // Music: sources (search/metadata) and stream resolvers (play time only).
  const musicLogger = logger.child({ component: "music" });
  const innertube = new InnertubeProvider(config.youtube, musicLogger);
  const sources = new MusicSourceRegistry(
    [new YouTubeMusicSource(innertube, config.youtube.maxPlaylistTracks, musicLogger)],
    "youtube",
    new SearchCache(redis, musicLogger),
  );
  const resolvers: StreamResolver[] = [
    new YoutubeiStreamResolver(innertube, config.youtube.clients, musicLogger),
    new YtDlpStreamResolver(
      runner,
      {
        path: config.audio.ytDlpPath,
        mode: config.audio.ytDlpMode,
        cookiesPath: config.youtube.cookiesPath,
      },
      musicLogger,
    ),
  ].filter((resolver) => !config.audio.disabledResolvers.includes(resolver.name as ResolverName));
  const streams = new StreamResolverChain(resolvers, musicLogger);
  const binaries = new BinaryCheck(
    runner,
    {
      ffmpegPath: config.audio.ffmpegPath,
      ytDlpPath: config.audio.ytDlpPath,
      ytDlpEnabled: !config.audio.disabledResolvers.includes("yt-dlp"),
    },
    musicLogger,
  );

  const commands = new CommandRegistry()
    .register(new PingCommand())
    .register(new EightBallCommand());

  // TEMPORARY (F03): dev-only playback until F04's PlayerController exists.
  const debugPlayback = new DebugPlayback(
    sources,
    { streams, runner, ffmpegPath: config.audio.ffmpegPath },
    logger.child({ component: "debug-playback" }),
  );
  if (config.discord.devGuildId) {
    commands
      .register(new DebugPlayCommand(debugPlayback))
      .register(new DebugVolumeCommand(debugPlayback))
      .register(new DebugStopCommand(debugPlayback));
  }

  const components = new ComponentRegistry();

  new EventRegistry(logger)
    .register(new ReadyEvent(logger))
    .register(new InteractionCreateEvent(commands, components, logger))
    .bind(client);

  logger.debug({ resolvers: streams.resolverNames }, "Stream resolvers");

  // Started in this order, stopped in reverse.
  const lifecycle = new Lifecycle(logger)
    .add("binaries", binaries)
    .add("redis", redis)
    .add("discord-client", client)
    .add("debug-playback", debugPlayback);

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
