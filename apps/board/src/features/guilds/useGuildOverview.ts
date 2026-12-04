"use client";

import { useQuery } from "@tanstack/react-query";
import { type GuildOverview, GuildOverviewSchema } from "./model";

export const OVERVIEW_QUERY_KEY = ["guilds", "overview"] as const;
const POLL_MS = 10_000;

export async function fetchOverview(refresh = false): Promise<GuildOverview> {
  const response = await fetch(`/api/guilds/summary${refresh ? "?refresh=1" : ""}`, {
    cache: "no-store",
  });
  if (response.status === 401) {
    const body: unknown = await response.json().catch(() => null);
    const reauth =
      typeof body === "object" && body !== null && "error" in body && body.error === "reauth";
    window.location.assign(reauth ? "/?reauth=1" : "/");
    throw new Error("Logged out");
  }
  if (!response.ok) throw new Error(`Couldn't load your servers (HTTP ${response.status})`);
  return GuildOverviewSchema.parse(await response.json());
}

/** The overview, server-rendered first, then polled every 10s (shared by the shell and the grid). */
export function useGuildOverview(initial: GuildOverview) {
  return useQuery({
    queryKey: OVERVIEW_QUERY_KEY,
    queryFn: () => fetchOverview(),
    initialData: initial,
    initialDataUpdatedAt: Date.now(),
    refetchInterval: POLL_MS,
  });
}
