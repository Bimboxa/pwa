import { useEffect, useRef } from "react";

import { Box } from "@mui/material";

// Preview of the vectors kept by the filters, drawn over the page image of
// the base map creator. One canvas: a page may hold 100 000 paths.
//
// kept: [{ path, stroke, fill }] (filterPdfVectorPaths), in page points;
// pageSize: size of the page in points; width / height: displayed size (css
// px) of the page image.

const PREVIEW_COLOR = "#e6007e";
const FILL_OPACITY = 0.3;

function addRing(target, ring, closed, scale) {
  target.moveTo(ring[0] * scale, ring[1] * scale);
  for (let i = 2; i < ring.length; i += 2)
    target.lineTo(ring[i] * scale, ring[i + 1] * scale);
  if (closed) target.closePath();
}

export default function LayerPdfVectorsPreview({
  kept,
  pageSize,
  width,
  height,
}) {
  // state

  const canvasRef = useRef(null);

  // effects

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !(width > 0) || !(height > 0) || !pageSize?.width)
      return undefined;
    // coalesces the redraws of a slider drag
    const frameId = requestAnimationFrame(() => {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      const context = canvas.getContext("2d");
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (!kept?.length) return;
      const scale = canvas.width / pageSize.width;
      const strokes = new Path2D();
      const fills = new Path2D();
      for (const { path, stroke, fill } of kept) {
        for (let r = 0; r < path.rings.length; r++) {
          if (fill) addRing(fills, path.rings[r], true, scale);
          if (stroke || !fill)
            addRing(strokes, path.rings[r], path.closed[r], scale);
        }
      }
      context.fillStyle = PREVIEW_COLOR;
      context.globalAlpha = FILL_OPACITY;
      context.fill(fills, "evenodd");
      context.globalAlpha = 1;
      context.strokeStyle = PREVIEW_COLOR;
      context.lineWidth = ratio;
      context.lineJoin = "round";
      context.stroke(strokes);
    });
    return () => cancelAnimationFrame(frameId);
  }, [kept, pageSize, width, height]);

  // render

  return (
    <Box
      component="canvas"
      ref={canvasRef}
      sx={{
        position: "absolute",
        top: 0,
        left: 0,
        width: `${width}px`,
        height: `${height}px`,
        pointerEvents: "none",
      }}
    />
  );
}
