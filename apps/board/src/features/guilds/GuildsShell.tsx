"use client";

import { Alert, AppBar, Box, Container, Toolbar, Typography } from "@mui/material";
import NextLink from "next/link";
import type { ReactNode } from "react";
import { ThemeToggle } from "../../theme/ThemeToggle";
import { displayFont } from "../../theme/theme";
import { type PublicUser, UserMenu } from "../auth/UserMenu";
import { Garland } from "../holidays/Garland";
import { HolidayToggle } from "../holidays/HolidayToggle";
import { LogsButton } from "../logs/LogsButton";
import type { GuildOverview } from "./model";
import { useGuildOverview } from "./useGuildOverview";

/** Top bar (logo, theme, logs, user) + the "bot offline" banner, for every /guilds page. */
export function GuildsShell({
  user,
  initial,
  children,
}: {
  user: PublicUser;
  initial: GuildOverview;
  children: ReactNode;
}) {
  const { data } = useGuildOverview(initial);

  return (
    <>
      <AppBar
        position="sticky"
        color="default"
        elevation={0}
        sx={{ borderBottom: 1, borderColor: "divider" }}
      >
        <Toolbar sx={{ gap: 1 }}>
          <Typography
            variant="h6"
            component={NextLink}
            href="/guilds"
            sx={{
              fontFamily: displayFont,
              fontSize: "1.1rem",
              color: "inherit",
              textDecoration: "none",
            }}
          >
            Hovorylka
          </Typography>
          <Box sx={{ flex: 1 }} />
          <HolidayToggle />
          <ThemeToggle />
          <LogsButton />
          <UserMenu user={user} />
        </Toolbar>
        <Garland top="100%" />
      </AppBar>
      {!data.botOnline && (
        <Alert severity="error" square>
          The bot is offline. Playback controls come back when it does.
        </Alert>
      )}
      <Container maxWidth="lg" sx={{ pt: 5, pb: 4 }}>
        {children}
      </Container>
    </>
  );
}
