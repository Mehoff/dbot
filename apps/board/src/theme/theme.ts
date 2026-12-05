import { createTheme } from "@mui/material/styles";

/** Light + dark via CSS variables: `InitColorSchemeScript` picks the scheme before paint (no flash). */
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    dark: { palette: { primary: { main: "#5865F2" } } },
    light: { palette: { primary: { main: "#4752C4" } } },
  },
  shape: { borderRadius: 10 },
  typography: { fontFamily: "var(--font-inter), system-ui, sans-serif" },
});
