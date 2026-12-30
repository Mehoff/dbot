import {
  type Actor,
  BRIDGE_RESULT_SCHEMAS,
  type BridgeAction,
  BridgeActionSchema,
  type BridgeReply,
  MAX_SEARCH_LIMIT,
  SnowflakeSchema,
  type TrackDto,
  TrackDtoSchema,
} from "@hovorylka/shared";
import { z } from "zod";
import type { ActionResult } from "../../features/player/actionResult.ts";
import { ForbiddenError } from "../errors.ts";
import type { GuildAccessService, SessionUser } from "../GuildAccessService.ts";

export interface CommandBridge {
  send(guildId: string, actor: Actor, action: BridgeAction): Promise<BridgeReply>;
}

type Access = Pick<GuildAccessService, "assertCanControl" | "toActor">;

/** Everything the dashboard may send except the lookups (which have their own methods and results). */
const ControlActionSchema = BridgeActionSchema.refine(
  (action) => action.type !== "search" && action.type !== "related",
  { message: "lookups have their own actions" },
);

const SearchInputSchema = z.object({
  query: z.string().trim().min(1).max(200),
  limit: z.number().int().min(1).max(MAX_SEARCH_LIMIT).default(10),
});

/** The id ends up in a Redis key, so only what YouTube ids look like. */
const RelatedInputSchema = TrackDtoSchema.pick({ source: true }).extend({
  sourceId: z.string().regex(/^[\w-]{1,64}$/),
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
    return this.lookup(user, parsedGuild.data, { type: "search", ...input.data });
  }

  /** F21: songs similar to `track`. */
  async related(
    user: SessionUser | null,
    guildId: unknown,
    track: unknown,
  ): Promise<ActionResult<TrackDto[]>> {
    const input = z
      .object({ guildId: SnowflakeSchema, track: RelatedInputSchema })
      .safeParse({ guildId, track });
    if (!input.success) return invalid();
    return this.lookup(user, input.data.guildId, { type: "related", track: input.data.track });
  }

  private async lookup(
    user: SessionUser | null,
    guildId: string,
    action: Extract<BridgeAction, { type: "search" | "related" }>,
  ): Promise<ActionResult<TrackDto[]>> {
    const reply = await this.authorizedSend(user, guildId, action);
    if (!reply.ok) return reply;
    const data = BRIDGE_RESULT_SCHEMAS[action.type].safeParse(reply.data);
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
