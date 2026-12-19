import { Box, Paper } from "@mui/material";

import ButtonToggleThreedViewer from "Features/viewers/components/ButtonToggleThreedViewer";

import ButtonCenterBaseMap from "./ButtonCenterBaseMap";

// Phone layout: the base map selector lives in the top bar (TopBarMobile).
// Only the 2D / 3D toggle and the "recenter" button float over the editor.
export default function UILayerMobile({ onResetCamera }) {
  // render

  return (
    <Box
      data-capture-hide
      sx={{
        position: "absolute",
        right: 8,
        top: 8,
        zIndex: 1,
        display: "flex",
        alignItems: "center",
        gap: 1,
      }}
    >
      <ButtonToggleThreedViewer />
      {onResetCamera && (
        <Paper elevation={2} sx={{ borderRadius: 99, display: "flex" }}>
          <ButtonCenterBaseMap onResetCamera={onResetCamera} />
        </Paper>
      )}
    </Box>
  );
}
