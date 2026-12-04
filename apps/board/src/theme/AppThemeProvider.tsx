"use client";

import { CssBaseline, createTheme, ThemeProvider } from "@mui/material";
import type { ReactNode } from "react";

const theme = createTheme({
  palette: { mode: "dark", primary: { main: "#5865F2" } },
  shape: { borderRadius: 10 },
});

export function AppThemeProvider({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
