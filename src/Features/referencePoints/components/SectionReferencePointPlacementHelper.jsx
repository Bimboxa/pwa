import { useSelector } from "react-redux";

import { Box, Paper, Typography } from "@mui/material";

import ConstraintShortcutRow from "Features/mapEditor/components/ConstraintShortcutRow";
import ConstraintValueChip from "Features/mapEditor/components/ConstraintValueChip";
import SectionShortcutHelpers from "Features/annotations/components/SectionShortcutHelpers";

import { AXIS_COLORS } from "Features/threedEditor/constants/axesDisplay";

import { USER_AXES } from "../utils/referencePointUserCoords";

const SHORTCUTS = [
  { key: "Clic", label: "Poser le point de repère" },
  { key: "Esc", label: "Effacer la saisie / Quitter" },
];

// Drawing-helper body of « Ajouter un point de repère » armed in the 3D
// editor (SectionDrawingHelperContent): the hint, the « Coordonnées » card —
// one row per user coordinate X / Y / Z, in the colour of its axis, with the
// typed value (locked) or nothing yet — and the keys. Same pattern as the
// rectangle sides (SectionRectangleDimsConstraint): nothing is typed here,
// the rows mirror the keyboard buffers fed by
// ReferencePointPlacementOverlayThreed.
export default function SectionReferencePointPlacementHelper() {
  // strings

  const hintS =
    "Cliquez pour poser un point de repère (sommet, arête, face, fond de plan, grille)";
  const titleS = "Coordonnées";
  const targetS = "Cibler une coordonnée";
  const signS = "Signe";
  const eraseS = "Effacer";
  const validateS = "Valider";
  const unitS = "m";

  // data

  const buffers = useSelector(
    (s) => s.threedEditor.referencePointPlacementMode.coordBuffers
  );
  const currentAxis = useSelector(
    (s) => s.threedEditor.referencePointPlacementMode.currentAxis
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
        {hintS}
      </Box>
      <Paper
        variant="outlined"
        sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
      >
        <Typography
          variant="caption"
          sx={{
            display: "block",
            mb: 0.75,
            fontWeight: 700,
            fontSize: "0.7rem",
            textTransform: "uppercase",
            color: "text.secondary",
            letterSpacing: 0.5,
          }}
        >
          {titleS}
        </Typography>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
          {USER_AXES.map((axis) => {
            const letter = axis.toUpperCase();
            const buffer = buffers?.[axis] ?? "";
            return (
              <ConstraintValueChip
                key={axis}
                label={letter}
                labelColor={AXIS_COLORS[letter]}
                value={buffer.length > 0 ? buffer : "—"}
                unit={unitS}
                locked={buffer.length > 0}
                isActive={currentAxis === axis}
              />
            );
          })}
          <ConstraintShortcutRow label={targetS} keys={["X", "Y", "Z"]} />
          <ConstraintShortcutRow label={signS} keys={["-"]} />
          <ConstraintShortcutRow label={eraseS} keys={["⌫"]} />
          <ConstraintShortcutRow label={validateS} keys={["↵"]} />
        </Box>
      </Paper>
      <SectionShortcutHelpers shortcuts={SHORTCUTS} />
    </Box>
  );
}
