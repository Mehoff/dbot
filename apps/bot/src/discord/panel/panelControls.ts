import { LOOP_MODES, type LoopMode, MAX_VOLUME } from "@hovorylka/shared";

/** The panel's 🔁 button: off → track → queue → off. */
export function nextLoopMode(mode: LoopMode): LoopMode {
  return LOOP_MODES[(LOOP_MODES.indexOf(mode) + 1) % LOOP_MODES.length] ?? "off";
}

/** The panel's volume buttons: `step` from the button's arg ("+10"/"-10"), clamped to 0..MAX_VOLUME. */
export function stepVolume(volume: number, step: number): number {
  return Math.min(MAX_VOLUME, Math.max(0, volume + step));
}
