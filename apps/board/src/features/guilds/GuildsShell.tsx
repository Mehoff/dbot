"use client";

import {
  Alert,
  AppBar,
  Box,
  Container,
  MenuItem,
  Select,
  Toolbar,
  Typography,
} from "@mui/material";
import NextLink from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeToggle } from "../../theme/ThemeToggle";
import { type PublicUser, UserMenu } from "../auth/UserMenu";
import type { GuildOverview } from "./model";
import { useGuildOverview } from "./useGuildOverview";

/** Top bar (logo, guild switcher, theme, user) + the "bot offline" banner, for every /guilds page. */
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
  const router = useRouter();
  const { guildId } = useParams<{ guildId?: string }>();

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
            sx={{ color: "inherit", textDecoration: "none", mr: 1 }}
          >
            Hovorylka
          </Typography>
          {data.guilds.length > 0 && (
            <Select
              size="small"
              value={guildId ?? ""}
              displayEmpty
              onChange={(event) =>
                router.push(event.target.value ? `/guilds/${event.target.value}` : "/guilds")
              }
              sx={{ minWidth: 0, maxWidth: { xs: 140, sm: 260 } }}
              inputProps={{ "aria-label": "Server" }}
            >
              <MenuItem value="">All servers</MenuItem>
              {data.guilds.map((guild) => (
                <MenuItem key={guild.id} value={guild.id}>
                  {guild.name}
                </MenuItem>
              ))}
            </Select>
          )}
          <Box sx={{ flex: 1 }} />
          <ThemeToggle />
          <UserMenu user={user} />
        </Toolbar>
      </AppBar>
      {!data.botOnline && (
        <Alert severity="error" square>
          The bot is offline. Playback controls come back when it does.
        </Alert>
      )}
      <Container maxWidth="lg" sx={{ py: 4 }}>
        {children}
      </Container>
    </>
  );
}
