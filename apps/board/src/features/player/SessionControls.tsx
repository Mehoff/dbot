"use client";

import LogoutIcon from "@mui/icons-material/Logout";
import StopIcon from "@mui/icons-material/Stop";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import { Button, Dialog, DialogActions, DialogTitle, Stack, Tooltip } from "@mui/material";
import { useState } from "react";
import { isInVoice, type PlayerView } from "./playerState";
import type { usePlayerActions } from "./usePlayerActions";

/** Move, leave, stop: rarely used and disruptive, so away from play and skip. Only while in voice. */
export function SessionControls({
  view,
  actions,
  onMove,
}: {
  view: PlayerView;
  actions: ReturnType<typeof usePlayerActions>;
  onMove: () => void;
}) {
  const { run, isPending } = actions;
  const [confirmStop, setConfirmStop] = useState(false);
  if (!isInVoice(view.snapshot)) return null;
  const off = !view.botOnline;
  const queued = view.snapshot?.queue.length ?? 0;
  const stop = () => void run({ type: "stop" });

  return (
    <Stack
      direction="row"
      spacing={1}
      sx={{ justifyContent: "center", pt: 1.5, borderTop: 1, borderColor: "divider" }}
    >
      <Button
        size="small"
        color="inherit"
        startIcon={<SwapHorizIcon />}
        disabled={off}
        onClick={onMove}
        sx={{ color: "text.secondary" }}
      >
        Move
      </Button>
      <Tooltip title="Leaves the channel and keeps the queue">
        <span>
          <Button
            size="small"
            color="inherit"
            startIcon={<LogoutIcon />}
            disabled={off || isPending("leave")}
            onClick={() => void run({ type: "leave" })}
            sx={{ color: "text.secondary" }}
          >
            Leave
          </Button>
        </span>
      </Tooltip>
      <Tooltip title="Stops the music and clears the queue">
        <span>
          <Button
            size="small"
            color="error"
            startIcon={<StopIcon />}
            disabled={off || isPending("stop")}
            onClick={() => (queued > 0 ? setConfirmStop(true) : stop())}
          >
            Stop
          </Button>
        </span>
      </Tooltip>

      <Dialog open={confirmStop} onClose={() => setConfirmStop(false)}>
        <DialogTitle>
          Stop the music and clear {queued === 1 ? "1 track" : `${queued} tracks`} from the queue?
        </DialogTitle>
        <DialogActions>
          <Button onClick={() => setConfirmStop(false)}>Cancel</Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => {
              setConfirmStop(false);
              stop();
            }}
          >
            Stop
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
