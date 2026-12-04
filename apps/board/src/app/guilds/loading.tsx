import { Grid, Skeleton, Stack } from "@mui/material";

export default function GuildsLoading() {
  return (
    <Stack spacing={4}>
      <Skeleton variant="text" width={200} height={40} />
      <Grid container spacing={2}>
        {[0, 1, 2].map((i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, md: 4 }}>
            <Skeleton variant="rounded" height={150} />
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}
