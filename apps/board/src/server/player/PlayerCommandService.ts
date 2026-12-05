import {
  type Actor,
  BRIDGE_RESULT_SCHEMAS,
  type BridgeAction,
  BridgeActionSchema,
  type BridgeReply,
  MAX_SEARCH_LIMIT,
  SnowflakeSchema,
  type TrackDto,
} from "@hovorylka/shared";
import { z } from "zod";
import type { ActionResult } from "../../features/player/actionResult.ts";
import { ForbiddenError } from "../errors.ts";
import type { GuildAccessService, SessionUser } from "../GuildAccessService.ts";

export interface CommandBridge {
  send(guildId: string, actor: Actor, action: BridgeAction): Promise<BridgeReply>;
}

type Access = Pick<GuildAccessService, "assertCanControl" | "toActor">;

/** Everything the dashboard may send except `search` (which has its own method and result). */
const ControlActionSchema = BridgeActionSchema.refine((action) => action.type !== "search", {
  message: "search has its own action",
});

const SearchInputSchema = z.object({
  query: z.string().trim().min(1).max(200),
  limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).default(10),
});

/**
 * F10's server actions in one testable place: validate (never trust the client), check access,
 * build the actor from the session, send over the bridge, and map the reply.
 */
export class PlayerCommandService {
  constructor(
    private readonly access: Access,
    private readonly bridge: CommandBridge,
  ) {}

  async control(
    user: SessionUser | null,
    guildId: unknown,
    action: unknown,
  ): Promise<ActionResult> {
    const input = z
      .object({ guildId: SnowflakeSchema, action: ControlActionSchema })
      .safeParse({ guildId, action });
    if (!input.success) return invalid();
    const reply = await this.authorizedSend(user, input.data.guildId, input.data.action);
    return reply.ok ? { ok: true, data: null } : reply;
  }

  async search(
    user: SessionUser | null,
    guildId: unknown,
    raw: unknown,
  ): Promise<ActionResult<TrackDto[]>> {
    const parsedGuild = SnowflakeSchema.safeParse(guildId);
    const input = SearchInputSchema.safeParse(raw);
    if (!parsedGuild.success || !input.success) return invalid();
    const reply = await this.authorizedSend(user, parsedGuild.data, {
      type: "search",
      ...input.data,
    });
    if (!reply.ok) return reply;
    const data = BRIDGE_RESULT_SCHEMAS.search.safeParse(reply.data);
    return data.success ? { ok: true, data: data.data.tracks } : invalid();
  }

  private async authorizedSend(
    user: SessionUser | null,
    guildId: string,
    action: BridgeAction,
  ): Promise<{ ok: true; data?: unknown } | { ok: false; code: string; message: string }> {
    if (!user) return { ok: false, code: "unauthenticated", message: "Log in again." };
    try {
      await this.access.assertCanControl(user, guildId);
    } catch (error) {
      if (error instanceof ForbiddenError)
        return { ok: false, code: "forbidden", message: error.message };
      throw error;
    }
    const reply = await this.bridge.send(guildId, this.access.toActor(user), action);
    return reply.ok ? { ok: true, data: reply.data } : { ok: false, ...reply.error };
  }
}

function invalid(): { ok: false; code: string; message: string } {
  return { ok: false, code: "invalid", message: "That request wasn't valid." };
}
