"use client";

import { Button, Stack, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { relatedTracks } from "./actions";
import type { PlayerView } from "./playerState";
import type { EnqueueHandler } from "./SearchPanel";
import { suggestions } from "./suggestions";
import { TrackResults } from "./TrackResults";

const SHOWN = 6;

/** F21: songs like the current one. An extra, so without any (or on an error) there's just nothing. */
export function RelatedList({
  guildId,
  view,
  onEnqueue,
}: {
  guildId: string;
  view: PlayerView;
  onEnqueue: EnqueueHandler;
}) {
  const { snapshot, botOnline } = view;
  const current = snapshot?.current?.track;
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
  const related = useQuery({
    queryKey: ["related", guildId, current?.sourceId],
    queryFn: async () => {
      if (!current) return [];
      const { source, sourceId } = current;
      const result = await relatedTracks(guildId, { source, sourceId });
      if (!result.ok) throw new Error(result.message);
      return result.data;
    },
    enabled: botOnline && current !== undefined && !current.isLive,
    // One answer per song: a list that reshuffles while someone picks from it is worse than an old one.
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });

  if (!snapshot || !current || !related.data) return null;
  const tracks = suggestions(related.data, snapshot);
  if (tracks.length === 0) return null;
  const expanded = expandedFor === current.sourceId;
  return (
    <Stack component="section" spacing={0.5}>
      <Typography variant="subtitle1" component="h2">
        Similar songs
      </Typography>
      <TrackResults
        tracks={expanded ? tracks : tracks.slice(0, SHOWN)}
        disabled={!botOnline}
        onEnqueue={onEnqueue}
      />
      {!expanded && tracks.length > SHOWN && (
        <Button
          size="small"
          onClick={() => setExpandedFor(current.sourceId)}
          sx={{ alignSelf: "center" }}
        >
          Show more
        </Button>
      )}
    </Stack>
  );
}
