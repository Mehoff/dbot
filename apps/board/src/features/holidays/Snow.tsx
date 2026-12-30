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

/**
 * One tile of flakes as an SVG image, so the browser draws it once and then only moves a texture.
 * A radial-gradient per flake looks the same, but Firefox repaints each one over the whole screen on
 * every frame, which took the page from 120 to 35 fps.
 */
function flakes({ tile, count, radius }: (typeof LAYERS)[number], color: string): string {
  // A low-discrepancy sequence: scattered without clumps or a visible grid.
  const along = (i: number, step: number) =>
    Math.round(radius + ((i * step) % 1) * (tile - 2 * radius));
  const circles = Array.from(
    { length: count },
    (_, n) =>
      `<circle cx="${along(n + 1, 0.7549)}" cy="${along(n + 1, 0.5698)}" r="${radius * 0.8}"/>`,
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${tile}" fill="${color}">${circles}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

// Whole tiles per loop, so it has no seam.
const falls = LAYERS.map(
  ({ tile, drift }) => keyframes`
    from { transform: translate3d(0, 0, 0); }
    to { transform: translate3d(${tile * drift}px, ${tile}px, 0); }
  `,
);

/** Falling snow behind the content: three image layers that only move. */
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
      {LAYERS.map((layer, i) => (
        <Box
          key={layer.tile}
          sx={(theme) => ({
            position: "absolute",
            inset: `-${layer.tile}px 0 0 -${layer.tile}px`,
            opacity: layer.opacity,
            // White snow would vanish on the light background.
            backgroundImage: flakes(layer, "#8FA3CC"),
            backgroundSize: `${layer.tile}px ${layer.tile}px`,
            animation: `${falls[i]} ${layer.tile / layer.pxPerSecond}s linear infinite`,
            ...theme.applyStyles("dark", { backgroundImage: flakes(layer, colors.snow) }),
          })}
        />
      ))}
    </Box>
  );
}
