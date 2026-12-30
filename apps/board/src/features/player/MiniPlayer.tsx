"use client";

import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import { Box, ButtonBase, IconButton, Stack, Typography } from "@mui/material";
import { Artwork } from "./Artwork";
import type { PlayerView } from "./playerState";
import { togglePlay, type WithChannel } from "./togglePlay";
import type { usePlayerActions } from "./usePlayerActions";

/** Phones: the current song and its main controls while another tab is open. */
export function MiniPlayer({
  view,
  actions,
  withChannel,
  onOpen,
}: {
  view: PlayerView;
  actions: ReturnType<typeof usePlayerActions>;
  withChannel: WithChannel;
  onOpen: () => void;
}) {
  const track = view.snapshot?.current?.track;
  if (!track) return null;
  const { run, isPending } = actions;
  const playing = view.snapshot?.status === "playing";
  const off = !view.botOnline;
  return (
    <Stack
      direction="row"
      sx={{ alignItems: "center", px: 1, py: 0.75, borderBottom: 1, borderColor: "divider" }}
    >
      <ButtonBase
        onClick={onOpen}
        aria-label={`Open the player: ${track.title}`}
        sx={{ flex: 1, minWidth: 0, gap: 1.5, justifyContent: "flex-start", textAlign: "left" }}
      >
        <Artwork src={track.artworkUrl} size={40} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
            {track.title}
          </Typography>
          <Typography variant="caption" color="textSecondary" noWrap component="p">
            {track.artists.join(", ")}
          </Typography>
        </Box>
      </ButtonBase>
      <IconButton
        aria-label={playing ? "Pause" : "Play"}
        color="primary"
        disabled={off || isPending("pause") || isPending("resume")}
        onClick={() => togglePlay(view, run, withChannel)}
      >
        {playing ? <PauseIcon /> : <PlayArrowIcon />}
      </IconButton>
      <IconButton
        aria-label="Skip"
        disabled={off || isPending("skip")}
        onClick={() => void run({ type: "skip" })}
      >
        <SkipNextIcon />
      </IconButton>
    </Stack>
  );
}
