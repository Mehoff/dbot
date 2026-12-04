"use client";

import AddIcon from "@mui/icons-material/Add";
import { Avatar, Button, Stack, Typography } from "@mui/material";
import type { InvitableGuild } from "./model";

/** Servers the user manages where the bot is missing. */
export function InviteSection({ guilds }: { guilds: InvitableGuild[] }) {
  if (guilds.length === 0) return null;
  return (
    <Stack spacing={1.5} component="section">
      <Typography variant="h6" component="h2">
        Add Hovorylka to a server
      </Typography>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
        {guilds.map((guild) => (
          <Button
            key={guild.id}
            variant="outlined"
            href={guild.inviteUrl}
            target="_blank"
            rel="noopener"
            startIcon={
              <Avatar src={guild.iconUrl ?? undefined} alt="" sx={{ width: 24, height: 24 }}>
                {guild.name.slice(0, 1)}
              </Avatar>
            }
            endIcon={<AddIcon />}
          >
            {guild.name}
          </Button>
        ))}
      </Stack>
    </Stack>
  );
}
