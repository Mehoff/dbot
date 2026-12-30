"use client";

import { useSyncExternalStore } from "react";
import { GARLAND_MODES, type GarlandMode, isHolidaySeason, nextGarlandMode } from "./season";

const DECOR_KEY = "hovorylka-holiday-decor";
const GARLAND_KEY = "hovorylka-garland";

// localStorage only tells other tabs about a change, so this tab's components are told here.
const listeners = new Set<() => void>();
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
function store(key: string, value: string): void {
  localStorage.setItem(key, value);
  for (const listener of listeners) listener();
}

/**
 * The holiday decorations, remembered per browser. The server always renders without them: only the
 * browser knows the visitor's date and choice.
 */
export function useHoliday() {
  const inSeason = useSyncExternalStore(
    subscribe,
    () => isHolidaySeason(new Date()),
    () => false,
  );
  const decor = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(DECOR_KEY),
    () => null,
  );
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(GARLAND_KEY),
    () => null,
  );
  const garland: GarlandMode = GARLAND_MODES.find((mode) => mode === stored) ?? "twinkle";
  const on = inSeason && decor !== "off";
  return {
    inSeason,
    on,
    garland,
    toggle: () => store(DECOR_KEY, on ? "off" : "on"),
    switchGarland: () => store(GARLAND_KEY, nextGarlandMode(garland)),
  };
}
