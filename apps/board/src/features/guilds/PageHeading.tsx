"use client";

import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { IconButton, Stack, Typography } from "@mui/material";
import NextLink from "next/link";

/** A page's title with the way back: to the server list, unless told otherwise. */
export function PageHeading({
  title,
  backHref = "/guilds",
  backLabel = "Back to your servers",
}: {
  title: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
      <IconButton component={NextLink} href={backHref} edge="start" aria-label={backLabel}>
        <ArrowBackIcon />
      </IconButton>
      <Typography variant="h5" component="h1" noWrap>
        {title}
      </Typography>
    </Stack>
  );
}
