import { Button } from "@mui/material";
import VerticalAlignCenter from "@mui/icons-material/VerticalAlignCenter";

import useFitWallsToLevelPlanes from "../hooks/useFitWallsToLevelPlanes";

// « Caler les murs »: fits the visible walls of the base map to its level
// planes — to `planeIds` only when given. `baseMapId`: the base map of those
// planes (the main one by default).
export default function ButtonFitWallsToLevelPlanes({
  planeIds,
  baseMapId,
  label = "Caler les murs",
  variant = "outlined",
  disabled = false,
  fullWidth = false,
}) {
  // data

  const fit = useFitWallsToLevelPlanes(baseMapId);

  // render

  return (
    <Button
      size="small"
      variant={variant}
      disabled={disabled}
      fullWidth={fullWidth}
      startIcon={<VerticalAlignCenter />}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={() => fit(planeIds)}
      sx={{ textTransform: "none" }}
    >
      {label}
    </Button>
  );
}
