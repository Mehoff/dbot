import { keys, type PlayerSnapshot } from "@hovorylka/shared";
import { z } from "zod";
import type { Startable, Stoppable } from "../../core/Lifecycle.ts";
import type { Logger } from "../../core/Logger.ts";
import type { GuildPlayer } from "../../player/GuildPlayer.ts";
import { realTimers, type Timers } from "../../player/IdleWatcher.ts";
import { nowPlayingCard } from "../cards/panelCards.ts";
import { PanelGoneError, type PanelMessenger, type PanelRef } from "./PanelMessenger.ts";

/** Where the panel's message id survives a restart. */
export interface PanelStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
}

/** What commands need from the panel. */
export interface PanelControl {
  /** A `/play` from `channelId`: the panel lives there from now on. */
  follow(guildId: string, channelId: string): void;
  /** `/nowplaying`: re-post the panel at the bottom of `channelId`. */
  bump(guildId: string, channelId: string): void;
}

export interface NowPlayingPanelOptions {
  boardUrl?: string;
  /** At most one edit per guild per this long. */
  minIntervalMs?: number;
  timers?: Timers;
  now?: () => number;
}

const MIN_INTERVAL_MS = 2_000;

const PanelRefSchema = z.object({ channelId: z.string(), messageId: z.string() });

interface Panel {
  guildId: string;
  latest: PlayerSnapshot | null;
  /** Where the panel should be. null: fall back to the snapshot's text channel, then the voice chat. */
  home: string | null;
  /** The posted message. undefined until read from Redis (after a restart it re-attaches). */
  ref: PanelRef | null | undefined;
  repost: boolean;
  cancel: (() => void) | null;
  rendering: boolean;
  dirty: boolean;
  lastRenderAt: number;
}

/**
 * One self-updating Now Playing message per guild. Every `stateChanged` schedules a render,
 * coalesced to at most one Discord edit per `minIntervalMs` (the trailing one always happens).
 * A deleted or unreachable message is posted again. When the player goes idle the panel is
 * edited to an idle state with its buttons disabled and then forgotten, so the next session
 * starts a fresh panel at the bottom of the chat.
 *
 * Nothing renders before `start()`, which runs after restart recovery: a restored player passes
 * through idle on its way back into voice, and rendering that would forget the old message
 * instead of re-attaching to it.
 */
export class NowPlayingPanelManager implements PanelControl, Startable, Stoppable {
  private readonly panels = new Map<string, Panel>();
  private readonly minIntervalMs: number;
  private readonly timers: Timers;
  private readonly now: () => number;
  private started = false;

  constructor(
    private readonly messenger: PanelMessenger,
    private readonly store: PanelStore,
    private readonly logger: Logger,
    private readonly options: NowPlayingPanelOptions = {},
  ) {
    this.minIntervalMs = options.minIntervalMs ?? MIN_INTERVAL_MS;
    this.timers = options.timers ?? realTimers;
    this.now = options.now ?? Date.now;
  }

  attach(player: GuildPlayer): void {
    player.on("stateChanged", (snapshot) => this.update(snapshot));
  }

  update(snapshot: PlayerSnapshot): void {
    const panel = this.panel(snapshot.guildId);
    panel.latest = snapshot;
    this.schedule(panel);
  }

  follow(guildId: string, channelId: string): void {
    const panel = this.panel(guildId);
    panel.home = channelId;
    this.schedule(panel);
  }

  bump(guildId: string, channelId: string): void {
    const panel = this.panel(guildId);
    panel.home = channelId;
    panel.repost = true;
    this.schedule(panel);
  }

  async start(): Promise<void> {
    this.started = true;
    for (const panel of this.panels.values()) this.schedule(panel);
  }

  async stop(): Promise<void> {
    this.started = false;
    for (const panel of this.panels.values()) {
      panel.cancel?.();
      panel.cancel = null;
    }
  }

  private panel(guildId: string): Panel {
    let panel = this.panels.get(guildId);
    if (!panel) {
      panel = {
        guildId,
        latest: null,
        home: null,
        ref: undefined,
        repost: false,
        cancel: null,
        rendering: false,
        dirty: false,
        lastRenderAt: Number.NEGATIVE_INFINITY,
      };
      this.panels.set(guildId, panel);
    }
    return panel;
  }

  private schedule(panel: Panel): void {
    if (!this.started) return; // start() schedules every panel that changed meanwhile
    if (panel.rendering) {
      panel.dirty = true;
      return;
    }
    if (panel.cancel) return; // the pending render picks up the latest snapshot
    const delay = Math.max(0, panel.lastRenderAt + this.minIntervalMs - this.now());
    panel.cancel = this.timers.schedule(() => {
      panel.cancel = null;
      void this.flush(panel);
    }, delay);
  }

  private async flush(panel: Panel): Promise<void> {
    panel.rendering = true;
    panel.dirty = false;
    panel.lastRenderAt = this.now();
    try {
      await this.render(panel);
    } catch (error) {
      // The edge catch for panel updates: playback never depends on the panel.
      this.logger.warn({ err: error, guildId: panel.guildId }, "Now Playing panel update failed");
    } finally {
      panel.rendering = false;
      if (panel.dirty) this.schedule(panel);
    }
  }

  private async render(panel: Panel): Promise<void> {
    const snapshot = panel.latest;
    // Joining is a moment away from playing: don't post a "nothing playing" panel for it.
    if (!snapshot || snapshot.status === "connecting") return;
    panel.ref ??= await this.loadRef(panel.guildId);
    const card = nowPlayingCard(snapshot, { boardUrl: this.options.boardUrl });

    if (snapshot.status === "idle") {
      const { ref } = panel;
      panel.ref = null;
      panel.home = null;
      panel.repost = false;
      if (!ref) return;
      await this.store.del(keys.panel(panel.guildId));
      await this.messenger.edit(ref, card).catch((error: unknown) => {
        if (!(error instanceof PanelGoneError)) throw error;
      });
      return;
    }

    const target = panel.home ?? snapshot.textChannelId ?? snapshot.voiceChannelId;
    if (!target) return;
    const { ref } = panel;
    if (ref && ref.channelId === target && !panel.repost) {
      try {
        await this.messenger.edit(ref, card);
        return;
      } catch (error) {
        if (!(error instanceof PanelGoneError)) throw error;
        this.logger.info({ guildId: panel.guildId }, "Panel message gone, posting a new one");
      }
    } else if (ref) {
      await this.messenger.delete(ref);
    }

    panel.repost = false;
    panel.ref = null;
    try {
      panel.ref = await this.messenger.send(target, card);
    } catch (error) {
      if (!(error instanceof PanelGoneError)) throw error;
      this.logger.warn({ guildId: panel.guildId, channelId: target }, "Can't post the panel");
      await this.store.del(keys.panel(panel.guildId));
      return;
    }
    await this.store.set(keys.panel(panel.guildId), JSON.stringify(panel.ref));
  }

  private async loadRef(guildId: string): Promise<PanelRef | null> {
    const raw = await this.store.get(keys.panel(guildId));
    if (!raw) return null;
    try {
      return PanelRefSchema.parse(JSON.parse(raw));
    } catch {
      return null;
    }
  }
}
