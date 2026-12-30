"use client";

import { MAX_VOLUME } from "@hovorylka/shared";
import VolumeOffIcon from "@mui/icons-material/VolumeOff";
import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import { Slider, Stack, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import type { PlayerView } from "./playerState";
import type { RunAction } from "./usePlayerActions";

const DEBOUNCE_MS = 150;

/** Local value while dragging, a debounced setVolume, and a final commit on release. */
export function VolumeSlider({ view, run }: { view: PlayerView; run: RunAction }) {
  const volume = view.snapshot?.volume ?? 100;
  const [dragging, setDragging] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const send = (value: number) =>
    run({ type: "setVolume", volume: value }, (v) =>
      v.snapshot ? { ...v, snapshot: { ...v.snapshot, volume: value } } : v,
    );
  const shown = dragging ?? volume;

  return (
    <Stack
      direction="row"
      spacing={2}
      sx={{ alignItems: "center", width: "100%", maxWidth: 320, alignSelf: "center" }}
    >
      {shown === 0 ? <VolumeOffIcon color="action" /> : <VolumeUpIcon color="action" />}
      <Slider
        aria-label="Volume"
        size="small"
        // Neutral, so it doesn't read as a second progress bar. The mark is the normal level.
        sx={{ color: "text.secondary" }}
        marks={[{ value: 100 }]}
        min={0}
        max={MAX_VOLUME}
        value={shown}
        disabled={!view.botOnline || !view.snapshot}
        onChange={(_, value) => {
          setDragging(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void send(value), DEBOUNCE_MS);
        }}
        onChangeCommitted={(_, value) => {
          clearTimeout(timer.current);
          setDragging(null);
          void send(value);
        }}
      />
      <Typography variant="body2" sx={{ minWidth: 40, textAlign: "right" }}>
        {shown}%
      </Typography>
    </Stack>
  );
}
