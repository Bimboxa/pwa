import { useSyncExternalStore } from "react";

import { Box, Paper, Typography } from "@mui/material";

import SectionTransformToolHelper from "Features/annotationTransform/components/SectionTransformToolHelper";
import ToggleEdgeScope from "Features/meshPaint/components/ToggleEdgeScope";

import {
  OFFSET_STAGES,
  getOffsetSession,
  patchOffsetSession,
  subscribeOffsetSession,
} from "../services/offsetSessionStore";
import { sanitizeOffsetBuffer } from "../utils/offsetBuffer";

const SHORTCUTS = [
  { key: "Clic", label: "Choisir la ligne / Valider" },
  { key: "0-9", label: "Saisir la distance" },
  { key: "Entrée", label: "Valider" },
  { key: "Esc", label: "Étape précédente / Quitter" },
];

// ---------------------------------------------------------------------------
// SectionOffsetHelper — drawing-helper body of the « Offset » command (2D
// and 3D editors, see Features/offset): the step to do, the edge scope
// (segment / continuous edges / every edge of the annotation), the typed
// distance and the shortcuts. Keys and clicks are handled by OffsetLayer2d /
// OffsetOverlayThreed; the preview follows every change.
// ---------------------------------------------------------------------------

export default function SectionOffsetHelper() {
  // strings

  const pickHintS = "Cliquez une ligne ou une arête à décaler";
  const distanceHintS =
    "Déplacez la souris ou saisissez une distance, puis cliquez pour valider";
  const scopeS = "Lignes décalées";
  const distanceS = "Distance";

  // data

  const { stage, buffer } = useSyncExternalStore(
    subscribeOffsetSession,
    getOffsetSession
  );
  const isDistanceStage = stage === OFFSET_STAGES.DISTANCE;

  // handlers

  function handleChangeText(text) {
    patchOffsetSession({
      buffer: sanitizeOffsetBuffer(text),
      isBufferKept: false,
    });
  }

  function handleClear() {
    patchOffsetSession({ buffer: "", isBufferKept: false });
  }

  // render

  return (
    <SectionTransformToolHelper
      hint={isDistanceStage ? distanceHintS : pickHintS}
      field={
        isDistanceStage
          ? {
              label: distanceS,
              unit: "m",
              value: buffer,
              onChangeText: handleChangeText,
              onClear: buffer ? handleClear : undefined,
            }
          : null
      }
      shortcuts={SHORTCUTS}
    >
      <Paper
        variant="outlined"
        sx={{
          px: 1,
          py: 0.75,
          borderRadius: 1,
          bgcolor: "background.paper",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography variant="caption" color="text.secondary">
            {scopeS}
          </Typography>
          <ToggleEdgeScope />
        </Box>
      </Paper>
    </SectionTransformToolHelper>
  );
}
