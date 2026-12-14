import { useSelector } from "react-redux";

import { Box } from "@mui/material";

import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";

const ORIGIN_SHORTCUTS = [
  { key: "Clic", label: "Poser l'origine du repère" },
  { key: "Esc", label: "Quitter" },
];

const DIRECTION_SHORTCUTS = [
  { key: "Clic", label: "Fixer la direction de l'axe X" },
  { key: "Esc", label: "Reprendre l'origine" },
];

// Drawing-helper body of « Déplacer le repère local » of a block, armed in
// the 3D editor (SectionDrawingHelperContent): the hint of the current step
// of the 2-click frame placement tool (Features/threedAxesPlacement) — the
// origin, then the direction of the X axis — and the keys.
export default function SectionBlockLocalFramePlacementHelper() {
  // strings

  const originHintS =
    "1/2 — Cliquez l'origine du repère local (sommet, arête, fond de plan ou point libre)";
  const directionHintS = "2/2 — Cliquez un point dans la direction de l'axe X";

  // data

  const originSet = useSelector(
    (s) => s.threedEditor.axesPlacementMode.originSet
  );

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
        {originSet ? directionHintS : originHintS}
      </Box>
      <SectionShortcutHelpers
        shortcuts={originSet ? DIRECTION_SHORTCUTS : ORIGIN_SHORTCUTS}
      />
    </Box>
  );
}
