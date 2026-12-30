"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import type { GarlandMode } from "./season";
import { useHoliday } from "./useHoliday";

const BULB_COLORS = ["#FF5D5D", "#FFB454", "#5FD38D", "#5AB8FF", "#C79BFF"];
const SPACING_PX = 56;
/** Enough for a 2700px wide window; the rest is clipped. */
const BULBS = Array.from({ length: 48 }, (_, i) => i);

const twinkle = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0.1; }
`;
const wave = keyframes`
  0%, 45%, 100% { opacity: 0.1; }
  15% { opacity: 1; }
`;

function animation(mode: GarlandMode, i: number): string {
  // Uneven periods, so the bulbs never fall into step.
  if (mode === "twinkle")
    return `${twinkle} ${1.3 + ((i * 7) % 5) * 0.35}s ease-in-out ${-i * 0.37}s infinite`;
  if (mode === "wave") return `${wave} 2s linear ${(i % 10) * 0.2 - 2}s infinite`;
  return "none";
}

/** A string of lights across the top. Clicking any bulb switches how they glow. */
export function Garland({ top }: { top: string | number }) {
  const { on, garland, switchGarland } = useHoliday();
  if (!on) return null;
  return (
    // One button for all bulbs: one tab stop, and the gaps between them let clicks through.
    <Box
      component="button"
      type="button"
      onClick={switchGarland}
      aria-label={`Garland lights: ${garland}. Switch`}
      sx={{
        position: "absolute",
        top,
        left: 0,
        right: 0,
        display: "flex",
        overflowX: "clip",
        p: 0,
        border: 0,
        background: "none",
        pointerEvents: "none",
        "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main" },
      }}
    >
      {BULBS.map((i) => {
        const color = BULB_COLORS[i % BULB_COLORS.length];
        return (
          <Box
            key={i}
            component="span"
            sx={{ position: "relative", flex: `0 0 ${SPACING_PX}px`, height: 34 }}
          >
            <Box
              component="svg"
              viewBox="0 0 56 16"
              aria-hidden
              sx={{ position: "absolute", inset: 0, width: SPACING_PX, height: 16 }}
            >
              <path d="M0 1 Q28 19 56 1" fill="none" stroke="#3E6B52" strokeWidth="1.5" />
            </Box>
            <Box
              component="span"
              sx={{
                position: "absolute",
                left: "50%",
                top: 8,
                width: 24,
                height: 26,
                ml: "-12px",
                pointerEvents: "auto",
                cursor: "pointer",
                // The socket.
                "&::before": {
                  content: '""',
                  position: "absolute",
                  left: 9,
                  top: 0,
                  width: 6,
                  height: 5,
                  borderRadius: "1px",
                  bgcolor: "#3E6B52",
                },
              }}
            >
              <Box component="span" sx={{ ...bulbSx, bgcolor: color, opacity: 0.3 }} />
              {garland !== "off" && (
                <Box
                  component="span"
                  sx={{
                    ...bulbSx,
                    bgcolor: color,
                    boxShadow: `0 0 10px 2px ${color}`,
                    animation: animation(garland, i),
                    "@media (prefers-reduced-motion: reduce)": { animation: "none" },
                  }}
                />
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

const bulbSx = {
  position: "absolute",
  left: 7,
  top: 4,
  width: 10,
  height: 14,
  borderRadius: "50% 50% 50% 50% / 40% 40% 60% 60%",
} as const;
