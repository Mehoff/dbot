import { createTheme } from "@mui/material/styles";

/** The deck's materials and the snow are drawn with these; everything else goes through the palette. */
export const colors = {
  amber: "#FFB454",
  green: "#5FD38D",
  orange: "#FF8A5B",
  snow: "#F3F7FF",
} as const;

/** Headings and the logo. Unbounded has Cyrillic, so Ukrainian server names keep the font. */
export const displayFont = "var(--font-unbounded), var(--font-inter), system-ui, sans-serif";

/** "Warm vinyl", light + dark via CSS variables: `InitColorSchemeScript` picks the scheme before paint (no flash). */
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    dark: {
      palette: {
        primary: { main: colors.amber, contrastText: "#1E1408" },
        secondary: { main: "#B79CFF" },
        error: { main: "#FF7070" },
        warning: { main: colors.orange },
        info: { main: "#B79CFF" },
        success: { main: colors.green },
        background: { default: "#14121B", paper: "#1E1B28" },
        text: { primary: "#F2EEF8", secondary: "#AAA3BA", disabled: "#6F6880" },
        // MUI's default is pure white, which made every icon louder than the text next to it.
        action: { active: "#AAA3BA" },
        divider: "rgba(242, 238, 248, 0.1)",
      },
    },
    light: {
      palette: {
        primary: { main: "#9A5B00", contrastText: "#FFFFFF" },
        secondary: { main: "#6941C6" },
        error: { main: "#C4302B" },
        warning: { main: "#B54708" },
        info: { main: "#6941C6" },
        success: { main: "#1F7A4A" },
        background: { default: "#F4F3F7", paper: "#FFFFFF" },
        text: { primary: "#1E1B28", secondary: "#5E586E", disabled: "#9A94A8" },
        action: { active: "#5E586E" },
        divider: "rgba(30, 27, 40, 0.12)",
      },
    },
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: "var(--font-inter), system-ui, sans-serif",
    h3: { fontFamily: displayFont, fontWeight: 700 },
    h5: { fontFamily: displayFont, fontWeight: 600, fontSize: "1.35rem" },
    h6: { fontWeight: 700 },
    subtitle1: { fontWeight: 600 },
    button: { textTransform: "none", fontWeight: 600 },
    // Times and counters shouldn't jitter as they tick.
    body2: { fontVariantNumeric: "tabular-nums" },
    caption: { fontVariantNumeric: "tabular-nums" },
  },
  components: {
    // MUI's dark paper gets a white elevation overlay that washes out the paper color.
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
    MuiAppBar: {
      styleOverrides: {
        colorDefault: ({ theme }) => ({
          backgroundColor: (theme.vars ?? theme).palette.background.paper,
        }),
      },
    },
    MuiAvatar: {
      styleOverrides: {
        colorDefault: ({ theme }) => ({
          backgroundColor: (theme.vars ?? theme).palette.action.selected,
          color: (theme.vars ?? theme).palette.text.secondary,
        }),
      },
    },
  },
});
