"use client";

import { Alert, Button, Stack } from "@mui/material";

export default function GuildsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
      <Alert severity="error">Something went wrong loading your servers.</Alert>
      <Button variant="outlined" onClick={reset}>
        Try again
      </Button>
    </Stack>
  );
}
