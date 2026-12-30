"use client";

import type { BridgeAction } from "@hovorylka/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { controlPlayer } from "./actions";
import { type PlayerView, playerQueryKey } from "./playerState";
import { useToast } from "./Toaster";

type ControlAction = Exclude<BridgeAction, { type: "search" | "related" }>;

/**
 * Sends player commands. `optimistic` patches the cache at once and is rolled back on failure
 * (F10: only pause/resume, volume and reorder); everything else waits for the next snapshot.
 */
export function usePlayerActions(guildId: string) {
  const queryClient = useQueryClient();
  const notify = useToast();
  const [pending, setPending] = useState<ReadonlySet<ControlAction["type"]>>(new Set());

  const run = useCallback(
    async (
      action: ControlAction,
      optimistic?: (view: PlayerView) => PlayerView,
    ): Promise<boolean> => {
      const key = playerQueryKey(guildId);
      const before = queryClient.getQueryData<PlayerView>(key);
      const patched = optimistic && before ? optimistic(before) : null;
      if (patched) queryClient.setQueryData(key, patched);
      setPending((set) => new Set(set).add(action.type));
      try {
        const result = await controlPlayer(guildId, action);
        if (result.ok) return true;
        if (result.code === "unauthenticated") window.location.assign("/");
        notify(result.message, "error");
      } catch {
        notify("Couldn't reach the dashboard server. Try again.", "error");
      } finally {
        setPending((set) => {
          const next = new Set(set);
          next.delete(action.type);
          return next;
        });
      }
      // Failed: undo the patch, unless a newer snapshot has already replaced it.
      if (patched && queryClient.getQueryData(key) === patched)
        queryClient.setQueryData(key, before);
      return false;
    },
    [guildId, queryClient, notify],
  );

  return { run, isPending: (type: ControlAction["type"]) => pending.has(type) };
}

export type RunAction = ReturnType<typeof usePlayerActions>["run"];
