"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { IconButton, Stack, Typography } from "@mui/material";
import NextLink from "next/link";

/** A page's title with the way back to the server list. */
export function BackToServers({ title }: { title: string }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
      <IconButton
        component={NextLink}
        href="/guilds"
        edge="start"
        aria-label="Back to your servers"
      >
        <ArrowBackIcon />
      </IconButton>
      <Typography variant="h5" component="h1" noWrap>
        {title}
      </Typography>
    </Stack>
  );
}
