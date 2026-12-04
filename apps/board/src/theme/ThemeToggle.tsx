"use client";

import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import { IconButton, Tooltip } from "@mui/material";
import { useColorScheme } from "@mui/material/styles";

/** Light/dark switch, remembered by MUI in localStorage. */
export function ThemeToggle() {
  const { mode, systemMode, setMode } = useColorScheme();
  // Undefined until mounted: render nothing rather than a wrong icon.
  if (!mode) return null;
  const dark = (mode === "system" ? systemMode : mode) === "dark";
  return (
    <Tooltip title={dark ? "Light theme" : "Dark theme"}>
      <IconButton onClick={() => setMode(dark ? "light" : "dark")} aria-label="Toggle theme">
        {dark ? <LightModeIcon /> : <DarkModeIcon />}
      </IconButton>
    </Tooltip>
  );
}
