"use client";

import type { GuildMeta } from "@hovorylka/shared";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import {
  Dialog,
  DialogTitle,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Typography,
} from "@mui/material";

/** Joinable voice channels from the bot's guild meta (any member may pick any of them). */
export function VoiceChannelPicker({
  meta,
  open,
  title,
  onPick,
  onClose,
}: {
  meta: GuildMeta | null;
  open: boolean;
  title: string;
  onPick: (channelId: string) => void;
  onClose: () => void;
}) {
  const channels = meta?.voiceChannels ?? [];
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>{title}</DialogTitle>
      {channels.length === 0 ? (
        <Typography sx={{ px: 3, pb: 3 }} color="text.secondary">
          The bot doesn't see any voice channels here.
        </Typography>
      ) : (
        <List sx={{ pt: 0 }}>
          {channels.map((channel) => (
            <ListItemButton
              key={channel.id}
              disabled={!channel.canJoin}
              onClick={() => onPick(channel.id)}
            >
              <ListItemIcon>
                <VolumeUpIcon />
              </ListItemIcon>
              <ListItemText
                primary={channel.name}
                secondary={
                  channel.canJoin
                    ? `${channel.members} listening`
                    : "The bot can't join (no permission or full)"
                }
              />
            </ListItemButton>
          ))}
        </List>
      )}
    </Dialog>
  );
}
