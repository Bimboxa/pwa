import { Paper } from "@mui/material";

import ButtonCenterBaseMap from "./ButtonCenterBaseMap";

// Phone layout: the base map selector lives in the top bar (TopBarMobile),
// only the "recenter" button floats over the editor.
export default function UILayerMobile({ onResetCamera }) {
  // render

  if (!onResetCamera) return null;

  return (
    <Paper
      elevation={2}
      data-capture-hide
      sx={{
        position: "absolute",
        right: 8,
        top: 8,
        zIndex: 1,
        borderRadius: 99,
        display: "flex",
      }}
    >
      <ButtonCenterBaseMap onResetCamera={onResetCamera} />
    </Paper>
  );
}
