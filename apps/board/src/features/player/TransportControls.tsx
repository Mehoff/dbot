"use client";

import LogoutIcon from "@mui/icons-material/Logout";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RepeatIcon from "@mui/icons-material/Repeat";
import RepeatOneIcon from "@mui/icons-material/RepeatOne";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import StopIcon from "@mui/icons-material/Stop";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import { IconButton, Stack, Tooltip } from "@mui/material";
import type { ReactNode } from "react";
import { isInVoice, nextLoopMode, type PlayerView } from "./playerState";
import type { usePlayerActions } from "./usePlayerActions";

const LOOP_TITLES = { off: "Loop: off", queue: "Loop: queue", track: "Loop: track" } as const;

export function TransportControls({
  view,
  actions,
  withChannel,
  onMove,
}: {
  view: PlayerView;
  actions: ReturnType<typeof usePlayerActions>;
  /** Runs `then` in voice: directly, or after the channel picker (then with the picked id). */
  withChannel: (title: string, then: (voiceChannelId: string | undefined) => void) => void;
  onMove: () => void;
}) {
  const { snapshot, botOnline } = view;
  const { run, isPending } = actions;
  const status = snapshot?.status ?? "idle";
  const inVoice = isInVoice(snapshot);
  const hasQueue = (snapshot?.queue.length ?? 0) > 0;
  const off = !botOnline;

  const playPause = () => {
    if (status === "playing") {
      void run({ type: "pause" }, (v) => patchStatus(v, "paused"));
    } else if (status === "paused") {
      void run({ type: "resume" }, (v) => patchStatus(v, "playing"));
    } else {
      // A kept queue: join first when the bot isn't in voice, then start it.
      withChannel("Resume the queue in…", async (voiceChannelId) => {
        if (voiceChannelId && !(await run({ type: "join", voiceChannelId }))) return;
        await run({ type: "resume" });
      });
    }
  };
  const loop = snapshot?.loop ?? "off";
  const playing = status === "playing";

  return (
    <Stack direction="row" spacing={0.5} sx={{ justifyContent: "center", flexWrap: "wrap" }}>
      <Control
        title={playing ? "Pause" : "Play"}
        disabled={
          off || isPending("pause") || isPending("resume") || (!snapshot?.current && !hasQueue)
        }
        onClick={playPause}
        large
      >
        {playing ? <PauseIcon fontSize="large" /> : <PlayArrowIcon fontSize="large" />}
      </Control>
      <Control
        title="Skip"
        disabled={off || !snapshot?.current || isPending("skip")}
        onClick={() => void run({ type: "skip" })}
      >
        <SkipNextIcon />
      </Control>
      <Control
        title="Stop (clears the queue)"
        disabled={off || !inVoice || isPending("stop")}
        onClick={() => void run({ type: "stop" })}
      >
        <StopIcon />
      </Control>
      <Control
        title={LOOP_TITLES[loop]}
        disabled={off || isPending("setLoop")}
        onClick={() => void run({ type: "setLoop", mode: nextLoopMode(loop) })}
      >
        {loop === "track" ? (
          <RepeatOneIcon color="primary" />
        ) : (
          <RepeatIcon color={loop === "queue" ? "primary" : "inherit"} />
        )}
      </Control>
      <Control title="Move to another channel" disabled={off || !inVoice} onClick={onMove}>
        <SwapHorizIcon />
      </Control>
      <Control
        title="Leave (keeps the queue)"
        disabled={off || !inVoice || isPending("leave")}
        onClick={() => void run({ type: "leave" })}
      >
        <LogoutIcon />
      </Control>
    </Stack>
  );
}

function patchStatus(view: PlayerView, status: "playing" | "paused"): PlayerView {
  return view.snapshot ? { ...view, snapshot: { ...view.snapshot, status } } : view;
}

function Control({
  title,
  disabled,
  onClick,
  large,
  children,
}: {
  title: string;
  disabled: boolean;
  onClick: () => void;
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip title={title}>
      {/* The span keeps the tooltip working on a disabled button. */}
      <span>
        <IconButton
          aria-label={title}
          disabled={disabled}
          onClick={onClick}
          size={large ? "large" : "medium"}
        >
          {children}
        </IconButton>
      </span>
    </Tooltip>
  );
}
