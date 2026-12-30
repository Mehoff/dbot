"use client";

import AcUnitIcon from "@mui/icons-material/AcUnit";
import { IconButton, Tooltip } from "@mui/material";
import { useHoliday } from "./useHoliday";

/** Snow and lights on/off. Only there during the season. */
export function HolidayToggle() {
  const { inSeason, on, toggle } = useHoliday();
  if (!inSeason) return null;
  return (
    <Tooltip title={on ? "Hide the holiday decorations" : "Show the holiday decorations"}>
      <IconButton
        onClick={toggle}
        aria-label="Holiday decorations"
        aria-pressed={on}
        color={on ? "primary" : "default"}
      >
        <AcUnitIcon />
      </IconButton>
    </Tooltip>
  );
}
