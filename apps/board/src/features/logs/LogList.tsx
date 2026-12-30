"use client";

import type { BotEventLevel } from "@hovorylka/db";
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
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { loadLogs } from "./actions";
import { describeEntry, EVENT_TYPE_LABELS, type LogEntry, type LogFilter, PROBLEMS } from "./model";

const LEVEL_COLORS: Record<BotEventLevel, ChipProps["color"]> = {
  info: "default",
  warn: "warning",
  error: "error",
};
/** This page has no live stream. The browser only asks while its tab is visible. */
const REFETCH_MS = 15_000;

const time = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** F18: the guild's log, newest first. */
export function LogList({ guildId }: { guildId: string }) {
  const [type, setType] = useState<LogFilter | "">("");
  const logs = useInfiniteQuery({
    queryKey: ["logs", guildId, type],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const result = await loadLogs(guildId, pageParam, type || null);
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: REFETCH_MS,
  });
  const entries = logs.data?.pages.flatMap((page) => page.entries) ?? [];
  return (
    <Stack spacing={1}>
      <TextField
        select
        size="small"
        label="Show"
        value={type}
        onChange={(event) => setType(event.target.value as LogFilter | "")} // Only our own options.
        slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
        sx={{ alignSelf: "flex-start", minWidth: 220 }}
      >
        <MenuItem value="">Everything</MenuItem>
        <MenuItem value={PROBLEMS}>Problems only</MenuItem>
        {Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => (
          <MenuItem key={value} value={value}>
            {label}
          </MenuItem>
        ))}
      </TextField>
      {logs.isPending && <CircularProgress sx={{ m: 2 }} />}
      {logs.isError && <Alert severity="error">{logs.error.message}</Alert>}
      {logs.isSuccess && entries.length === 0 && (
        <Typography color="textSecondary">Nothing here from the last 30 days.</Typography>
      )}
      {entries.map((entry) => (
        <LogRow key={entry.id} entry={entry} />
      ))}
      {logs.hasNextPage && (
        <Button
          onClick={() => void logs.fetchNextPage()}
          loading={logs.isFetchingNextPage}
          sx={{ alignSelf: "center" }}
        >
          Load more
        </Button>
      )}
    </Stack>
  );
}

function LogRow({ entry }: { entry: LogEntry }) {
  return (
    <Box sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
        <Chip
          size="small"
          label={EVENT_TYPE_LABELS[entry.type]}
          color={LEVEL_COLORS[entry.level]}
        />
        <Typography variant="caption" color="textSecondary">
          {time.format(entry.createdAt)}
          {entry.everyGuild && " · all servers"}
        </Typography>
      </Stack>
      {entry.track && (
        <Typography variant="body2" noWrap sx={{ mt: 0.5 }}>
          {entry.track.title}
        </Typography>
      )}
      <Typography variant="body2" color="textSecondary">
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
