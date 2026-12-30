import packageJson from "../package.json" with { type: "json" };
import { bootstrap } from "./bootstrap.ts";
import { BotHeartbeat } from "./bridge/BotHeartbeat.ts";
import { BridgeCommandConsumer } from "./bridge/BridgeCommandConsumer.ts";
import { GuildDirectoryPublisher } from "./bridge/GuildDirectoryPublisher.ts";
import { PlayerEventPublisher } from "./bridge/PlayerEventPublisher.ts";
import type { Config, ResolverName } from "./core/Config.ts";
import { createDatabase } from "./core/Database.ts";
import { HovorylkaClient } from "./core/HovorylkaClient.ts";
import { newId } from "./core/ids.ts";
import { Lifecycle } from "./core/Lifecycle.ts";
import type { Logger } from "./core/Logger.ts";
import { BunProcessRunner } from "./core/ProcessRunner.ts";
import { RedisConnection } from "./core/RedisConnection.ts";
import { CommandRegistry } from "./discord/commands/CommandRegistry.ts";
import { EightBallCommand } from "./discord/commands/fun/EightBallCommand.ts";
import { PingCommand } from "./discord/commands/fun/PingCommand.ts";
import { AutoplayCommand } from "./discord/commands/music/AutoplayCommand.ts";
import { ClearCommand } from "./discord/commands/music/ClearCommand.ts";
import { JoinCommand } from "./discord/commands/music/JoinCommand.ts";
import { LeaveCommand } from "./discord/commands/music/LeaveCommand.ts";
import { LoopCommand } from "./discord/commands/music/LoopCommand.ts";
import { MoveCommand } from "./discord/commands/music/MoveCommand.ts";
import { NowPlayingCommand } from "./discord/commands/music/NowPlayingCommand.ts";
import { PauseCommand } from "./discord/commands/music/PauseCommand.ts";
import { PlayCommand } from "./discord/commands/music/PlayCommand.ts";
import { QueueCommand } from "./discord/commands/music/QueueCommand.ts";
import { RemoveCommand } from "./discord/commands/music/RemoveCommand.ts";
import { ResumeCommand } from "./discord/commands/music/ResumeCommand.ts";
import { ShuffleCommand } from "./discord/commands/music/ShuffleCommand.ts";
import { SkipCommand } from "./discord/commands/music/SkipCommand.ts";
import { StopCommand } from "./discord/commands/music/StopCommand.ts";
import { VolumeCommand } from "./discord/commands/music/VolumeCommand.ts";
import { ComponentRegistry } from "./discord/components/ComponentRegistry.ts";
import { PlayerButtonHandler } from "./discord/components/PlayerButtonHandler.ts";
import { PlayPromptButton } from "./discord/components/PlayPromptButton.ts";
import { QueueButtonHandler } from "./discord/components/QueueButtonHandler.ts";
import { EventRegistry } from "./discord/events/EventRegistry.ts";
import { InteractionCreateEvent } from "./discord/events/InteractionCreateEvent.ts";
import { ReadyEvent } from "./discord/events/ReadyEvent.ts";
import { VoiceStateUpdateEvent } from "./discord/events/VoiceStateUpdateEvent.ts";
import { NowPlayingPanelManager } from "./discord/panel/NowPlayingPanelManager.ts";
import { DiscordPanelMessenger } from "./discord/panel/PanelMessenger.ts";
import { PlayPrompts } from "./discord/prompts/PlayPrompts.ts";
import { BotEventRecorder } from "./events-log/BotEventRecorder.ts";
import { type BotEvent, BotEventRepository } from "./events-log/BotEventRepository.ts";
import { YouTubeFailures } from "./events-log/YouTubeFailures.ts";
import { PlayHistoryRecorder } from "./history/PlayHistoryRecorder.ts";
import { PlayHistoryRepository } from "./history/PlayHistoryRepository.ts";
import { BinaryCheck } from "./music/audio/BinaryCheck.ts";
import { RelatedCache } from "./music/related/RelatedCache.ts";
import { SearchCache } from "./music/search/SearchCache.ts";
import { MusicSourceRegistry } from "./music/sources/MusicSourceRegistry.ts";
import { InnertubeProvider } from "./music/sources/youtube/InnertubeProvider.ts";
import { YouTubeMusicSource } from "./music/sources/youtube/YouTubeMusicSource.ts";
import type { StreamResolver } from "./music/streams/StreamResolver.ts";
import { StreamResolverChain } from "./music/streams/StreamResolverChain.ts";
import { YoutubeiStreamResolver } from "./music/streams/YoutubeiStreamResolver.ts";
import { YtDlpStreamResolver } from "./music/streams/YtDlpStreamResolver.ts";
import { WARP_CONTROL_TRACK } from "./music/warp/controlTrack.ts";
import { UnblockingStreamSource } from "./music/warp/UnblockingStreamSource.ts";
import { WarpControl } from "./music/warp/WarpControl.ts";
import { WarpResetter } from "./music/warp/WarpResetter.ts";
import { WarpSchedule } from "./music/warp/WarpSchedule.ts";
import { PlayerRecoveryService } from "./persistence/PlayerRecoveryService.ts";
import { PlayerStateStore } from "./persistence/PlayerStateStore.ts";
import { Autoplay } from "./player/Autoplay.ts";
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
    new RelatedCache(redis, musicLogger),
  );
  const resolvers: StreamResolver[] = [
    new YoutubeiStreamResolver(innertube, config.youtube.clients, musicLogger),
    new YtDlpStreamResolver(
      runner,
      {
        path: config.audio.ytDlpPath,
        mode: config.audio.ytDlpMode,
        cookiesPath: config.youtube.cookiesPath,
        proxyUrl: config.youtube.proxyUrl,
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

  // Postgres: written only here. Off without DATABASE_URL; never blocks playback.
  const database = config.databaseUrl ? createDatabase(config.databaseUrl) : null;
  // Logs page (F18): players, WARP resets, failed YouTube lookups, autoplay.
  const botEvents = database
    ? new BotEventRecorder(
        new BotEventRepository(database),
        logger.child({ component: "events-log" }),
        { newId, version: packageJson.version },
      )
    : null;
  const record = (event: BotEvent) => botEvents?.record(event);

  // WARP resets (F17): only when YouTube traffic goes through our WARP container.
  const warpLogger = logger.child({ component: "warp" });
  const warp = config.youtube.warpControlUrl
    ? new WarpResetter({
        control: new WarpControl(config.youtube.warpControlUrl),
        store: redis,
        probe: () => streams.probe(WARP_CONTROL_TRACK),
        onReconnect: () => {
          innertube.reset();
          streams.forgetFailures();
        },
        record,
        logger: warpLogger,
      })
    : null;

  // Player: one GuildPlayer per guild, controlled only through PlayerController.
  const playerLogger = logger.child({ component: "player" });
  const players = new GuildPlayerManager(
    {
      pipeline: {
        streams: warp ? new UnblockingStreamSource(streams, warp) : streams,
        runner,
        ffmpegPath: config.audio.ffmpegPath,
      },
      defaultVolume: config.player.defaultVolume,
      maxQueueSize: config.player.maxQueueSize,
    },
    playerLogger,
  );
  const failures = new YouTubeFailures(record);
  const controller = new PlayerController(client, players, sources, failures, playerLogger);
  const idle = new IdleWatcher(
    (guildId, channelId) => {
      const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);
      return channel?.isVoiceBased() ? channel.members.filter((m) => !m.user.bot).size : 0;
    },
    { idleTimeoutMs: config.player.idleTimeoutMs, aloneTimeoutMs: config.player.aloneTimeoutMs },
    playerLogger,
  );
  players.on("created", (player) => idle.watch(player));
  const autoplay = new Autoplay((track) => sources.related(track), record, playerLogger);
  players.on("created", (player) => autoplay.watch(player));

  // Play history (F11).
  const history = database
    ? new PlayHistoryRecorder(
        new PlayHistoryRepository(database),
        logger.child({ component: "history" }),
        {
          newId,
        },
      )
    : null;
  if (history) players.on("created", (player) => history.attach(player));
  else logger.warn("DATABASE_URL is not set: play history and the error log are off");

  if (botEvents) players.on("created", (player) => botEvents.attach(player));

  const warpSchedule = warp
    ? new WarpSchedule({
        warp,
        isBusy: () => players.list().some((player) => player.status === "playing"),
        logger: warpLogger,
      })
    : null;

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

  // Discord UX (F07): one self-updating Now Playing panel per guild.
  const panels = new NowPlayingPanelManager(
    new DiscordPanelMessenger(client),
    redis,
    logger.child({ component: "panel" }),
    { boardUrl: config.boardUrl },
  );
  players.on("created", (player) => panels.attach(player));
  // F14: questions /play asks before enqueuing (whole playlist or just this video).
  const prompts = new PlayPrompts(logger.child({ component: "prompts" }));

  const commands = new CommandRegistry()
    .register(new PingCommand())
    .register(new EightBallCommand())
    .register(new PlayCommand(controller, panels, prompts))
    .register(new PauseCommand(controller))
    .register(new ResumeCommand(controller))
    .register(new SkipCommand(controller))
    .register(new StopCommand(controller))
    .register(new LeaveCommand(controller))
    .register(new JoinCommand(controller))
    .register(new VolumeCommand(controller))
    .register(new QueueCommand(controller))
    .register(new NowPlayingCommand(controller, panels))
    .register(new RemoveCommand(controller))
    .register(new MoveCommand(controller))
    .register(new ShuffleCommand(controller))
    .register(new ClearCommand(controller))
    .register(new LoopCommand(controller))
    .register(new AutoplayCommand(controller));

  const components = new ComponentRegistry()
    .register(new PlayerButtonHandler(controller))
    .register(new QueueButtonHandler(controller))
    .register(new PlayPromptButton(controller, prompts, panels));

  new EventRegistry(logger)
    .register(new ReadyEvent(logger))
    .register(new InteractionCreateEvent(commands, components, logger))
    .register(new VoiceStateUpdateEvent(idle))
    .bind(client);

  logger.debug({ resolvers: streams.resolverNames }, "Stream resolvers");

  // Started in this order, stopped in reverse: the consumer stops taking commands first, and
  // players drop their voice connections before the client goes. Persistence saves the final
  // positions before the players are destroyed, and recovery finishes before board commands come in.
  // The panels start rendering only after recovery, so they re-attach to their old messages.
  const lifecycle = new Lifecycle(logger)
    .add("binaries", binaries)
    .add("redis", redis)
    .add("redis-stream", redisStream)
    .add("discord-client", client);
  // Before the players: open rows from a crash are closed before anything plays again, and on
  // shutdown pending history writes finish after the players are gone.
  if (database && history && botEvents) {
    lifecycle
      .add("database", { stop: async () => database.$client.close() })
      .add("history", history)
      .add("events-log", botEvents);
  }
  lifecycle
    .add("players", players)
    .add("persistence", state)
    .add("guild-directory", directory)
    .add("heartbeat", heartbeat)
    .add("player-recovery", recovery)
    .add("panels", panels)
    .add("prompts", prompts)
    .add("bridge-consumer", consumer);
  if (warpSchedule) lifecycle.add("warp-schedule", warpSchedule);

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
