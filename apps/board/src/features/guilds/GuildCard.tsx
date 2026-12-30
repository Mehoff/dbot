"use client";

import QueueMusicIcon from "@mui/icons-material/QueueMusic";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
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
import { Artwork } from "../player/Artwork";
import { Equalizer } from "./Equalizer";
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
    <Card
      variant="outlined"
      sx={{ height: "100%", ...(guild.status === "playing" && { borderColor: "primary.main" }) }}
    >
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
              <Chip
                size="small"
                label={
                  <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
                    {guild.status === "playing" && <Equalizer />}
                    <span>{chip.label}</span>
                  </Stack>
                }
                color={chip.color}
              />
            </Stack>

            {guild.track ? (
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
                <Artwork src={guild.track.artworkUrl} size={72} />
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle1" noWrap>
                    {guild.track.title}
                  </Typography>
                  <Typography variant="caption" color="textSecondary" noWrap component="p">
                    {guild.track.artists.join(", ")}
                  </Typography>
                </Box>
              </Stack>
            ) : (
              <Box sx={{ minHeight: 72, display: "flex", alignItems: "center" }}>
                {guild.status === "offline" ? (
                  <Typography variant="body2" color="textSecondary">
                    The bot isn't running.
                  </Typography>
                ) : (
                  <Typography variant="body2" color="textSecondary">
                    It's quiet here.{" "}
                    <Box component="span" sx={{ color: "primary.main", fontWeight: 600 }}>
                      {guild.queueLength > 0 ? "Resume the queue" : "Put something on"}
                    </Box>
                  </Typography>
                )}
              </Box>
            )}

            <Stack direction="row" spacing={2} sx={{ color: "text.secondary" }}>
              {guild.voiceChannelName && (
                <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", minWidth: 0 }}>
                  <VolumeUpIcon fontSize="inherit" />
                  <Typography variant="caption" noWrap>
                    {guild.voiceChannelName}
                  </Typography>
                </Stack>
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
