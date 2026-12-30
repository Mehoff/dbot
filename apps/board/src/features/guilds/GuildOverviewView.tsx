"use client";

import { Alert, Grid, Stack, Typography } from "@mui/material";
import { AddServerCard } from "./AddServerCard";
import { GuildCard } from "./GuildCard";
import { byActivity, type GuildOverview } from "./model";
import { useGuildOverview } from "./useGuildOverview";

export function GuildOverviewView({ initial }: { initial: GuildOverview }) {
  const { data, isError } = useGuildOverview(initial);
  return (
    <Stack spacing={4}>
      <Typography variant="h5" component="h1">
        Your servers
      </Typography>
      {isError && <Alert severity="warning">Couldn't update the status. Retrying…</Alert>}
      {data.guilds.length === 0 && (
        <Typography color="textSecondary">None of your servers has Hovorylka yet.</Typography>
      )}
      <Grid container spacing={2}>
        {byActivity(data.guilds).map((guild) => (
          <Grid key={guild.id} size={{ xs: 12, sm: 6, md: 4 }}>
            <GuildCard guild={guild} />
          </Grid>
        ))}
        <Grid size={{ xs: 12, sm: 6, md: 4 }}>
          <AddServerCard />
        </Grid>
      </Grid>
    </Stack>
  );
}
