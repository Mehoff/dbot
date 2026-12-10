import { createTheme } from "@mui/material/styles";

/** Ethan Schoonover's Solarized: base tones for surfaces and text, accents for intent colors. */
export const solarized = {
  base03: "#002b36",
  base02: "#073642",
  base01: "#586e75",
  base00: "#657b83",
  base0: "#839496",
  base1: "#93a1a1",
  base2: "#eee8d5",
  base3: "#fdf6e3",
  yellow: "#b58900",
  orange: "#cb4b16",
  red: "#dc322f",
  magenta: "#d33682",
  violet: "#6c71c4",
  blue: "#268bd2",
  cyan: "#2aa198",
  green: "#859900",
} as const;

const accents = {
  primary: { main: solarized.blue },
  secondary: { main: solarized.cyan },
  error: { main: solarized.red },
  warning: { main: solarized.yellow },
  info: { main: solarized.violet },
  success: { main: solarized.green },
};

/** Light + dark via CSS variables: `InitColorSchemeScript` picks the scheme before paint (no flash). */
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    dark: {
      palette: {
        ...accents,
        background: { default: solarized.base03, paper: solarized.base02 },
        text: { primary: solarized.base1, secondary: solarized.base0, disabled: solarized.base01 },
        divider: "rgba(147, 161, 161, 0.16)",
      },
    },
    light: {
      palette: {
        ...accents,
        background: { default: solarized.base3, paper: solarized.base2 },
        text: { primary: solarized.base01, secondary: solarized.base00, disabled: solarized.base1 },
        divider: "rgba(88, 110, 117, 0.18)",
      },
    },
  },
  shape: { borderRadius: 10 },
  typography: { fontFamily: "var(--font-inter), system-ui, sans-serif" },
  components: {
    // MUI's dark paper gets a white elevation overlay that washes out base02.
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
  },
});
