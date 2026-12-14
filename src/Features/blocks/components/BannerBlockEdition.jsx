import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import { Box, Typography } from "@mui/material";

// Bottom-centre banner of the editors (2D + 3D): shown while the main base
// map is a blocks base map, so the user knows the drawing edits a block
// definition and not the project.
export default function BannerBlockEdition({ bottomInset = 0 }) {
  // strings

  const label = "Edition d'un bloc";

  // data

  const mainBaseMap = useMainBaseMap();

  // helpers

  const show = Boolean(mainBaseMap?.isBlocksBaseMap);

  // render

  if (!show) return null;

  return (
    <Box
      data-capture-hide
      sx={{
        position: "absolute",
        left: "50%",
        bottom: `${16 + bottomInset}px`,
        transform: "translateX(-50%)",
        zIndex: 10,
        px: 2,
        py: 0.75,
        borderRadius: 1,
        bgcolor: "secondary.main",
        color: "secondary.contrastText",
        boxShadow: 2,
        pointerEvents: "none",
        whiteSpace: "nowrap",
      }}
    >
      <Typography variant="body2" sx={{ fontWeight: 500 }}>
        {label}
      </Typography>
    </Box>
  );
}
