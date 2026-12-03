import { useSyncExternalStore } from "react";

import { Box } from "@mui/material";

import { MESH3D_PART_HOVER_COLOR } from "Features/annotationMesh3d/constants/mesh3dPartColors";
import {
  getSurfaceLayoutOverlayState,
  subscribeSurfaceLayoutOverlay,
} from "Features/surfaceLayout/js/surfaceLayoutOverlayStore";

const TONE_COLOR = {
  OK: "text.primary",
  WARNING: "warning.dark",
  REFUSED: "error.main",
};

// DOM overlay of « Calepinage surface »: the anchor corner (a ring, filled
// when it is snapped) and a cursor helper with what a click creates — the
// number of plates, the cut ones, the stretch or the overlap — or why the
// surface cannot be covered. Driven imperatively by
// useSurfaceLayoutPointerHandlers; pointer-transparent.
export default function SurfaceLayoutOverlayThreed() {
  // data

  const { cursor, anchor } = useSyncExternalStore(
    subscribeSurfaceLayoutOverlay,
    getSurfaceLayoutOverlayState
  );

  // render

  if (!cursor?.label && !anchor) return null;

  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "hidden",
        zIndex: 2,
      }}
    >
      {anchor && (
        <Box
          sx={{
            position: "absolute",
            left: anchor.x,
            top: anchor.y,
            width: 12,
            height: 12,
            transform: "translate(-50%, -50%)",
            borderRadius: "50%",
            border: "2px solid",
            borderColor: MESH3D_PART_HOVER_COLOR,
            bgcolor: anchor.snapped ? MESH3D_PART_HOVER_COLOR : "transparent",
            boxShadow: "0 0 0 1px rgba(0, 0, 0, 0.6)",
          }}
        />
      )}
      {cursor?.label && (
        <Box
          sx={{
            position: "absolute",
            left: cursor.x,
            top: cursor.y,
            transform: "translate(14px, 14px)",
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: cursor.tone === "REFUSED" ? "error.light" : "divider",
            borderRadius: 1,
            px: 0.75,
            py: 0.25,
            fontSize: 12,
            whiteSpace: "nowrap",
            boxShadow: 1,
            color: TONE_COLOR[cursor.tone] ?? "text.primary",
          }}
        >
          <Box>{cursor.label}</Box>
          {cursor.detail && (
            <Box sx={{ color: "text.secondary" }}>{cursor.detail}</Box>
          )}
        </Box>
      )}
    </Box>
  );
}
