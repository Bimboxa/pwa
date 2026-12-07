import { Box } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";

import commentsDarkTheme from "Features/comments/commentsDarkTheme";

// Body of a plugin object's tab in the annotation properties panel, in the
// app's dark look (same scoped theme as the other dark surfaces): what the
// plugin defines reads apart from Krto's own "Annotation" properties.
// Fills the tab; its sections are CardPluginObjectSection.
export default function BoxPluginObjectProperties({ children }) {
  return (
    <ThemeProvider theme={commentsDarkTheme}>
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 1,
          display: "flex",
          flexDirection: "column",
          gap: 1,
          p: 1,
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        {children}
      </Box>
    </ThemeProvider>
  );
}

// One section of the tab (fields, local frame...).
export function CardPluginObjectSection({ children }) {
  return (
    <Box
      sx={{
        p: 1.5,
        borderRadius: 1.5,
        bgcolor: "panel.sectionBg",
        border: (theme) => `1px solid ${theme.palette.divider}`,
      }}
    >
      {children}
    </Box>
  );
}
