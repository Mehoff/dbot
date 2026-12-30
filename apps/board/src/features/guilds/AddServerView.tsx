"use client";

import AddIcon from "@mui/icons-material/Add";
import {
  Avatar,
  Button,
  Card,
  List,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material";
import { BackToServers } from "./BackToServers";
import type { GuildOverview } from "./model";
import { useGuildOverview } from "./useGuildOverview";

/**
 * Servers the user manages where the bot is missing. The links leave for Discord in this tab, and
 * Discord comes back through `/api/guilds/added`, whether the bot was added or not.
 */
export function AddServerView({ initial }: { initial: GuildOverview }) {
  const { data } = useGuildOverview(initial);
  return (
    <Stack spacing={3} sx={{ maxWidth: 640, mx: "auto" }}>
      <BackToServers title="Add to a server" />
      <Typography color="textSecondary">
        {data.invitable.length > 0
          ? "Pick one of the servers you manage. Discord will ask you to confirm."
          : "Every server you manage already has Hovorylka, or you don't manage any. Ask a server's admin to add it."}
      </Typography>
      {data.invitable.length > 0 && (
        <Card variant="outlined">
          <List disablePadding>
            {data.invitable.map((guild, i) => (
              <ListItemButton
                key={guild.id}
                component="a"
                href={guild.inviteUrl}
                divider={i < data.invitable.length - 1}
                sx={{ py: 1.5 }}
              >
                <ListItemAvatar>
                  <Avatar src={guild.iconUrl ?? undefined} alt="">
                    {guild.name.slice(0, 1)}
                  </Avatar>
                </ListItemAvatar>
                <ListItemText
                  primary={guild.name}
                  slotProps={{ primary: { noWrap: true, sx: { fontWeight: 600 } } }}
                />
                <AddIcon color="primary" />
              </ListItemButton>
            ))}
          </List>
        </Card>
      )}
      {/* The list above is cached for two minutes, so a server made just now may be missing. */}
      <Button href={data.inviteUrl} sx={{ alignSelf: "center" }}>
        Don't see your server? Choose it in Discord
      </Button>
    </Stack>
  );
}
