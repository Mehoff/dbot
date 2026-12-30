"use client";

import type { PlayerStatus, QueueItemDto } from "@hovorylka/shared";
import { Box } from "@mui/material";
import { keyframes, type SxProps, type Theme } from "@mui/material/styles";
import { useState } from "react";
import { colors } from "../../theme/theme";
import { useHoliday } from "../holidays/useHoliday";
import { artworkZoom } from "./artworkZoom";
import { type Disc, initialDiscs, settleDisc, swapDiscs, tonearmAngle } from "./discSwap";

/** The deck's materials: a walnut frame around a dark or cream top plate, metal and vinyl. */
const DECK = {
  cream: "#FBF7F0",
  metalLight: "#F1EEF5",
  metal: "#A49DB0",
  metalDark: "#6F6880",
  metalDarker: "#3A3547",
  vinyl: "#131217",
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
 * The record deck: a black record with the current song's cover as its label, which spins while it
 * plays. A song change takes the old record off to the left and puts the next one on (if the queue has one).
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
        <Box sx={armRestSx} />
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
  /** A peppermint ring around the cover. */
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
      {/* The grooves and the light on them look the same at any angle, so only the label turns. */}
      <Box sx={vinylSx} />
      <Box sx={labelEdgeSx(festive)} />
      <Box
        sx={{
          position: "absolute",
          inset: "20.5%",
          borderRadius: "50%",
          overflow: "hidden",
          background: `conic-gradient(${colors.orange} 0 25%, ${colors.amber} 25%)`,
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
      </Box>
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

/** An S-shaped arm. Pivots at the top right; `angle` is clockwise from straight down (see `tonearmAngle`). */
function Tonearm({ angle }: { angle: number }) {
  return (
    <>
      <Box sx={armBaseSx} />
      {/* 1 unit = 1cqw, with the pivot at 0,0 and the stylus at 0,53. */}
      <Box
        component="svg"
        viewBox="-10 -12 20 68"
        aria-hidden
        sx={{
          position: "absolute",
          left: "78cqw",
          top: "1cqw",
          width: "20cqw",
          height: "68cqw",
          overflow: "visible",
          transform: `rotate(${angle}deg)`,
          transformOrigin: "10cqw 12cqw",
          transition: "transform 900ms cubic-bezier(0.4, 0, 0.2, 1)",
          zIndex: 2,
        }}
      >
        <defs>
          <linearGradient id="deck-metal" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={DECK.metalDark} />
            <stop offset="0.4" stopColor={DECK.metalLight} />
            <stop offset="1" stopColor={DECK.metalDark} />
          </linearGradient>
        </defs>
        {/* The shadow is a copy of the arm: a filter would be redone on every turn of the record. */}
        <path
          d={ARM_PATH}
          transform="translate(1.1 1)"
          fill="none"
          stroke="rgba(0, 0, 0, 0.3)"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path d={ARM_PATH} fill="none" stroke={DECK.metalDark} strokeWidth="1.5" />
        <path d={ARM_PATH} fill="none" stroke={DECK.metal} strokeWidth="1.1" />
        <path d={ARM_PATH} fill="none" stroke={DECK.metalLight} strokeWidth="0.4" />
        {/* Counterweight, with its dial ring. */}
        <rect x="-2.5" y="-10.5" width="5" height="5.6" rx="0.7" fill="url(#deck-metal)" />
        <rect x="-2.5" y="-6.3" width="5" height="0.7" fill={DECK.metalDarker} />
        {/* Headshell with its finger lift, and the cartridge under it. */}
        <g transform="translate(1.7 45) rotate(12)">
          <path
            d="M1.4 3 q2.4 0.2 2.8 2"
            fill="none"
            stroke={DECK.metalLight}
            strokeWidth="0.5"
            strokeLinecap="round"
          />
          <path d="M-0.9 0 H0.9 L1.7 2 V7.2 H-1.7 V2 Z" fill={DECK.metalDarker} />
          <path d="M-0.9 0 H0.9 L1.7 2 H-1.7 Z" fill={DECK.metal} />
          <rect x="-1.2" y="5.6" width="2.4" height="2.4" rx="0.3" fill={colors.orange} />
        </g>
        {/* Bearing. */}
        <circle r="3" fill={DECK.metalDarker} />
        <circle r="2.3" fill="url(#deck-metal)" />
        <circle r="0.7" fill={DECK.metalDarker} />
      </Box>
    </>
  );
}

const ARM_PATH = "M0 -8 V14 C0 25 3.4 27 3.4 36 C3.4 41 2.4 42.5 1.6 45.5";

// Fine, uneven grain, darker toward the bottom edge.
const plinthSx: Sx = (theme) => ({
  position: "relative",
  height: "75cqw",
  overflow: "hidden",
  borderRadius: "3cqw",
  background: [
    "repeating-linear-gradient(91deg, transparent 0 1.1cqw, rgba(60, 25, 5, 0.12) 1.3cqw 1.5cqw, transparent 1.9cqw 2.6cqw)",
    "linear-gradient(170deg, #C08A5A, #96623A)",
  ].join(", "),
  boxShadow: "0 1cqw 3cqw rgba(58, 53, 71, 0.25)",
  // The top plate, set into the frame.
  "&::before": {
    content: '""',
    position: "absolute",
    inset: "1.6cqw",
    borderRadius: "1.8cqw",
    background: `linear-gradient(150deg, ${DECK.cream}, #E4DDD2)`,
    boxShadow: "0 0 0 0.25cqw rgba(0, 0, 0, 0.25), inset 0 0.2cqw 0 rgba(255, 255, 255, 0.6)",
  },
  ...theme.applyStyles("dark", {
    background: [
      "repeating-linear-gradient(91deg, transparent 0 1.1cqw, rgba(0, 0, 0, 0.22) 1.3cqw 1.5cqw, transparent 1.9cqw 2.6cqw)",
      "linear-gradient(170deg, #7A4B2E, #4A2B1B)",
    ].join(", "),
    boxShadow: "0 1cqw 3cqw rgba(0, 0, 0, 0.4)",
    "&::before": {
      background: "linear-gradient(150deg, #37323F, #1D1A24)",
      boxShadow: "0 0 0 0.25cqw rgba(0, 0, 0, 0.5), inset 0 0.2cqw 0 rgba(255, 255, 255, 0.08)",
    },
  }),
});

// A metal rim with strobe dots, lit from the top left, and a rubber mat inside it.
const platterSx: Sx = {
  position: "absolute",
  left: "4cqw",
  top: "5cqw",
  width: "63cqw",
  height: "63cqw",
  borderRadius: "50%",
  background: [
    "repeating-radial-gradient(circle closest-side, transparent 0 7%, rgba(255, 255, 255, 0.05) 7.5% 8.5%, transparent 9% 10%)",
    "radial-gradient(circle closest-side, #1B1822 0, #121017 95%, transparent 95.5%)",
    "repeating-conic-gradient(rgba(0, 0, 0, 0.45) 0 1deg, transparent 1deg 3deg)",
    `conic-gradient(from -45deg, ${DECK.metalLight}, ${DECK.metalDark} 25%, ${DECK.metal} 50%, ${DECK.metalDark} 75%, ${DECK.metalLight})`,
  ].join(", "),
  boxShadow: "0 1cqw 2.6cqw rgba(0, 0, 0, 0.45), 0 0 0 0.3cqw rgba(0, 0, 0, 0.3)",
};

// Top to bottom: reflected light, the gaps between songs, the grooves.
const vinylSx: Sx = {
  position: "absolute",
  inset: 0,
  borderRadius: "50%",
  background: [
    "conic-gradient(from 20deg, transparent 0 6%, rgba(255, 255, 255, 0.24) 12%, transparent 19% 50%, rgba(255, 255, 255, 0.2) 62%, transparent 70%)",
    "radial-gradient(circle closest-side, transparent 72.5%, rgba(0, 0, 0, 0.6) 73% 74%, transparent 74.5% 85%, rgba(0, 0, 0, 0.6) 85.5% 86.5%, transparent 87% 97%, rgba(255, 255, 255, 0.14) 98.5%, transparent 100%)",
    "repeating-radial-gradient(circle, transparent 0 0.4cqw, rgba(255, 255, 255, 0.07) 0.4cqw 0.55cqw)",
  ].join(", "),
  backgroundColor: DECK.vinyl,
};

function labelEdgeSx(festive: boolean): Sx {
  return {
    position: "absolute",
    inset: festive ? "18.5%" : "19.8%",
    borderRadius: "50%",
    background: festive
      ? "repeating-conic-gradient(#D5303E 0 10deg, #FFF6EE 10deg 20deg)"
      : DECK.metalDarker,
    boxShadow: "0 0 0 0.4cqw rgba(0, 0, 0, 0.6)",
  };
}

const spindleSx: Sx = {
  position: "absolute",
  left: "34.4cqw",
  top: "35.4cqw",
  width: "2.2cqw",
  height: "2.2cqw",
  borderRadius: "50%",
  background: `radial-gradient(circle at 35% 35%, ${DECK.cream}, ${DECK.metal} 70%)`,
  boxShadow: "0 0 0 0.5cqw rgba(0, 0, 0, 0.35), 0 0.4cqw 0.8cqw rgba(0, 0, 0, 0.5)",
  zIndex: 1,
};

const armBaseSx: Sx = {
  position: "absolute",
  left: "80.5cqw",
  top: "5.5cqw",
  width: "15cqw",
  height: "15cqw",
  borderRadius: "50%",
  background: [
    `radial-gradient(circle closest-side, ${DECK.metalDarker} 0 72%, transparent 74%)`,
    `conic-gradient(from -45deg, ${DECK.metalLight}, ${DECK.metalDark} 25%, ${DECK.metal} 50%, ${DECK.metalDark} 75%, ${DECK.metalLight})`,
  ].join(", "),
  boxShadow: "0 0.6cqw 1.6cqw rgba(0, 0, 0, 0.35)",
};

// The clip the arm lies in at `ARM_REST_DEG`.
const armRestSx: Sx = {
  position: "absolute",
  left: "82.9cqw",
  top: "31cqw",
  width: "5.4cqw",
  height: "2.2cqw",
  borderRadius: "0.7cqw",
  transform: "rotate(6deg)",
  background: `linear-gradient(${DECK.metalDark}, ${DECK.metalDarker})`,
  boxShadow: "0 0.4cqw 0.8cqw rgba(0, 0, 0, 0.4)",
};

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
