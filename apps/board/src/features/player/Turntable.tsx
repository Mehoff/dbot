"use client";

import type { PlayerStatus, QueueItemDto } from "@hovorylka/shared";
import { Box } from "@mui/material";
import { keyframes, type SxProps, type Theme } from "@mui/material/styles";
import { useState } from "react";
import { colors } from "../../theme/theme";
import { useHoliday } from "../holidays/useHoliday";
import { artworkZoom } from "./artworkZoom";
import { type Disc, initialDiscs, settleDisc, swapDiscs, tonearmAngle } from "./discSwap";

/** The deck's materials: a walnut-dark or pale plinth, metal and rubber. */
const DECK = {
  cream: "#FBF7F0",
  metalLight: "#D9D4DE",
  metal: "#A49DB0",
  metalDark: "#6F6880",
  metalDarker: "#3A3547",
  night: "#191621",
} as const;

/** 33⅓ rpm. */
const REVOLUTION_MS = 1_800;
const TAKE_OFF_MS = 650;
const PUT_ON_MS = 800;
/** The new record starts moving in while the old one is still on its way out. */
const PUT_ON_DELAY_MS = 450;

const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;
// Lifted a little off the spindle, then slid out to the left while it rolls.
const takeOff = keyframes`
  0% { transform: none; opacity: 1; }
  25% { transform: translateY(-3%) scale(1.04); opacity: 1; }
  85% { opacity: 1; }
  100% { transform: translate(-150%, -3%) scale(1.04) rotate(-120deg); opacity: 0; }
`;
// Comes in from the right, over the spindle, and is lowered onto the platter.
const putOn = keyframes`
  0% { transform: translate(150%, -3%) scale(1.04) rotate(120deg); opacity: 0; }
  15% { opacity: 1; }
  75% { transform: translateY(-3%) scale(1.04); }
  100% { transform: none; opacity: 1; }
`;

type Sx = SxProps<Theme>;

/**
 * The record deck: the current song's artwork is the record, which spins while it plays. A song
 * change takes the old record off to the left and puts the next one on (if the queue has one).
 * Geometry is in `cqw` (the deck's width), so it scales as one picture.
 */
export function Turntable({
  current,
  status,
  progress,
}: {
  current: QueueItemDto | null;
  status: PlayerStatus;
  /** 0..1 through the song; null for live streams. */
  progress: number | null;
}) {
  const [discs, setDiscs] = useState(() => initialDiscs(current));
  const [shownId, setShownId] = useState(current?.id ?? null);
  // Derived during render (not in an effect) so the swap starts on the same frame as the new song.
  const currentId = current?.id ?? null;
  if (currentId !== shownId) {
    setShownId(currentId);
    setDiscs(swapDiscs(discs, current));
  }

  const { on: holiday } = useHoliday();
  const settled = discs.length > 0 && discs.every((disc) => disc.phase === "on");
  const onRecord = settled && (status === "playing" || status === "paused");
  const angle = tonearmAngle(onRecord, progress);

  return (
    <Box sx={{ position: "relative", containerType: "inline-size" }}>
      <Box
        sx={plinthSx}
        role="img"
        aria-label={current ? `Record: ${current.track.title}` : "Empty turntable"}
      >
        <Box sx={platterSx} />
        {discs.map((disc) => (
          <Record
            key={disc.id}
            disc={disc}
            festive={holiday}
            spinning={disc.phase === "on" && status === "playing"}
            onSettled={() => setDiscs((all) => settleDisc(all, disc.id))}
          />
        ))}
        <Box sx={spindleSx} />
        <Tonearm angle={angle} />
        <Box sx={badgeSx}>
          <Box sx={ledSx(status)} />
          33⅓
        </Box>
      </Box>
      {holiday && <SnowCap />}
    </Box>
  );
}

function Record({
  disc,
  festive,
  spinning,
  onSettled,
}: {
  disc: Disc;
  /** A peppermint label instead of the middle of the cover. */
  festive: boolean;
  spinning: boolean;
  onSettled: () => void;
}) {
  const artwork = disc.track.artworkUrl;
  return (
    <Box
      onAnimationEnd={(event) => {
        // Only this element's own swap animation, not the endless spin bubbling up.
        if (event.target === event.currentTarget) onSettled();
      }}
      sx={{
        position: "absolute",
        left: "6cqw",
        top: "7cqw",
        width: "59cqw",
        height: "59cqw",
        borderRadius: "50%",
        boxShadow: "0 1.2cqw 3cqw rgba(0, 0, 0, 0.45)",
        animation:
          disc.phase === "leaving"
            ? `${takeOff} ${TAKE_OFF_MS}ms ease-in both`
            : disc.phase === "entering"
              ? `${putOn} ${PUT_ON_MS}ms cubic-bezier(0.2, 0.7, 0.2, 1) ${disc.delayed ? PUT_ON_DELAY_MS : 0}ms both`
              : "none",
        // Still ends (so the record is removed or settled), just without the motion.
        "@media (prefers-reduced-motion: reduce)": {
          animationDuration: "1ms",
          animationDelay: "0ms",
        },
      }}
    >
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          overflow: "hidden",
          backgroundColor: "#111",
          animation: `${spin} ${REVOLUTION_MS}ms linear infinite`,
          animationPlayState: spinning ? "running" : "paused",
          "@media (prefers-reduced-motion: reduce)": { animation: "none" },
        }}
      >
        {artwork && (
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              backgroundImage: `url("${artwork}")`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              transform: `scale(${artworkZoom(artwork)})`,
            }}
          />
        )}
        {/* Grooves, then the vinyl darkening toward the rim (the label in the middle stays clear). */}
        <Box
          sx={{
            position: "absolute",
            inset: 0,
            background: [
              "repeating-radial-gradient(circle, transparent 0 0.45cqw, rgba(0, 0, 0, 0.22) 0.45cqw 0.6cqw)",
              "radial-gradient(circle, transparent 0 34%, rgba(0, 0, 0, 0.2) 36%, rgba(0, 0, 0, 0.45) 70%, rgba(0, 0, 0, 0.85) 97%, #111 100%)",
            ].join(", "),
            mask: "radial-gradient(circle, transparent 0 32%, #000 32.5%)",
          }}
        />
        {/* The label's edge, so the clear middle reads as a paper label. */}
        <Box
          sx={{
            position: "absolute",
            inset: "33%",
            borderRadius: "50%",
            boxShadow: "0 0 0 0.3cqw rgba(0, 0, 0, 0.55), inset 0 0 1.5cqw rgba(0, 0, 0, 0.35)",
            ...(festive && {
              background: "repeating-conic-gradient(#D5303E 0 30deg, #FFF6EE 30deg 60deg)",
            }),
          }}
        />
      </Box>
      {/* Light reflected off the vinyl: it stays put while the record turns under it. */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          borderRadius: "50%",
          pointerEvents: "none",
          background:
            "conic-gradient(from 20deg, transparent 0 8%, rgba(255, 255, 255, 0.16) 13%, transparent 19% 50%, rgba(255, 255, 255, 0.16) 63%, transparent 69%)",
          mask: "radial-gradient(circle, transparent 0 33%, #000 34%)",
        }}
      />
    </Box>
  );
}

/** Snow lying on the deck's top edge. */
function SnowCap() {
  return (
    <Box
      component="svg"
      viewBox="0 0 100 7"
      aria-hidden
      sx={{
        position: "absolute",
        left: 0,
        top: "-1.8cqw",
        width: "100cqw",
        height: "7cqw",
        overflow: "visible",
        filter: "drop-shadow(0 0.5cqw 0.6cqw rgba(58, 53, 71, 0.35))",
      }}
    >
      <path
        d="M1 5 C1 2 4 1.2 9 1.4 C18 0.2 28 1.6 38 0.9 C50 0 62 1.5 74 0.8 C84 0.2 92 1.2 95 1.4 C98 1.6 99 3 99 5 C98 6.6 96 6.2 95 4.6 C93 3.4 90 3.4 88 4.6 C86 6.4 83 6 82 4.2 C76 3 70 3.2 66 4 C64 6.2 60 6 59 4 C52 2.8 46 3 41 3.8 C39 5.4 36 5.2 35 3.8 C29 3 24 3 20 4 C18 6.6 14 6.4 13 4.4 C10 3.4 7 3.6 5 4.8 C4 6.4 2 6.4 1 5 Z"
        fill={colors.snow}
      />
    </Box>
  );
}

/** Pivots at the top right; `angle` is clockwise from straight down (see `tonearmAngle`). */
function Tonearm({ angle }: { angle: number }) {
  return (
    <>
      <Box sx={armBaseSx} />
      <Box
        sx={{
          position: "absolute",
          left: "88cqw",
          top: "13cqw",
          width: 0,
          height: 0,
          transform: `rotate(${angle}deg)`,
          transition: "transform 900ms cubic-bezier(0.4, 0, 0.2, 1)",
          zIndex: 2,
          filter: "drop-shadow(0.6cqw 1cqw 0.8cqw rgba(0, 0, 0, 0.4))",
        }}
      >
        {/* Counterweight behind the pivot. */}
        <Box
          sx={partSx(
            { left: "-2.4cqw", top: "-9cqw", width: "4.8cqw", height: "6cqw", radius: "0.8cqw" },
            "weight",
          )}
        />
        <Box
          sx={partSx(
            { left: "-0.6cqw", top: "-4cqw", width: "1.2cqw", height: "52cqw", radius: "0.6cqw" },
            "arm",
          )}
        />
        {/* Headshell with the cartridge. */}
        <Box
          sx={partSx(
            { left: "-2cqw", top: "47cqw", width: "4cqw", height: "6.5cqw", radius: "0.6cqw" },
            "head",
          )}
        />
        <Box
          sx={partSx(
            { left: "-2.6cqw", top: "-1.8cqw", width: "5.2cqw", height: "3.6cqw", radius: "50%" },
            "arm",
          )}
        />
      </Box>
    </>
  );
}

const plinthSx: Sx = (theme) => ({
  position: "relative",
  height: "75cqw",
  overflow: "hidden",
  borderRadius: "3cqw",
  background: `linear-gradient(150deg, ${DECK.cream}, #E9E2D8)`,
  boxShadow: "inset 0 0 0 1px rgba(58, 53, 71, 0.16), inset 0 -1cqw 2cqw rgba(58, 53, 71, 0.1)",
  ...theme.applyStyles("dark", {
    background: `linear-gradient(150deg, #3A2C35, ${DECK.night})`,
    boxShadow: "inset 0 0 0 1px rgba(242, 238, 248, 0.1), inset 0 -1cqw 2cqw rgba(0, 0, 0, 0.35)",
  }),
});

// Rubber mat inside a strobe-dotted metal rim.
const platterSx: Sx = (theme) => ({
  position: "absolute",
  left: "4cqw",
  top: "5cqw",
  width: "63cqw",
  height: "63cqw",
  borderRadius: "50%",
  background: [
    "radial-gradient(circle, #24212B 0 30%, #1B1822 60%, #24212B 92.5%, transparent 93%)",
    `repeating-conic-gradient(rgba(0, 0, 0, 0.35) 0 1.2deg, ${DECK.metal} 1.2deg 5deg)`,
  ].join(", "),
  boxShadow: "0 0.8cqw 2.4cqw rgba(0, 0, 0, 0.35)",
  ...theme.applyStyles("dark", {
    background: [
      "radial-gradient(circle, #121017 0 30%, #0C0A10 60%, #121017 92.5%, transparent 93%)",
      `repeating-conic-gradient(rgba(0, 0, 0, 0.5) 0 1.2deg, ${DECK.metalDark} 1.2deg 5deg)`,
    ].join(", "),
  }),
});

const spindleSx: Sx = () => ({
  position: "absolute",
  left: "34.3cqw",
  top: "35.3cqw",
  width: "2.4cqw",
  height: "2.4cqw",
  borderRadius: "50%",
  background: `radial-gradient(circle at 35% 35%, ${DECK.cream}, ${DECK.metal} 70%)`,
  boxShadow: "0 0.3cqw 0.6cqw rgba(0, 0, 0, 0.5)",
  zIndex: 1,
});

const armBaseSx: Sx = (theme) => ({
  position: "absolute",
  left: "81cqw",
  top: "6cqw",
  width: "14cqw",
  height: "14cqw",
  borderRadius: "50%",
  background: `radial-gradient(circle at 40% 35%, ${DECK.cream}, ${DECK.metal})`,
  boxShadow: "0 0.6cqw 1.6cqw rgba(0, 0, 0, 0.3)",
  ...theme.applyStyles("dark", {
    background: `radial-gradient(circle at 40% 35%, ${DECK.metalDark}, ${DECK.metalDarker})`,
  }),
});

const PART_COLORS = {
  weight: { light: DECK.metalDark, dark: DECK.metalDark },
  arm: {
    light: `linear-gradient(90deg, ${DECK.metal}, #fff, ${DECK.metal})`,
    dark: `linear-gradient(90deg, ${DECK.metalDark}, ${DECK.metalLight}, ${DECK.metalDark})`,
  },
  head: { light: DECK.metalDarker, dark: DECK.metal },
} as const;

function partSx(
  box: { left: string; top: string; width: string; height: string; radius: string },
  part: keyof typeof PART_COLORS,
): Sx {
  return (theme) => ({
    position: "absolute",
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
    borderRadius: box.radius,
    background: PART_COLORS[part].light,
    ...theme.applyStyles("dark", { background: PART_COLORS[part].dark }),
  });
}

const badgeSx: Sx = (theme) => ({
  position: "absolute",
  right: "4cqw",
  bottom: "3.5cqw",
  display: "flex",
  alignItems: "center",
  gap: "1.4cqw",
  fontSize: "2.8cqw",
  fontWeight: 600,
  letterSpacing: "0.1em",
  color: DECK.metalDark,
  ...theme.applyStyles("dark", { color: DECK.metal }),
});

const LED_COLORS: Partial<Record<PlayerStatus, string>> = {
  playing: colors.green,
  paused: colors.amber,
  connecting: colors.orange,
};

function ledSx(status: PlayerStatus): Sx {
  const color = LED_COLORS[status];
  return () => ({
    width: "1.8cqw",
    height: "1.8cqw",
    borderRadius: "50%",
    background: color ?? DECK.metalDark,
    boxShadow: color ? `0 0 1.4cqw ${color}` : "none",
    transition: "background 300ms, box-shadow 300ms",
  });
}
