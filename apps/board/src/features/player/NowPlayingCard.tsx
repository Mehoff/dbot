"use client";

import MusicNoteIcon from "@mui/icons-material/MusicNote";
import { Avatar, Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import type { PlayerView } from "./playerState";
import { formatTime } from "./playerState";
import { usePlaybackPosition } from "./usePlaybackPosition";

/** Artwork, title, requester and a read-only progress bar (no seeking in iteration 1). */
export function NowPlayingCard({ view }: { view: PlayerView }) {
  const { snapshot } = view;
  const position = usePlaybackPosition(snapshot, view.clockOffsetMs);
  const item = snapshot?.current ?? null;

  if (!item) {
    const kept = snapshot?.queue.length ?? 0;
    return (
      <Card variant="outlined">
        <CardContent>
          <Stack spacing={1} sx={{ alignItems: "center", py: 4, textAlign: "center" }}>
            <MusicNoteIcon sx={{ fontSize: 48, color: "text.disabled" }} />
            <Typography variant="h6">Nothing playing</Typography>
            <Typography variant="body2" color="text.secondary">
              {kept > 0 ? `${kept} songs are waiting in the queue.` : "Search for a song to start."}
            </Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  const { track } = item;
  const duration = track.durationMs;
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack spacing={2}>
          <Box
            component="img"
            src={track.artworkUrl}
            alt=""
            sx={{
              width: "100%",
              aspectRatio: "16 / 9",
              objectFit: "cover",
              borderRadius: 1,
              bgcolor: "action.hover",
            }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography
              variant="h6"
              component="a"
              href={track.url}
              target="_blank"
              rel="noopener"
              sx={{ color: "inherit" }}
            >
              {track.title}
            </Typography>
            <Typography color="text.secondary" noWrap>
              {[track.artists.join(", "), track.album].filter(Boolean).join(" · ")}
            </Typography>
          </Box>
          {track.isLive || duration === null ? (
            <Typography variant="caption" color="error">
              ● LIVE
            </Typography>
          ) : (
            <Box>
              <LinearProgress
                variant="determinate"
                value={duration > 0 ? (position / duration) * 100 : 0}
                aria-label="Progress"
              />
              <Stack direction="row" sx={{ justifyContent: "space-between", mt: 0.5 }}>
                <Typography variant="caption">{formatTime(position)}</Typography>
                <Typography variant="caption">
                  -{formatTime(Math.max(0, duration - position))}
                </Typography>
              </Stack>
            </Box>
          )}
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Avatar src={item.requestedBy.avatarUrl} sx={{ width: 24, height: 24 }}>
              {item.requestedBy.displayName.slice(0, 1)}
            </Avatar>
            <Typography variant="caption" color="text.secondary">
              Requested by {item.requestedBy.displayName}
            </Typography>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}
