import { Box, Paper } from "@mui/material";

import ButtonToggleThreedViewer from "Features/viewers/components/ButtonToggleThreedViewer";

import ButtonCenterBaseMap from "./ButtonCenterBaseMap";

// Phone layout: the base map selector lives in the top bar (TopBarMobile).
// Only the 2D / 3D toggle (dense, top centre) and the "recenter" button (top
// right) float over the editor.
export default function UILayerMobile({ onResetCamera }) {
  // render

  return (
    <>
      <Box
        data-capture-hide
        sx={{
          position: "absolute",
          top: 8,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 1,
        }}
      >
        <ButtonToggleThreedViewer dense />
      </Box>
      {onResetCamera && (
        <Box
          data-capture-hide
          sx={{ position: "absolute", right: 8, top: 8, zIndex: 1 }}
        >
          <Paper elevation={2} sx={{ borderRadius: 99, display: "flex" }}>
            <ButtonCenterBaseMap onResetCamera={onResetCamera} />
          </Paper>
        </Box>
      )}
    </>
  );
}
