"use client";

import AllInclusiveIcon from "@mui/icons-material/AllInclusive";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RepeatIcon from "@mui/icons-material/Repeat";
import RepeatOneIcon from "@mui/icons-material/RepeatOne";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import { IconButton, Stack, Tooltip } from "@mui/material";
import { nextLoopMode, type PlayerView } from "./playerState";
import { togglePlay, type WithChannel } from "./togglePlay";
import type { usePlayerActions } from "./usePlayerActions";

const LOOP_TITLES = { off: "Loop: off", queue: "Loop: queue", track: "Loop: track" } as const;

/** Loop, play/pause, skip, autoplay. What ends the session is in `SessionControls`. */
export function TransportControls({
  view,
  actions,
  withChannel,
}: {
  view: PlayerView;
  actions: ReturnType<typeof usePlayerActions>;
  withChannel: WithChannel;
}) {
  const { snapshot, botOnline } = view;
  const { run, isPending } = actions;
  const off = !botOnline;
  const loop = snapshot?.loop ?? "off";
  const autoplay = snapshot?.autoplay ?? false;
  const autoplayTitle = `Autoplay similar songs: ${autoplay ? "on" : "off"}`;
  const playing = snapshot?.status === "playing";
  const playTitle = playing ? "Pause" : "Play";
  const playable = Boolean(snapshot?.current) || (snapshot?.queue.length ?? 0) > 0;

  return (
    <Stack direction="row" spacing={3} sx={{ justifyContent: "center", alignItems: "center" }}>
      <Tooltip title={LOOP_TITLES[loop]}>
        {/* The spans keep the tooltips working on disabled buttons. */}
        <span>
          <IconButton
            aria-label={LOOP_TITLES[loop]}
            color={loop === "off" ? "default" : "primary"}
            disabled={off || isPending("setLoop")}
            onClick={() => void run({ type: "setLoop", mode: nextLoopMode(loop) })}
          >
            {loop === "track" ? <RepeatOneIcon /> : <RepeatIcon />}
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={playTitle}>
        <span>
          <IconButton
            aria-label={playTitle}
            disabled={off || isPending("pause") || isPending("resume") || !playable}
            onClick={() => togglePlay(view, run, withChannel)}
            sx={{
              width: 64,
              height: 64,
              bgcolor: "primary.main",
              color: "primary.contrastText",
              "&:hover": { bgcolor: "primary.dark" },
              "&.Mui-disabled": { bgcolor: "action.disabledBackground" },
            }}
          >
            {playing ? <PauseIcon fontSize="large" /> : <PlayArrowIcon fontSize="large" />}
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title="Skip">
        <span>
          <IconButton
            aria-label="Skip"
            disabled={off || !snapshot?.current || isPending("skip")}
            onClick={() => void run({ type: "skip" })}
          >
            <SkipNextIcon />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title={autoplayTitle}>
        <span>
          <IconButton
            aria-label="Autoplay similar songs"
            aria-pressed={autoplay}
            color={autoplay ? "primary" : "default"}
            disabled={off || isPending("setAutoplay")}
            onClick={() => void run({ type: "setAutoplay", enabled: !autoplay })}
          >
            <AllInclusiveIcon />
          </IconButton>
        </span>
      </Tooltip>
    </Stack>
  );
}
