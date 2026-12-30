import type { WarpResetOutcome } from "@hovorylka/db";
import { keys } from "@hovorylka/shared";
import type { Logger } from "../../core/Logger.ts";
import type { BotEvent } from "../../events-log/BotEventRepository.ts";
import type { ProbeResult } from "../streams/StreamResolverChain.ts";
import {
  afterReset,
  type WarpResetState,
  WarpResetStateSchema,
  type WarpTrigger,
} from "./resetState.ts";
import type { WarpControl } from "./WarpControl.ts";

export interface WarpResetterDeps {
  control: Pick<WarpControl, "reconnect">;
  store: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
  };
  /** Resolves the control video, past every cache. */
  probe: () => Promise<ProbeResult>;
  /** The address changed: drop whatever was bound to the old one. */
  onReconnect: () => void;
  record: (event: BotEvent) => void;
  logger: Logger;
  now?: () => number;
}

/** Addresses tried per reset. WARP has a small pool per location, and some of it may be blocked. */
const MAX_RECONNECTS = 4;

/**
 * F17: gets a new WARP address when YouTube blocks the current one. WARP is shared by all guilds,
 * so there is at most one reset at a time, and whoever asks meanwhile waits for the same one.
 */
export class WarpResetter {
  private running: Promise<boolean> | null = null;
  private lastSuccessAt = Number.NEGATIVE_INFINITY;
  private lastReconnectAt = Number.NEGATIVE_INFINITY;
  /** The pause already recorded as `postponed`: every track runs into it. */
  private recordedPause: number | null = null;
  private readonly now: () => number;

  constructor(private readonly deps: WarpResetterDeps) {
    this.now = deps.now ?? Date.now;
  }

  /**
   * A video that was requested at `requestedAt` got a bot check. Resolves true when the address
   * has been replaced since then by one that works, so trying again makes sense. Never rejects.
   */
  recover(requestedAt: number): Promise<boolean> {
    if (this.lastSuccessAt >= requestedAt) return Promise.resolve(true);
    return this.exclusive(async () => {
      // One video can be bot-checked on a good address: confirm with another one.
      if ((await this.deps.probe()) !== "blocked") return false;
      return this.reset("on_demand");
    });
  }

  /** Waits for a reset in progress, if any. WARP is down for about a second of it. */
  async settled(): Promise<void> {
    await this.running;
  }

  /** Whether WARP reconnected after `time`, which breaks every request that was under way. */
  reconnectedSince(time: number): boolean {
    return this.lastReconnectAt >= time;
  }

  /** The daily reset. Resolves true when the new address works. Never rejects. */
  scheduled(): Promise<boolean> {
    return this.exclusive(() => this.reset("scheduled"));
  }

  async state(): Promise<WarpResetState | null> {
    const raw = await this.deps.store.get(keys.warpReset());
    return raw === null ? null : WarpResetStateSchema.parse(JSON.parse(raw));
  }

  private exclusive(operation: () => Promise<boolean>): Promise<boolean> {
    this.running ??= operation()
      .catch((error: unknown) => {
        this.deps.logger.error({ err: error }, "WARP reset failed");
        return false;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  private async reset(trigger: WarpTrigger): Promise<boolean> {
    const { store, logger } = this.deps;
    const started = this.now();
    const previous = await this.state();
    if (previous && started < previous.nextAllowedAt) {
      const nextAllowedAt = new Date(previous.nextAllowedAt).toISOString();
      logger.warn(
        { trigger, nextAllowedAt },
        "YouTube blocks the WARP address, too early to reset",
      );
      if (trigger === "on_demand" && this.recordedPause !== previous.nextAllowedAt) {
        this.recordedPause = previous.nextAllowedAt;
        this.deps.record({
          guildId: null,
          type: "warp_reset",
          level: "error",
          code: "postponed",
          message: `Next attempt possible after ${nextAllowedAt}`,
        });
      }
      return false;
    }
    // Before touching WARP: a crash halfway must not turn into a reset loop.
    await store.set(keys.warpReset(), JSON.stringify(afterReset(previous, started, trigger)));

    const { outcome, addresses, error } = await this.findAddress();
    const ms = this.now() - started;
    const details = { trigger, addresses, ms };
    const log = { ...details, outcome, ...(error ? { err: error } : {}) };
    if (outcome === "ok") {
      this.lastSuccessAt = this.now();
      logger.info(log, "WARP reset");
    } else {
      logger.warn(log, "WARP reset didn't help");
    }
    this.deps.record({
      guildId: null,
      type: "warp_reset",
      level: outcome === "ok" ? "info" : "error",
      code: outcome,
      message: `${trigger === "scheduled" ? "Scheduled" : "On demand"}, ${Math.round(ms / 1_000)}s, addresses tried: ${Math.max(0, addresses.length - 1)}${error ? `, ${error instanceof Error ? error.message : String(error)}` : ""}`,
      details,
    });
    return outcome === "ok";
  }

  /** Reconnects until the control video resolves. `addresses`: the old one, then each one tried. */
  private async findAddress(): Promise<{
    outcome: WarpResetOutcome;
    addresses: string[];
    error?: unknown;
  }> {
    const addresses: string[] = [];
    let result: ProbeResult = "unknown";
    for (let attempt = 0; attempt < MAX_RECONNECTS; attempt++) {
      this.lastReconnectAt = this.now();
      try {
        const { before, after } = await this.deps.control.reconnect();
        if (attempt === 0) addresses.push(before);
        addresses.push(after);
      } catch (error) {
        return { outcome: "failed", addresses, error };
      }
      this.deps.onReconnect();
      result = await this.deps.probe();
      if (result === "ok") return { outcome: "ok", addresses };
    }
    return { outcome: result === "blocked" ? "still_blocked" : "failed", addresses };
  }
}
