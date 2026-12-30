"use client";

import type { TrackDto } from "@hovorylka/shared";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import QueuePlayNextIcon from "@mui/icons-material/QueuePlayNext";
import {
  IconButton,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  Stack,
  Tooltip,
} from "@mui/material";
import { Artwork } from "./Artwork";
import { formatTime } from "./playerState";
import type { EnqueueHandler } from "./SearchPanel";

/** Tracks that can be added: search results and similar songs. */
export function TrackResults({
  tracks,
  disabled,
  onEnqueue,
}: {
  tracks: TrackDto[];
  disabled: boolean;
  onEnqueue: EnqueueHandler;
}) {
  return (
    <List dense disablePadding>
      {tracks.map((track) => (
        <ListItem
          key={track.sourceId}
          secondaryAction={
            <Stack direction="row">
              <Tooltip title="Play next">
                <span>
                  <IconButton
                    aria-label="Play next"
                    onClick={() => onEnqueue({ track }, "next")}
                    disabled={disabled}
                  >
                    <QueuePlayNextIcon />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Add to queue">
                <span>
                  <IconButton
                    aria-label="Add to queue"
                    onClick={() => onEnqueue({ track }, "end")}
                    disabled={disabled}
                  >
                    <PlaylistAddIcon />
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
          }
        >
          <ListItemAvatar>
            <Artwork src={track.artworkUrl} size={40} />
          </ListItemAvatar>
          <ListItemText
            primary={track.title}
            secondary={[
              track.artists.join(", "),
              track.durationMs === null ? "LIVE" : formatTime(track.durationMs),
            ].join(" · ")}
            slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
            sx={{ pr: 6 }}
          />
        </ListItem>
      ))}
    </List>
  );
}
