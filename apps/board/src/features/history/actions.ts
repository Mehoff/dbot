"use server";

import { SnowflakeSchema } from "@hovorylka/shared";
import { z } from "zod";
import { getSessionUser } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { services } from "@/server/services";
import type { ActionResult } from "../player/actionResult";
import type { HistoryPage } from "./model";

const InputSchema = z.object({ guildId: SnowflakeSchema, cursor: z.string().max(200).nullable() });

/** One page of a guild's play history (newest first). Same access rule as every guild call. */
export async function loadHistory(
  guildId: unknown,
  cursor: unknown,
): Promise<ActionResult<HistoryPage>> {
  const input = InputSchema.safeParse({ guildId, cursor });
  if (!input.success) return { ok: false, code: "invalid", message: "That request wasn't valid." };
  const user = await getSessionUser();
  if (!user) return { ok: false, code: "unauthenticated", message: "Log in again." };
  try {
    await services().guildAccess.assertCanControl(user, input.data.guildId);
  } catch (error) {
    if (error instanceof ForbiddenError)
      return { ok: false, code: "forbidden", message: error.message };
    throw error;
  }
  return {
    ok: true,
    data: await services().history.list(input.data.guildId, { cursor: input.data.cursor }),
  };
}
