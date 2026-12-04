"use client";

import RefreshIcon from "@mui/icons-material/Refresh";
import { Alert, Box, Button, Grid, Stack, Typography } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { GuildCard } from "./GuildCard";
import { InviteSection } from "./InviteSection";
import type { GuildOverview } from "./model";
import { fetchOverview, OVERVIEW_QUERY_KEY, useGuildOverview } from "./useGuildOverview";

export function GuildOverviewView({ initial }: { initial: GuildOverview }) {
  const { data, isError } = useGuildOverview(initial);
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  // "Refresh" refetches the user's Discord guilds too (after joining a server or adding the bot).
  async function refresh() {
    setRefreshing(true);
    try {
      queryClient.setQueryData(OVERVIEW_QUERY_KEY, await fetchOverview(true));
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <Stack spacing={4}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
        <Typography variant="h5" component="h1">
          Your servers
        </Typography>
        <Button startIcon={<RefreshIcon />} onClick={refresh} loading={refreshing}>
          Refresh
        </Button>
      </Box>
      {isError && <Alert severity="warning">Couldn't update the status. Retrying…</Alert>}

      {data.guilds.length === 0 ? (
        <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
          <Typography color="text.secondary">
            None of your servers has Hovorylka yet. Add it to a server you manage, then press
            Refresh.
          </Typography>
          <Button variant="contained" href={data.inviteUrl} target="_blank" rel="noopener">
            Add Hovorylka
          </Button>
        </Stack>
      ) : (
        <Grid container spacing={2}>
          {data.guilds.map((guild) => (
            <Grid key={guild.id} size={{ xs: 12, sm: 6, md: 4 }}>
              <GuildCard guild={guild} />
            </Grid>
          ))}
        </Grid>
      )}

      <InviteSection guilds={data.invitable} />
    </Stack>
  );
}
