import { Box } from "@mui/material";

import FillPatternLayers from "./FillPatternLayers";

// Preview of a pattern in a small square: `mm` is the width of sheet shown.
export default function FillPatternSwatch({
  fillPattern,
  size = 40,
  mm = 20,
  color = "#333333",
  sx,
}) {
  // helpers

  const unitPx = size / mm;

  // render

  return (
    <Box
      component="svg"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      sx={{ display: "block", bgcolor: "common.white", ...sx }}
    >
      <FillPatternLayers
        d={`M0 0H${size}V${size}H0Z`}
        fillPattern={fillPattern}
        unitPx={unitPx}
        lineWidthPx={1}
        color={color}
        origin={{ x: 0, y: size }}
      />
    </Box>
  );
}
