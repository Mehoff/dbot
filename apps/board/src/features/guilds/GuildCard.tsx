"use client";

import GraphicEqIcon from "@mui/icons-material/GraphicEq";
import QueueMusicIcon from "@mui/icons-material/QueueMusic";
import {
  Avatar,
  Box,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  type ChipProps,
  Stack,
  Typography,
} from "@mui/material";
import NextLink from "next/link";
import type { CardStatus, GuildCard as GuildCardModel } from "./model";

const STATUS_CHIPS: Record<CardStatus, { label: string; color: ChipProps["color"] }> = {
  playing: { label: "Playing", color: "success" },
  paused: { label: "Paused", color: "warning" },
  idle: { label: "Idle", color: "default" },
  offline: { label: "Bot offline", color: "error" },
};

export function GuildCard({ guild }: { guild: GuildCardModel }) {
  const chip = STATUS_CHIPS[guild.status];
  return (
    <Card variant="outlined" sx={{ height: "100%" }}>
      <CardActionArea component={NextLink} href={`/guilds/${guild.id}`} sx={{ height: "100%" }}>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <Avatar src={guild.iconUrl ?? undefined} alt="">
                {guild.name.slice(0, 1)}
              </Avatar>
              <Typography variant="subtitle1" noWrap sx={{ flex: 1, minWidth: 0 }}>
                {guild.name}
              </Typography>
              <Chip size="small" label={chip.label} color={chip.color} />
            </Stack>

            {guild.track ? (
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
                <Avatar
                  variant="rounded"
                  src={guild.track.artworkUrl ?? undefined}
                  alt=""
                  sx={{ width: 48, height: 48 }}
                >
                  <GraphicEqIcon />
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" noWrap>
                    {guild.track.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap component="p">
                    {guild.track.artists.join(", ")}
                  </Typography>
                </Box>
              </Stack>
            ) : (
              <Typography variant="body2" color="text.secondary">
                {guild.status === "offline" ? "The bot isn't running." : "Nothing playing."}
              </Typography>
            )}

            <Stack direction="row" spacing={2} sx={{ color: "text.secondary" }}>
              {guild.voiceChannelName && (
                <Typography variant="caption" noWrap>
                  🔈 {guild.voiceChannelName}
                </Typography>
              )}
              {guild.queueLength > 0 && (
                <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
                  <QueueMusicIcon fontSize="inherit" />
                  <Typography variant="caption">{guild.queueLength} in queue</Typography>
                </Stack>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </CardActionArea>
    </Card>
  );
}
