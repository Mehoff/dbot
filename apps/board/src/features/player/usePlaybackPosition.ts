"use client";

import type { PlayerSnapshot } from "@hovorylka/shared";
import { useEffect, useState } from "react";
import { positionAt } from "./playerState";

const TICK_MS = 250;

/** Live position in ms (ticks every 250ms while playing; frozen otherwise). */
export function usePlaybackPosition(
  snapshot: PlayerSnapshot | null,
  clockOffsetMs: number,
): number {
  const [position, setPosition] = useState(() =>
    snapshot ? positionAt(snapshot, Date.now() + clockOffsetMs) : 0,
  );
  useEffect(() => {
    const compute = () => (snapshot ? positionAt(snapshot, Date.now() + clockOffsetMs) : 0);
    setPosition(compute());
    if (snapshot?.status !== "playing") return;
    const timer = setInterval(() => setPosition(compute()), TICK_MS);
    return () => clearInterval(timer);
  }, [snapshot, clockOffsetMs]);
  return position;
}
