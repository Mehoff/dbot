import type { BridgeCommand, BridgeResults } from "@hovorylka/shared";
import { ok, type Result } from "../core/Result.ts";
import type { EnqueueResult } from "../player/GuildPlayer.ts";
import type { PlayerController } from "../player/PlayerController.ts";
import type { PlayerError } from "../player/playerError.ts";
import type { QueueItem } from "../player/TrackQueue.ts";

/** What the bridge calls. Every action goes through PlayerController, like Discord commands do. */
export type BridgeController = Pick<
  PlayerController,
  | "play"
  | "pause"
  | "resume"
  | "skip"
  | "stop"
  | "leave"
  | "join"
  | "setVolume"
  | "setLoop"
  | "setAutoplay"
  | "removeItem"
  | "moveItem"
  | "shuffle"
  | "clear"
  | "search"
  | "related"
>;

/** Runs one command. The `ok` value is the reply's `data` (`BRIDGE_RESULT_SCHEMAS`). */
export async function dispatchCommand(
  controller: BridgeController,
  { actor: sent, guildId, action }: BridgeCommand,
): Promise<Result<unknown, PlayerError>> {
  // Whatever the sender claims, a bridge command comes from the dashboard.
  const actor = { ...sent, origin: "dashboard" as const };
  switch (action.type) {
    case "play": {
      const result = await controller.play(actor, guildId, action.input, {
        voiceChannelId: action.voiceChannelId,
        position: action.position,
        playlist: action.playlist === undefined ? undefined : action.playlist ? "all" : "single",
      });
      return result.ok ? ok(toPlayResult(result.value)) : result;
    }
    case "pause":
      return controller.pause(actor, guildId);
    case "resume":
      return controller.resume(actor, guildId);
    case "skip":
      return controller.skip(actor, guildId) satisfies Promise<
        Result<BridgeResults["skip"], PlayerError>
      >;
    case "stop":
      return controller.stop(actor, guildId) satisfies Promise<
        Result<BridgeResults["stop"], PlayerError>
      >;
    case "leave":
      return controller.leave(actor, guildId);
    case "join":
      return controller.join(actor, guildId, action.voiceChannelId);
    case "setVolume":
      return controller.setVolume(actor, guildId, action.volume);
    case "setLoop":
      return controller.setLoop(actor, guildId, action.mode);
    case "setAutoplay":
      return controller.setAutoplay(actor, guildId, action.enabled);
    case "queueRemove":
      return controller.removeItem(actor, guildId, action.itemId);
    case "queueMove":
      return controller.moveItem(actor, guildId, action.itemId, action.toIndex);
    case "queueShuffle":
      return controller.shuffle(actor, guildId);
    case "queueClear":
      return controller.clear(actor, guildId);
    case "search": {
      const result = await controller.search(actor, guildId, action.query, action.limit);
      return result.ok ? ok({ tracks: result.value } satisfies BridgeResults["search"]) : result;
    }
    case "related": {
      const result = await controller.related(actor, guildId, action.track);
      return result.ok ? ok({ tracks: result.value } satisfies BridgeResults["related"]) : result;
    }
  }
}

/** A playlist can add hundreds of items: the reply only carries the first one. */
function toPlayResult({ added, started, position }: EnqueueResult): BridgeResults["play"] {
  // enqueue() returns queue_full instead of an empty `added`.
  const first = added[0] as QueueItem;
  return { added: added.length, first, started, position };
}
