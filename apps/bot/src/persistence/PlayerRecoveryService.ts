import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import type { NoticeCode, PlayerSnapshot } from "@hovorylka/shared";
import { type Client, Events, type Guild } from "discord.js";
import type { Startable } from "../core/Lifecycle.ts";
import type { Logger } from "../core/Logger.ts";
import type { GuildPlayer } from "../player/GuildPlayer.ts";
import type { GuildPlayerManager } from "../player/GuildPlayerManager.ts";
import { canSpeakIn } from "../player/voicePermissions.ts";
import type { PlayerStateStore } from "./PlayerStateStore.ts";
import { type ChannelState, planRecovery } from "./planRecovery.ts";

export interface Notices {
  notice(guildId: string, code: NoticeCode): void;
}

/** Spreads rejoins out, so many guilds don't hit the voice gateway and YouTube at once. */
const GUILD_DELAY_MS = 500;

/**
 * On boot, brings back every persisted player (F05): restores its queue and settings, rejoins its
 * voice channel and resumes where it was. Runs before the bridge consumer starts, so board
 * commands never reach a guild that is still being restored.
 */
export class PlayerRecoveryService implements Startable {
  constructor(
    private readonly client: Client,
    private readonly players: GuildPlayerManager,
    private readonly store: Pick<PlayerStateStore, "loadAll" | "remove">,
    private readonly notices: Notices,
    private readonly logger: Logger,
  ) {}

  async start(): Promise<void> {
    // Login resolves before the guild cache is filled.
    if (!this.client.isReady()) await once(this.client, Events.ClientReady);
    const snapshots = await this.store.loadAll();
    for (const [i, snapshot] of snapshots.entries()) {
      if (i > 0) await sleep(GUILD_DELAY_MS);
      try {
        await this.recover(snapshot);
      } catch (error) {
        // The edge catch for one guild: the others still get restored.
        this.logger.error({ err: error, guildId: snapshot.guildId }, "Player recovery failed");
      }
    }
    if (snapshots.length > 0) this.logger.info({ players: snapshots.length }, "Players recovered");
  }

  private async recover(snapshot: PlayerSnapshot): Promise<void> {
    const { guildId } = snapshot;
    const log = this.logger.child({ guildId });
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) {
      log.info("Bot is no longer in the guild, dropping its saved player");
      await this.store.remove(guildId);
      return;
    }

    const plan = planRecovery(snapshot, inspectChannel(guild, snapshot.voiceChannelId));
    const player = this.players.getOrCreate(guild);
    if (!(await player.restore(snapshot))) {
      log.info("Player already in use, skipping its saved state");
      return;
    }
    log.info(
      { plan: plan.kind, status: snapshot.status, queue: snapshot.queue.length },
      "Player restored",
    );

    if (plan.kind === "stay-idle") {
      if (plan.notice) this.notices.notice(guildId, plan.notice);
      return;
    }
    if (!(await this.join(player, plan.channelId))) {
      this.notices.notice(guildId, "rejoin_failed");
      return;
    }
    if (plan.start === null) return;
    await player.resume();
    // The stream is still resolving: the player pauses it the moment it starts.
    if (plan.start === "paused") await player.pause();
  }

  /** Right after a restart Discord can still see the old session: one retry covers that. */
  private async join(player: GuildPlayer, channelId: string): Promise<boolean> {
    if ((await player.join(channelId)).ok) return true;
    return (await player.join(channelId)).ok;
  }
}

function inspectChannel(guild: Guild, channelId: string | null): ChannelState {
  const channel = channelId ? guild.channels.cache.get(channelId) : undefined;
  if (!channel?.isVoiceBased()) return { joinable: false, listeners: 0 };
  return {
    joinable: canSpeakIn(channel, guild.members.me),
    listeners: channel.members.filter((member) => !member.user.bot).size,
  };
}
