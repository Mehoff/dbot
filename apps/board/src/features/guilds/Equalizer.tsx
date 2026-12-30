"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";

const bounce = keyframes`
  0%, 100% { transform: scaleY(0.3); }
  50% { transform: scaleY(1); }
`;
const BAR_MS = [900, 650, 800];

/** Three bouncing bars: "this one is playing". Decorative, it doesn't follow the sound. */
export function Equalizer() {
  return (
    <Box
      component="span"
      aria-hidden
      sx={{ display: "inline-flex", gap: "2px", height: 12, alignItems: "flex-end" }}
    >
      {BAR_MS.map((ms) => (
        <Box
          key={ms}
          component="span"
          sx={{
            width: 3,
            height: "100%",
            borderRadius: 1,
            bgcolor: "currentColor",
            transformOrigin: "bottom",
            animation: `${bounce} ${ms}ms ease-in-out infinite`,
            "@media (prefers-reduced-motion: reduce)": { animation: "none" },
          }}
        />
      ))}
    </Box>
  );
}
