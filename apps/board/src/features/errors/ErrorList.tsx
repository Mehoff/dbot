"use client";

import type { BotEventLevel, BotEventType } from "@hovorylka/db";
import {
  Alert,
  Box,
  Button,
  Chip,
  type ChipProps,
  CircularProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { loadErrors } from "./actions";
import { describeEntry, type ErrorEntry, EVENT_TYPE_LABELS } from "./model";

const LEVEL_COLORS: Record<BotEventLevel, ChipProps["color"]> = {
  info: "default",
  warn: "warning",
  error: "error",
};
/** The bot writes the event while it publishes the new state, so give the write a moment. */
const REFETCH_DELAY_MS = 1_000;

const time = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** F18: the guild's error log, newest first. */
export function ErrorList({
  guildId,
  lastErrorAt,
}: {
  guildId: string;
  /** Changes when something fails: the list is refetched to show it. */
  lastErrorAt: number | null;
}) {
  const [type, setType] = useState<BotEventType | "">("");
  const queryClient = useQueryClient();
  const errors = useInfiniteQuery({
    queryKey: ["errors", guildId, type],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await loadErrors(guildId, pageParam, type || null);
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
    getNextPageParam: (last) => last.nextCursor,
  });
  useEffect(() => {
    if (lastErrorAt === null) return;
    const timer = setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: ["errors", guildId] }),
      REFETCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [lastErrorAt, guildId, queryClient]);

  const entries = errors.data?.pages.flatMap((page) => page.entries) ?? [];
  return (
    <Stack spacing={1}>
      <TextField
        select
        size="small"
        label="Show"
        value={type}
        onChange={(event) => setType(event.target.value as BotEventType | "")} // Only our own options.
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
        sx={{ alignSelf: "flex-start", minWidth: 220 }}
      >
        <MenuItem value="">Everything</MenuItem>
        {Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => (
          <MenuItem key={value} value={value}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      {errors.isPending && <CircularProgress sx={{ m: 2 }} />}
      {errors.isError && <Alert severity="error">{errors.error.message}</Alert>}
      {errors.isSuccess && entries.length === 0 && (
        <Typography color="text.secondary">No errors in the last 30 days.</Typography>
      )}
      {entries.map((entry) => (
        <ErrorRow key={entry.id} entry={entry} />
      ))}
      {errors.hasNextPage && (
        <Button
          onClick={() => void errors.fetchNextPage()}
          loading={errors.isFetchingNextPage}
          sx={{ alignSelf: "center" }}
        >
          Load more
        </Button>
      )}
    </Stack>
  );
}

function ErrorRow({ entry }: { entry: ErrorEntry }) {
  return (
    <Box sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Chip
          size="small"
          label={EVENT_TYPE_LABELS[entry.type]}
          color={LEVEL_COLORS[entry.level]}
        />
        <Typography variant="caption" color="text.secondary">
          {time.format(entry.createdAt)}
          {entry.everyGuild && " · all servers"}
        </Typography>
      </Stack>
      {entry.track && (
        <Typography variant="body2" noWrap sx={{ mt: 0.5 }}>
          {entry.track.title}
        </Typography>
      )}
      <Typography variant="body2" color="text.secondary">
        {describeEntry(entry)}
      </Typography>
      {entry.message && (
        <Box component="details" sx={{ mt: 0.5 }}>
          <Typography component="summary" variant="caption" sx={{ cursor: "pointer" }}>
            Details
          </Typography>
          <Typography
            variant="caption"
            sx={{ fontFamily: "monospace", overflowWrap: "anywhere", userSelect: "text" }}
          >
            {entry.message}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
