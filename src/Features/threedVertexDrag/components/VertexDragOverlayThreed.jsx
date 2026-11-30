import { useSyncExternalStore } from "react";

import { Box, Typography } from "@mui/material";

import {
  getVertexDragOverlay,
  subscribeVertexDragOverlay,
} from "../services/vertexDragGestureStore";

// DOM overlay of the 3D vertex height drag: a chip following the cursor with
// the live height delta. Driven imperatively by
// useVertexDragPointerHandlers; pointer-transparent.
export default function VertexDragOverlayThreed() {
  // data

  const overlay = useSyncExternalStore(
    subscribeVertexDragOverlay,
    getVertexDragOverlay
  );

  // render

  if (!overlay) return null;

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
      <Box
        sx={{
          position: "absolute",
          left: overlay.x,
          top: overlay.y,
          transform: "translate(14px, 14px)",
          bgcolor: "background.paper",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1,
          px: 0.75,
          py: 0.25,
          boxShadow: 1,
        }}
      >
        <Typography variant="caption" sx={{ fontWeight: "bold" }}>
          {overlay.label}
        </Typography>
      </Box>
    </Box>
  );
}
