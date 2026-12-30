"use server";

import { BOT_EVENT_TYPES } from "@hovorylka/db";
import { SnowflakeSchema } from "@hovorylka/shared";
import { z } from "zod";
import { getSessionUser } from "@/server/auth/session";
import { ForbiddenError } from "@/server/errors";
import { services } from "@/server/services";
import type { ActionResult } from "../player/actionResult";
import { type LogPage, PROBLEMS } from "./model";

const InputSchema = z.object({
  guildId: SnowflakeSchema,
  cursor: z.string().max(200).nullable(),
  type: z.enum([...BOT_EVENT_TYPES, PROBLEMS]).nullable(),
});

/** One page of a guild's log (newest first). Same access rule as every guild call. */
export async function loadLogs(
  guildId: unknown,
  cursor: unknown,
  type: unknown,
): Promise<ActionResult<LogPage>> {
  const input = InputSchema.safeParse({ guildId, cursor, type });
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
  const { guildId: id, ...options } = input.data;
  return { ok: true, data: await services().logs.list(id, options) };
}
