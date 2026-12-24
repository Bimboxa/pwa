import { Box } from "@mui/material";

import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";

const SHORTCUTS = [
  { key: "Maj", label: "Placer sans alignement" },
  { key: "Esc", label: "Annuler / quitter" },
];

// Body of the drawing helper while « Ajouter un item » is armed from the
// commands toolbar (mapEditor.enabledDrawingMode === NOMENCLATURE_ITEM): the
// two clicks. Rendered by SectionDrawingHelperContent.
export default function SectionNomenclatureItemHelper() {
  // strings

  const steps = [
    "1. Cliquez sur la surface ou la ligne à repérer",
    "2. Cliquez pour placer la pastille",
  ];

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
          display: "flex",
          flexDirection: "column",
          gap: 0.5,
        }}
      >
        {steps.map((step) => (
          <Box key={step}>{step}</Box>
        ))}
      </Box>
      <SectionShortcutHelpers shortcuts={SHORTCUTS} />
    </Box>
  );
}
