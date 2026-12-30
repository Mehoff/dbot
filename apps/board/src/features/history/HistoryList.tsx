"use client";

import type { HistoryEndReason } from "@hovorylka/db";
import ReplayIcon from "@mui/icons-material/Replay";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  type ChipProps,
  CircularProgress,
  IconButton,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Artwork } from "../player/Artwork";
import { loadHistory } from "./actions";
import type { HistoryEntry } from "./model";

const REASON_CHIPS: Record<HistoryEndReason, { label: string; color: ChipProps["color"] }> = {
  finished: { label: "Played", color: "success" },
  skipped: { label: "Skipped", color: "default" },
  stopped: { label: "Stopped", color: "default" },
  interrupted: { label: "Interrupted", color: "warning" },
  error: { label: "Error", color: "error" },
};

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(ms: number, now: number): string {
  const minutes = Math.round((ms - now) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/** F11: the guild's play history, newest first, loaded 50 at a time as you scroll. */
const VIA_NOTES: Partial<Record<HistoryEntry["via"], string>> = {
  dashboard: " (dashboard)",
  restore: " (resumed after a restart)",
};

function requestedTitle({ via, requestedBy }: HistoryEntry): string {
  return via === "autoplay" ? "Autoplay" : `${requestedBy.name}${VIA_NOTES[via] ?? ""}`;
}

export function HistoryList({
  guildId,
  playKey,
  onRequeue,
  disabled,
}: {
  guildId: string;
  /** Changes when a track starts or repeats: the newest page is refetched to show it. */
  playKey: string | null;
  onRequeue: (entry: HistoryEntry) => void;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const key = ["history", guildId] as const;
  const history = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await loadHistory(guildId, pageParam);
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch exactly when a play starts
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: key });
  }, [playKey]);

  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = history;
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (history.isPending) return <CircularProgress sx={{ m: 2 }} />;
  if (history.isError) return <Alert severity="error">{history.error.message}</Alert>;
  const entries = history.data.pages.flatMap((page) => page.entries);
  if (entries.length === 0)
    return <Typography color="textSecondary">Nothing has been played here yet.</Typography>;
  const now = Date.now();

  return (
    <Stack spacing={0.5}>
      {entries.map((entry) => {
        const chip = entry.endReason
          ? REASON_CHIPS[entry.endReason]
          : { label: "Playing", color: "primary" as const };
        return (
          <Stack
            key={entry.id}
            direction="row"
            spacing={1.5}
            sx={{ alignItems: "center", py: 0.5 }}
          >
            <Artwork src={entry.track.artworkUrl} size={40} />
            <ListItemText
              primary={entry.track.title}
              secondary={`${entry.track.artists.join(", ")} · ${ago(entry.startedAt, now)}`}
              slotProps={{
                primary: { noWrap: true, variant: "body2" },
                secondary: { noWrap: true },
              }}
              sx={{ minWidth: 0, flex: 1 }}
            />
            <Tooltip title={requestedTitle(entry)}>
              <Avatar
                src={
                  entry.via === "autoplay" ? undefined : (entry.requestedBy.avatarUrl ?? undefined)
                }
                alt={requestedTitle(entry)}
                sx={{ width: 24, height: 24, fontSize: 12 }}
              >
                {requestedTitle(entry).slice(0, 1)}
              </Avatar>
            </Tooltip>
            {entry.playCount > 1 && (
              <Tooltip title={`Played ${entry.playCount} times in a row`}>
                <Chip size="small" variant="outlined" label={`×${entry.playCount}`} />
              </Tooltip>
            )}
            <Chip
              size="small"
              label={chip.label}
              color={chip.color}
              sx={{ display: { xs: "none", sm: "inline-flex" } }}
            />
            <Tooltip title="Add to the queue again">
              <span>
                <IconButton
                  aria-label="Re-queue"
                  disabled={disabled}
                  onClick={() => onRequeue(entry)}
                >
                  <ReplayIcon />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        );
      })}
      <Box ref={sentinel} sx={{ display: "flex", justifyContent: "center", py: 1 }}>
        {hasNextPage && (
          <Button onClick={() => void fetchNextPage()} loading={isFetchingNextPage}>
            Load more
          </Button>
        )}
      </Box>
    </Stack>
  );
}
