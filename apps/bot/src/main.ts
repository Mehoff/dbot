import packageJson from "../package.json" with { type: "json" };
import { bootstrap } from "./bootstrap.ts";
import { BotHeartbeat } from "./bridge/BotHeartbeat.ts";
import { BridgeCommandConsumer } from "./bridge/BridgeCommandConsumer.ts";
import { GuildDirectoryPublisher } from "./bridge/GuildDirectoryPublisher.ts";
import { PlayerEventPublisher } from "./bridge/PlayerEventPublisher.ts";
import type { Config, ResolverName } from "./core/Config.ts";
import { HovorylkaClient } from "./core/HovorylkaClient.ts";
import { Lifecycle } from "./core/Lifecycle.ts";
import type { Logger } from "./core/Logger.ts";
import { BunProcessRunner } from "./core/ProcessRunner.ts";
import { RedisConnection } from "./core/RedisConnection.ts";
import { CommandRegistry } from "./discord/commands/CommandRegistry.ts";
import { EightBallCommand } from "./discord/commands/fun/EightBallCommand.ts";
import { PingCommand } from "./discord/commands/fun/PingCommand.ts";
import { PlayCommand } from "./discord/commands/music/PlayCommand.ts";
import { SkipCommand } from "./discord/commands/music/SkipCommand.ts";
import { StopCommand } from "./discord/commands/music/StopCommand.ts";
import { ComponentRegistry } from "./discord/components/ComponentRegistry.ts";
import { EventRegistry } from "./discord/events/EventRegistry.ts";
import { InteractionCreateEvent } from "./discord/events/InteractionCreateEvent.ts";
import { ReadyEvent } from "./discord/events/ReadyEvent.ts";
import { VoiceStateUpdateEvent } from "./discord/events/VoiceStateUpdateEvent.ts";
import { BinaryCheck } from "./music/audio/BinaryCheck.ts";
import { SearchCache } from "./music/search/SearchCache.ts";
import { MusicSourceRegistry } from "./music/sources/MusicSourceRegistry.ts";
import { InnertubeProvider } from "./music/sources/youtube/InnertubeProvider.ts";
import { YouTubeMusicSource } from "./music/sources/youtube/YouTubeMusicSource.ts";
import type { StreamResolver } from "./music/streams/StreamResolver.ts";
import { StreamResolverChain } from "./music/streams/StreamResolverChain.ts";
import { YoutubeiStreamResolver } from "./music/streams/YoutubeiStreamResolver.ts";
import { YtDlpStreamResolver } from "./music/streams/YtDlpStreamResolver.ts";
import { PlayerRecoveryService } from "./persistence/PlayerRecoveryService.ts";
import { PlayerStateStore } from "./persistence/PlayerStateStore.ts";
import { GuildPlayerManager } from "./player/GuildPlayerManager.ts";
import { IdleWatcher } from "./player/IdleWatcher.ts";
import { PlayerController } from "./player/PlayerController.ts";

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
  const redisLogger = logger.child({ component: "redis" });
  const redis = new RedisConnection(config.redisUrl, redisLogger);
  // Blocking XREADGROUP ties a connection up for seconds, so the command stream gets its own.
  const redisStream = new RedisConnection(
    config.redisUrl,
    redisLogger.child({ connection: "stream" }),
  );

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

  // Player: one GuildPlayer per guild, controlled only through PlayerController.
  const playerLogger = logger.child({ component: "player" });
  const players = new GuildPlayerManager(
    {
      pipeline: { streams, runner, ffmpegPath: config.audio.ffmpegPath },
      defaultVolume: config.player.defaultVolume,
      maxQueueSize: config.player.maxQueueSize,
    },
    playerLogger,
  );
  const controller = new PlayerController(client, players, sources);
  const idle = new IdleWatcher(
    (guildId, channelId) => {
      const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);
      return channel?.isVoiceBased() ? channel.members.filter((m) => !m.user.bot).size : 0;
    },
    { idleTimeoutMs: config.player.idleTimeoutMs, aloneTimeoutMs: config.player.aloneTimeoutMs },
    playerLogger,
  );
  players.on("created", (player) => idle.watch(player));

  // Persistence (F05): snapshots in Redis, restored on boot.
  const persistenceLogger = logger.child({ component: "persistence" });
  const state = new PlayerStateStore(redis, () => players.list(), persistenceLogger);

  // Bridge (F06): state out to the board, commands in from it. Redis is the only rendezvous.
  const bridgeLogger = logger.child({ component: "bridge" });
  const events = new PlayerEventPublisher(redis, state, bridgeLogger);
  const recovery = new PlayerRecoveryService(client, players, state, events, persistenceLogger);
  players.on("created", (player) => events.attach(player));
  const directory = new GuildDirectoryPublisher(client, redis, bridgeLogger);
  const heartbeat = new BotHeartbeat(redis, { version: packageJson.version }, bridgeLogger);
  const consumer = new BridgeCommandConsumer(redisStream, redis, controller, bridgeLogger);

  const commands = new CommandRegistry()
    .register(new PingCommand())
    .register(new EightBallCommand())
    .register(new PlayCommand(controller))
    .register(new SkipCommand(controller))
    .register(new StopCommand(controller));

  const components = new ComponentRegistry();

  new EventRegistry(logger)
    .register(new ReadyEvent(logger))
    .register(new InteractionCreateEvent(commands, components, logger))
    .register(new VoiceStateUpdateEvent(idle))
    .bind(client);

  logger.debug({ resolvers: streams.resolverNames }, "Stream resolvers");

  // Started in this order, stopped in reverse: the consumer stops taking commands first, and
  // players drop their voice connections before the client goes. Persistence saves the final
  // positions before the players are destroyed, and recovery finishes before board commands come in.
  const lifecycle = new Lifecycle(logger)
    .add("binaries", binaries)
    .add("redis", redis)
    .add("redis-stream", redisStream)
    .add("discord-client", client)
    .add("players", players)
    .add("persistence", state)
    .add("guild-directory", directory)
    .add("heartbeat", heartbeat)
    .add("player-recovery", recovery)
    .add("bridge-consumer", consumer);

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
