import { useSelector } from "react-redux";

import { Box, Paper, Typography } from "@mui/material";

import KeyChip from "Features/annotations/components/KeyChip";
import { AXIS_COLORS } from "Features/threedEditor/constants/axesDisplay";

// Drawing-helper card of the arrow-key axis lock in the 3D editor
// (useDrawingPointerHandlers.onAxisLockKey): one row with the three arrows
// and the user axis each one locks — ↑ the axis most vertical on screen,
// → the most horizontal, ↓ the third (drawingMode.arrowAxes, which follows
// the camera) — the locked axis filled in its colour; then ←, which
// releases the lock, on the same row. The letters take the gizmo colours (AXIS_COLORS).
// `lockSelector` reads the lock of another tool sharing the arrows (3D
// « Déplacer »: moveAnnotationMode.axisLock); default = the drawing lock.

const selectDrawingAxisLock = (s) => s.threedEditor.drawingMode.axisLock;

const ARROWS = [
  { dir: "up", glyph: "↑" },
  { dir: "right", glyph: "→" },
  { dir: "down", glyph: "↓" },
];

export default function SectionThreedAxisLockHelper({
  lockSelector = selectDrawingAxisLock,
}) {
  // strings

  const titleS = "Verrou d'axe";
  const releaseS = "Annuler";

  // data

  const axisLock = useSelector(lockSelector);
  const arrowAxes = useSelector((s) => s.threedEditor.drawingMode.arrowAxes);

  // render

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1,
        borderRadius: 1,
        bgcolor: "background.paper",
        display: "flex",
        alignItems: "center",
        gap: 1,
      }}
    >
      <Typography variant="body2" sx={{ flex: 1, whiteSpace: "nowrap" }}>
        {titleS}
      </Typography>
      {ARROWS.map(({ dir, glyph }) => {
        const axis = arrowAxes?.[dir];
        const color = AXIS_COLORS[axis];
        const locked = Boolean(axis) && axisLock === axis;
        return (
          <Box
            key={dir}
            sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
          >
            <KeyChip filled={locked} color={color}>
              {glyph}
            </KeyChip>
            <Typography
              variant="caption"
              sx={{ color, fontWeight: 700, minWidth: "1ch" }}
            >
              {axis ?? ""}
            </Typography>
          </Box>
        );
      })}
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, ml: 0.5 }}>
        <Typography
          variant="body2"
          sx={{
            fontSize: "0.8rem",
            color: axisLock ? "text.primary" : "text.disabled",
          }}
        >
          {releaseS}
        </Typography>
        <KeyChip disabled={!axisLock}>←</KeyChip>
      </Box>
    </Paper>
  );
}
