import {
  BRIDGE_PROTOCOL_VERSION,
  keys,
  NOTICE_MESSAGES,
  type NoticeCode,
  type PlayerEvent,
  type PlayerSnapshot,
} from "@hovorylka/shared";
import type { Logger } from "../core/Logger.ts";
import type { GuildPlayer, LeaveReason } from "../player/GuildPlayer.ts";

export interface EventBus {
  publish(channel: string, message: string): Promise<void>;
}

/** Where snapshots are persisted (PlayerStateStore). */
export interface SnapshotSink {
  save(snapshot: PlayerSnapshot): Promise<void>;
}

/** A user's own leave needs no explanation. */
const LEAVE_NOTICES: Record<LeaveReason, NoticeCode | null> = {
  user: null,
  idle: "left_idle",
  alone: "left_alone",
  disconnected: "disconnected",
  connect_failed: "disconnected",
};

/**
 * Bot → board state: every `stateChanged` saves the snapshot (F05's PlayerStateStore owns the
 * key, TTL and active-set rules) and publishes it, on this one path, so what is stored and what
 * is published can't drift apart.
 */
export class PlayerEventPublisher {
  constructor(
    private readonly bus: EventBus,
    private readonly snapshots: SnapshotSink,
    private readonly logger: Logger,
    private readonly now: () => number = Date.now,
  ) {}

  attach(player: GuildPlayer): void {
    player.on("stateChanged", (snapshot) => {
      this.send(snapshot.guildId, () => this.publishSnapshot(snapshot));
    });
    player.on("left", (reason) => {
      const code = LEAVE_NOTICES[reason];
      if (code) this.notice(player.guildId, code);
    });
  }

  notice(guildId: string, code: NoticeCode): void {
    this.send(guildId, () => this.publishNotice(guildId, code));
  }

  private async publishSnapshot(snapshot: PlayerSnapshot): Promise<void> {
    const event: PlayerEvent = { v: BRIDGE_PROTOCOL_VERSION, type: "snapshot", snapshot };
    // save() issues its writes before its first await, and everything shares one connection,
    // so Redis applies the save and the publish in emit order.
    await Promise.all([
      this.snapshots.save(snapshot),
      this.bus.publish(keys.playerEvents(snapshot.guildId), JSON.stringify(event)),
    ]);
  }

  private async publishNotice(guildId: string, code: NoticeCode): Promise<void> {
    const event: PlayerEvent = {
      v: BRIDGE_PROTOCOL_VERSION,
      type: "notice",
      guildId,
      level: "info",
      code,
      message: NOTICE_MESSAGES[code],
      at: this.now(),
    };
    await this.bus.publish(keys.playerEvents(guildId), JSON.stringify(event));
  }

  /** The edge catch for player events: playback goes on when Redis is down. */
  private send(guildId: string, publish: () => Promise<void>): void {
    publish().catch((error: unknown) => {
      this.logger.warn({ err: error, guildId }, "Publishing player event failed");
    });
  }
}
