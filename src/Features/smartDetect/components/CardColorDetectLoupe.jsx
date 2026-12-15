import { useEffect, useRef, useSyncExternalStore } from "react";

import { Box, Paper, Typography } from "@mui/material";

import {
  getColorDetectLoupe,
  subscribeColorDetectLoupe,
} from "../utils/colorDetectLoupeStore";

// Side of the magnified view, CSS px.
const VIEW_SIZE = 176;

// Loupe of the « Auto » drawing tool (POLYGON_COLOR_DETECT), at the top of
// the drawing helper: the few base map pixels under the cursor, hugely
// magnified (cursor pixel framed), and the colour a click would pick there.
export default function CardColorDetectLoupe() {
  // strings

  const titleS = "Couleur sous le curseur";
  const noColorS = "Aucune couleur";
  const outsideS = "Survolez le fond de plan";

  // data

  const loupe = useSyncExternalStore(
    subscribeColorDetectLoupe,
    getColorDetectLoupe
  );
  const canvasRef = useRef(null);

  // helpers

  const size = loupe?.size ?? 11;
  const cell = VIEW_SIZE / size;
  const center = ((size - 1) / 2) * cell;

  // effects

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // The bitmap size is set here, not through `width` / `height` props: on
    // a MUI Box those are system props (CSS size), not canvas attributes.
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!loupe) return;
    ctx.putImageData(new ImageData(loupe.pixels, loupe.size, loupe.size), 0, 0);
  }, [loupe, size]);

  // render

  return (
    <Paper
      variant="outlined"
      sx={{ p: 1, borderRadius: 1, bgcolor: "background.paper" }}
    >
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700,
          fontSize: "0.7rem",
          textTransform: "uppercase",
          color: "text.secondary",
          letterSpacing: 0.5,
          mb: 0.5,
          display: "block",
        }}
      >
        {titleS}
      </Typography>
      <Box
        sx={{
          position: "relative",
          width: VIEW_SIZE,
          height: VIEW_SIZE,
          mx: "auto",
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "4px",
          overflow: "hidden",
          bgcolor: "action.hover",
        }}
      >
        <Box
          component="canvas"
          ref={canvasRef}
          sx={{
            width: 1,
            height: 1,
            display: "block",
            imageRendering: "pixelated",
          }}
        />
        {loupe && (
          <Box
            sx={{
              position: "absolute",
              left: center,
              top: center,
              width: cell,
              height: cell,
              boxSizing: "border-box",
              border: "2px solid #000",
              outline: "1px solid #fff",
              pointerEvents: "none",
            }}
          />
        )}
      </Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
        <Box
          sx={{
            width: 28,
            height: 28,
            flexShrink: 0,
            borderRadius: "4px",
            border: "1px solid",
            borderColor: "divider",
            bgcolor: loupe?.color ?? "transparent",
          }}
        />
        <Typography
          variant="body2"
          sx={{
            fontFamily: loupe?.color ? "monospace" : undefined,
            color: loupe?.color ? "text.primary" : "text.secondary",
          }}
        >
          {loupe?.color
            ? loupe.color.toUpperCase()
            : loupe
              ? noColorS
              : outsideS}
        </Typography>
      </Box>
    </Paper>
  );
}
