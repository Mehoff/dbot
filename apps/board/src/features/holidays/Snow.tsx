"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import { colors } from "../../theme/theme";
import { useHoliday } from "./useHoliday";

/** Far to near: bigger, brighter and faster. `drift` is sideways tiles per loop. */
const LAYERS = [
  { tile: 420, count: 16, radius: 1.1, opacity: 0.4, pxPerSecond: 20, drift: 0 },
  { tile: 560, count: 13, radius: 1.8, opacity: 0.55, pxPerSecond: 34, drift: 1 },
  { tile: 740, count: 11, radius: 2.8, opacity: 0.75, pxPerSecond: 52, drift: 0 },
] as const;

/** Flake `i` in a tile: a low-discrepancy sequence, scattered without clumps or a visible grid. */
function flakeAt(i: number, tile: number, radius: number): string {
  const along = (step: number) => Math.round(radius + ((i * step) % 1) * (tile - 2 * radius));
  return `${along(0.7549)}px ${along(0.5698)}px`;
}

// Whole tiles per loop, so it has no seam.
const falls = LAYERS.map(
  ({ tile, drift }) => keyframes`
    from { transform: translate3d(0, 0, 0); }
    to { transform: translate3d(${tile * drift}px, ${tile}px, 0); }
  `,
);

/** Falling snow behind the content: plain CSS layers that only move, so they stay cheap. */
export function Snow() {
  const { on } = useHoliday();
  if (!on) return null;
  return (
    <Box
      aria-hidden
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        overflow: "hidden",
        pointerEvents: "none",
        "@media (prefers-reduced-motion: reduce)": { display: "none" },
      }}
    >
      {LAYERS.map(({ tile, count, radius, opacity, pxPerSecond }, i) => (
        <Box
          key={tile}
          sx={(theme) => {
            const paint = (color: string) =>
              Array.from(
                { length: count },
                (_, n) =>
                  `radial-gradient(circle at ${flakeAt(n + 1, tile, radius)}, ${color} ${radius * 0.6}px, transparent ${radius}px)`,
              ).join(", ");
            return {
              position: "absolute",
              inset: `-${tile}px 0 0 -${tile}px`,
              opacity,
              // White snow would vanish on the light background.
              backgroundImage: paint("#8FA3CC"),
              backgroundSize: `${tile}px ${tile}px`,
              animation: `${falls[i]} ${tile / pxPerSecond}s linear infinite`,
              ...theme.applyStyles("dark", { backgroundImage: paint(colors.snow) }),
            };
          }}
        />
      ))}
    </Box>
  );
}
