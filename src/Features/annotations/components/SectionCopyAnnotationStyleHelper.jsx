import { Box } from "@mui/material";

import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";

const SHORTCUTS = [{ key: "Esc", label: "Quitter" }];

// Body of the drawing helper while the « Copier le style » brush of
// ToolbarEditAnnotation is armed (mapEditor.enabledDrawingMode ===
// COPY_ANNOTATION_STYLE). Rendered by SectionDrawingHelperContent (2D docked /
// floating helper, 3D panel). The mode stays armed after each click.
export default function SectionCopyAnnotationStyleHelper() {
  // strings

  const hintS = "Cliquez sur une annotation pour appliquer le style copié";

  // render

  return (
    <Box sx={{ p: 1, display: "flex", flexDirection: "column", gap: 1 }}>
      <Box
        sx={{
          px: 1.5,
          py: 1.5,
          borderRadius: 1,
          bgcolor: "primary.main",
          color: "primary.contrastText",
          fontSize: "0.875rem",
          fontWeight: 600,
          textAlign: "center",
        }}
      >
        {hintS}
      </Box>

      <SectionShortcutHelpers shortcuts={SHORTCUTS} />
    </Box>
  );
}
