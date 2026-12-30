import type { Actor, LoopMode } from "@hovorylka/shared";
import { err, ok, type Result } from "../../core/Result.ts";
import type { Track } from "../../music/Track.ts";
import type { EnqueueResult, SkipResult, StopResult } from "../../player/GuildPlayer.ts";
import type { PlayInput, PlayOptions } from "../../player/PlayerController.ts";
import { type PlayerError, playerError } from "../../player/playerError.ts";
import type { QueueItem } from "../../player/TrackQueue.ts";
import type { BridgeController } from "../dispatchCommand.ts";

export const queueItem = (id: string): QueueItem => ({
  id,
  track: {
    source: "youtube",
    sourceId: "lYBUbBu4W08",
    title: "Never Gonna Give You Up",
    artists: ["Rick Astley"],
    durationMs: 213_000,
    url: "https://music.youtube.com/watch?v=lYBUbBu4W08",
    isLive: false,
  },
  requestedBy: { userId: "123456789012345678", displayName: "Illia" },
  addedAt: 1_761_000_000_000,
});

type Call = { method: keyof BridgeController; args: unknown[] };
type Outcome = { kind: "fail"; error: PlayerError } | { kind: "throw"; error: Error } | null;

/** Records what the bridge asked for. Succeeds unless told to fail or throw next. */
export class FakeController implements BridgeController {
  readonly calls: Call[] = [];
  private outcome: Outcome = null;

  failNext(code: PlayerError["code"]): void {
    this.outcome = { kind: "fail", error: playerError(code) };
  }

  throwNext(error = new Error("boom")): void {
    this.outcome = { kind: "throw", error };
  }

  async play(
    actor: Actor,
    guildId: string,
    input: PlayInput,
    options?: PlayOptions,
  ): Promise<Result<EnqueueResult, PlayerError>> {
    const items = [
      queueItem("0192f3a4-5b6c-7d8e-9f01-000000000001"),
      queueItem("0192f3a4-5b6c-7d8e-9f01-000000000002"),
    ];
    return this.record("play", [actor, guildId, input, options], {
      added: items,
      started: items[0] ?? null,
      position: 1,
    });
  }

  pause(actor: Actor, guildId: string): Promise<Result<void, PlayerError>> {
    return this.record("pause", [actor, guildId], undefined);
  }

  resume(actor: Actor, guildId: string): Promise<Result<void, PlayerError>> {
    return this.record("resume", [actor, guildId], undefined);
  }

  skip(actor: Actor, guildId: string): Promise<Result<SkipResult, PlayerError>> {
    return this.record("skip", [actor, guildId], {
      skipped: queueItem("0192f3a4-5b6c-7d8e-9f01-000000000003"),
      next: null,
      autoplay: false,
    });
  }

  stop(actor: Actor, guildId: string): Promise<Result<StopResult, PlayerError>> {
    return this.record("stop", [actor, guildId], { cleared: 2 });
  }

  leave(actor: Actor, guildId: string): Promise<Result<void, PlayerError>> {
    return this.record("leave", [actor, guildId], undefined);
  }

  join(actor: Actor, guildId: string, voiceChannelId: string): Promise<Result<void, PlayerError>> {
    return this.record("join", [actor, guildId, voiceChannelId], undefined);
  }

  setVolume(
    actor: Actor,
    guildId: string,
    volume: number,
  ): Promise<Result<{ volume: number }, PlayerError>> {
    return this.record("setVolume", [actor, guildId, volume], { volume });
  }

  setLoop(
    actor: Actor,
    guildId: string,
    mode: LoopMode,
  ): Promise<Result<{ mode: LoopMode }, PlayerError>> {
    return this.record("setLoop", [actor, guildId, mode], { mode });
  }

  setAutoplay(
    actor: Actor,
    guildId: string,
    enabled: boolean,
  ): Promise<Result<{ enabled: boolean }, PlayerError>> {
    return this.record("setAutoplay", [actor, guildId, enabled], { enabled });
  }

  removeItem(actor: Actor, guildId: string, itemId: string): Promise<Result<void, PlayerError>> {
    return this.record("removeItem", [actor, guildId, itemId], undefined);
  }

  moveItem(
    actor: Actor,
    guildId: string,
    itemId: string,
    toIndex: number,
  ): Promise<Result<void, PlayerError>> {
    return this.record("moveItem", [actor, guildId, itemId, toIndex], undefined);
  }

  shuffle(actor: Actor, guildId: string): Promise<Result<void, PlayerError>> {
    return this.record("shuffle", [actor, guildId], undefined);
  }

  clear(actor: Actor, guildId: string): Promise<Result<void, PlayerError>> {
    return this.record("clear", [actor, guildId], undefined);
  }

  search(
    actor: Actor,
    guildId: string,
    query: string,
    limit: number,
  ): Promise<Result<Track[], PlayerError>> {
    return this.record("search", [actor, guildId, query, limit], [queueItem("x").track]);
  }

  related(
    actor: Actor,
    guildId: string,
    track: { source: "youtube"; sourceId: string },
  ): Promise<Result<Track[], PlayerError>> {
    return this.record("related", [actor, guildId, track], [queueItem("x").track]);
  }

  private async record<T>(
    method: keyof BridgeController,
    args: unknown[],
    value: T,
  ): Promise<Result<T, PlayerError>> {
    this.calls.push({ method, args });
    const outcome = this.outcome;
    this.outcome = null;
    if (outcome?.kind === "throw") throw outcome.error;
    if (outcome?.kind === "fail") return err(outcome.error);
    return ok(value);
  }
}
