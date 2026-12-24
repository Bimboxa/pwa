import { Box } from "@mui/material";
import { TableChartOutlined } from "@mui/icons-material";

// TABLE annotation icon (lists / selectors).
export default function TableAnnotationIcon({ size = 24 }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "50%",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        bgcolor: "white",
      }}
    >
      <TableChartOutlined sx={{ fontSize: size * 0.7, color: "#000000" }} />
    </Box>
  );
}
