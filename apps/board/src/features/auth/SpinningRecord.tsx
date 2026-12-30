"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { colors } from "../../theme/theme";

const spin = keyframes`to { transform: rotate(360deg); }`;

/** The landing page's picture: what this is about, before any text. */
export function SpinningRecord() {
  return (
    <Box
      aria-hidden
      sx={{
        position: "relative",
        width: { xs: 180, sm: 220 },
        aspectRatio: "1",
        borderRadius: "50%",
        boxShadow: `0 16px 60px rgba(0, 0, 0, 0.35), 0 0 90px ${colors.amber}40`,
      }}
    >
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background: [
            // Hole, label with a darker sector (so the turning shows), then the grooves.
            "radial-gradient(circle, #14121B 0 3%, transparent 3.5%)",
            `radial-gradient(circle, transparent 0 34%, #17151D 34.5%)`,
            `conic-gradient(${colors.orange} 0 25%, ${colors.amber} 25%)`,
          ].join(", "),
          animation: `${spin} 6s linear infinite`,
          "@media (prefers-reduced-motion: reduce)": { animation: "none" },
        }}
      />
      {/* Grooves and the light on them stay put while the record turns. */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          background: [
            "conic-gradient(from 20deg, transparent 0 8%, rgba(255, 255, 255, 0.18) 13%, transparent 19% 50%, rgba(255, 255, 255, 0.18) 63%, transparent 69%)",
            "repeating-radial-gradient(circle, transparent 0 3px, rgba(255, 255, 255, 0.06) 3px 4px)",
          ].join(", "),
          mask: "radial-gradient(circle, transparent 0 35%, #000 35.5%)",
        }}
      />
    </Box>
  );
}
