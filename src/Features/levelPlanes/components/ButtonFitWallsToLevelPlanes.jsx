import { Button } from "@mui/material";
import VerticalAlignCenter from "@mui/icons-material/VerticalAlignCenter";

import useFitWallsToLevelPlanes from "../hooks/useFitWallsToLevelPlanes";

// « Caler les murs »: fits the visible walls of the base map to its level
// planes — to `planeIds` only when given.
export default function ButtonFitWallsToLevelPlanes({
  planeIds,
  label = "Caler les murs",
  variant = "outlined",
  disabled = false,
  fullWidth = false,
}) {
  // data

  const fit = useFitWallsToLevelPlanes();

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
