"use server";

import type { TrackDto } from "@hovorylka/shared";
import { getSessionUser } from "@/server/auth/session";
import { services } from "@/server/services";
import type { ActionResult } from "./actionResult";

// Server actions are public POST endpoints: arguments are `unknown` until PlayerCommandService
// has validated them, and access is checked there for every call.

/** Any player command except search (pause, skip, play, queueMove, ...). */
export async function controlPlayer(guildId: unknown, action: unknown): Promise<ActionResult> {
  return services().commands.control(await getSessionUser(), guildId, action);
}

export async function searchTracks(
  guildId: unknown,
  query: unknown,
): Promise<ActionResult<TrackDto[]>> {
  return services().commands.search(await getSessionUser(), guildId, { query });
}
