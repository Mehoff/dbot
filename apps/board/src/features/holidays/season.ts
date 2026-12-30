/** 1 December to 14 January (Old New Year), in the visitor's own time zone. */
export function isHolidaySeason(date: Date): boolean {
  const month = date.getMonth();
  return month === 11 || (month === 0 && date.getDate() <= 14);
}

export const GARLAND_MODES = ["steady", "twinkle", "wave", "off"] as const;
export type GarlandMode = (typeof GARLAND_MODES)[number];

/** What a click on the garland switches to. */
export function nextGarlandMode(mode: GarlandMode): GarlandMode {
  const index = GARLAND_MODES.indexOf(mode);
  return GARLAND_MODES[(index + 1) % GARLAND_MODES.length] ?? "steady";
}
