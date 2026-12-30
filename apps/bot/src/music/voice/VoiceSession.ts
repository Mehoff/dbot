import { EventEmitter } from "node:events";
import {
  type AudioPlayer,
  type DiscordGatewayAdapterCreator,
  entersState,
  joinVoiceChannel,
  type VoiceConnection,
  VoiceConnectionDisconnectReason,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import type { Logger } from "../../core/Logger.ts";

export interface VoiceSessionEvents {
  /** The connection is gone for good (kicked, channel deleted, reconnect failed). Not emitted on leave(). `detail`: Discord's reason, for logs. */
  disconnected: [detail: string | null];
  /** Someone dragged the bot to another channel. */
  moved: [channelId: string];
}

export interface VoiceSessionOptions {
  readyTimeoutMs?: number;
  reconnectTimeoutMs?: number;
}

export class VoiceConnectError extends Error {
  override readonly name = "VoiceConnectError";
}

/** One guild's voice connection: join / move / leave, reconnects, kick detection. */
export class VoiceSession extends EventEmitter<VoiceSessionEvents> {
  private connection: VoiceConnection | null = null;
  private player: AudioPlayer | null = null;
  private lastChannelId: string | null = null;
  private readonly readyTimeoutMs: number;
  private readonly reconnectTimeoutMs: number;

  constructor(
    readonly guildId: string,
    private readonly adapterCreator: DiscordGatewayAdapterCreator,
    private readonly logger: Logger,
    options: VoiceSessionOptions = {},
  ) {
    super();
    this.readyTimeoutMs = options.readyTimeoutMs ?? 20_000;
    this.reconnectTimeoutMs = options.reconnectTimeoutMs ?? 5_000;
  }

  get channelId(): string | null {
    return this.connection?.joinConfig.channelId ?? null;
  }

  get isReady(): boolean {
    return this.connection?.state.status === VoiceConnectionStatus.Ready;
  }

  /** Joins (or moves to) a channel and waits until audio can flow. */
  async join(channelId: string): Promise<void> {
    const existing = this.connection;
    if (existing && existing.state.status !== VoiceConnectionStatus.Destroyed) {
      if (existing.joinConfig.channelId !== channelId) {
        existing.rejoin({ channelId, selfDeaf: true, selfMute: false });
      }
    } else {
      this.connection = this.connect(channelId);
    }
    const connection = this.connection as VoiceConnection;
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, this.readyTimeoutMs);
    } catch (error) {
      this.leave();
      throw new VoiceConnectError(
        `Could not connect to the voice channel within ${this.readyTimeoutMs}ms`,
        {
          cause: error,
        },
      );
    }
    this.lastChannelId = channelId;
  }

  /** The player keeps playing across reconnects: it's re-subscribed on every new connection. */
  subscribe(player: AudioPlayer): void {
    this.player = player;
    this.connection?.subscribe(player);
  }

  leave(): void {
    const connection = this.connection;
    this.connection = null;
    this.lastChannelId = null;
    if (connection && connection.state.status !== VoiceConnectionStatus.Destroyed) {
      connection.destroy();
    }
  }

  private connect(channelId: string): VoiceConnection {
    const connection = joinVoiceChannel({
      guildId: this.guildId,
      channelId,
      adapterCreator: this.adapterCreator,
      selfDeaf: true,
      selfMute: false,
    });
    if (this.player) connection.subscribe(this.player);

    connection.on("stateChange", (from, to) => {
      this.logger.debug({ from: from.status, to: to.status }, "Voice state");
      const current = connection.joinConfig.channelId;
      if (
        to.status === VoiceConnectionStatus.Ready &&
        current &&
        this.lastChannelId &&
        current !== this.lastChannelId
      ) {
        this.lastChannelId = current;
        this.emit("moved", current);
      }
    });

    let lastDrop: string | null = null;
    connection.on(VoiceConnectionStatus.Disconnected, async (_, state) => {
      lastDrop = VoiceConnectionDisconnectReason[state.reason];
      if (state.reason === VoiceConnectionDisconnectReason.WebSocketClose)
        lastDrop += `, code ${state.closeCode}`;
      // A move also passes through Disconnected; it reconnects on its own within a moment.
      try {
        await Promise.race([
          entersState(connection, VoiceConnectionStatus.Signalling, this.reconnectTimeoutMs),
          entersState(connection, VoiceConnectionStatus.Connecting, this.reconnectTimeoutMs),
        ]);
      } catch {
        this.logger.info("Voice connection lost (kicked or channel gone)");
        if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
      }
    });

    connection.on(VoiceConnectionStatus.Destroyed, () => {
      // Only report it if it wasn't us (leave() clears `this.connection` first).
      if (this.connection !== connection) return;
      this.connection = null;
      this.lastChannelId = null;
      this.emit("disconnected", lastDrop);
    });

    connection.on("error", (error) => this.logger.warn({ err: error }, "Voice connection error"));
    return connection;
  }
}
