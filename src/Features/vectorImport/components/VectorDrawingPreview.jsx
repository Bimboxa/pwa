import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";

import { Box, Button, Slider, Typography } from "@mui/material";

import { drawVectorDrawing } from "../utils/drawVectorDrawing.js";
import {
  pixelToVectorPoint,
  vectorPointToPixel,
} from "../utils/vectorFrame.js";

const CLICK_TOLERANCE_PX = 4;
const SNAP_RADIUS_PX = 14;

// Nearest visible vertex within the snap radius (screen px), else the raw
// position. `point` is in drawing coordinates, `snapped` tells which one.
function snapToVertex(pixel, drawing, frame, hiddenLayers, pxPerScreenPx) {
  const radius = SNAP_RADIUS_PX * pxPerScreenPx;
  let best = null,
    bestDistance = radius;
  for (const object of drawing.objects) {
    if (object.kind === "TEXT" || hiddenLayers.has(object.layer)) continue;
    for (const ring of [object.points, ...(object.holes ?? [])])
      for (const point of ring) {
        const p = vectorPointToPixel(point, frame);
        const distance = Math.hypot(p.x - pixel.x, p.y - pixel.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = point;
        }
      }
  }
  return best
    ? { point: { x: best.x, y: best.y }, snapped: true }
    : { point: pixelToVectorPoint(pixel, frame), snapped: false };
}

export default function VectorDrawingPreview({
  drawing,
  frame,
  hiddenLayers,
  ariaLabel = "Aperçu du dessin selon les calques visibles",
  markers = null, // drawing points joined by a highlighted line
  onPickPoint = null, // click on the drawing → drawing point (vertex snap)
}) {
  // strings

  const zoomS = "Zoom";
  const fitS = "Ajuster";
  const helperS =
    "Glissez pour déplacer l’aperçu. Le cadrage reste fixe lorsque les calques sont masqués.";

  // state
  const [zoom, setZoom] = useState(100);
  const canvasRef = useRef(null);
  const viewportRef = useRef(null);
  const dragRef = useRef(null);
  // { point, snapped, unit } under the cursor while picking (unit = frame px
  // per screen px, keeps the snap marker at a constant screen size)
  const [hover, setHover] = useState(null);

  // helpers

  // Pointer event → snapped drawing point, null outside the drawing.
  function getPick(event) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return null;
    const unit = frame.width / rect.width;
    const pixel = {
      x: (event.clientX - rect.left) * unit,
      y: (event.clientY - rect.top) * unit,
    };
    if (
      pixel.x < 0 ||
      pixel.y < 0 ||
      pixel.x > frame.width ||
      pixel.y > frame.height
    )
      return null;
    return {
      ...snapToVertex(pixel, drawing, frame, hiddenLayers, unit),
      unit,
    };
  }

  const hoverPixel =
    onPickPoint && hover ? vectorPointToPixel(hover.point, frame) : null;
  const lastMarker = markers?.length ? markers[markers.length - 1] : null;
  const anchorPixel =
    hoverPixel && lastMarker ? vectorPointToPixel(lastMarker, frame) : null;

  // effects
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // MUI Box consumes width/height as CSS system props. Set the bitmap
    // dimensions on the canvas itself before drawing in frame coordinates.
    // Otherwise its buffer stays at 300 × 150 and clips the drawing.
    canvas.width = frame.width;
    canvas.height = frame.height;
    const context = canvas.getContext("2d");
    if (!context) return;
    drawVectorDrawing(context, drawing, frame, hiddenLayers);
    if (!markers?.length) return;
    const pixels = markers.map((point) => vectorPointToPixel(point, frame));
    const unit = frame.width / (canvas.clientWidth || frame.width);
    context.strokeStyle = "#e53935";
    context.fillStyle = "#e53935";
    context.lineWidth = 2 * unit;
    context.beginPath();
    pixels.forEach((p, index) =>
      index === 0 ? context.moveTo(p.x, p.y) : context.lineTo(p.x, p.y)
    );
    context.stroke();
    for (const p of pixels) {
      context.beginPath();
      context.arc(p.x, p.y, 4 * unit, 0, Math.PI * 2);
      context.fill();
    }
  }, [drawing, frame, hiddenLayers, markers, zoom]);

  // handlers
  function handlePointerDown(event) {
    if (event.button !== 0) return;
    const viewport = viewportRef.current;
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    viewport.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event) {
    const start = dragRef.current;
    if (!start) {
      // Preview of the vertex the next click will snap to.
      if (onPickPoint) setHover(getPick(event));
      return;
    }
    viewportRef.current.scrollLeft = start.left - (event.clientX - start.x);
    viewportRef.current.scrollTop = start.top - (event.clientY - start.y);
  }

  function handlePointerUp(event) {
    const start = dragRef.current;
    dragRef.current = null;
    if (!start || !onPickPoint) return;
    // A drag pans the preview; only a still click picks a point.
    if (
      Math.hypot(event.clientX - start.x, event.clientY - start.y) >
      CLICK_TOLERANCE_PX
    )
      return;
    const pick = getPick(event);
    if (pick) onPickPoint(pick.point);
  }

  // render
  return (
    <Box sx={{ minWidth: 0, flex: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 1 }}>
        <Typography variant="body2">{zoomS}</Typography>
        <Slider
          aria-label="Zoom de l’aperçu"
          min={50}
          max={400}
          step={25}
          value={zoom}
          onChange={(_, value) => setZoom(value)}
          sx={{ maxWidth: 200 }}
        />
        <Button
          size="small"
          onClick={() => {
            setZoom(100);
            viewportRef.current?.scrollTo(0, 0);
          }}
        >
          {fitS}
        </Button>
      </Box>
      <Box
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onPointerLeave={() => setHover(null)}
        sx={{
          height: 430,
          overflow: "auto",
          bgcolor: "grey.200",
          border: 1,
          borderColor: "divider",
          cursor: onPickPoint ? "crosshair" : "grab",
          touchAction: "none",
        }}
      >
        <Box sx={{ position: "relative", width: `${zoom}%` }}>
          <Box
            component="canvas"
            ref={canvasRef}
            aria-label={ariaLabel}
            role="img"
            sx={{
              display: "block",
              width: "100%",
              maxWidth: "none",
              height: "auto",
              bgcolor: "white",
            }}
          />
          {hoverPixel && (
            <Box
              component="svg"
              viewBox={`0 0 ${frame.width} ${frame.height}`}
              preserveAspectRatio="none"
              sx={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                pointerEvents: "none",
              }}
            >
              {anchorPixel && (
                <line
                  x1={anchorPixel.x}
                  y1={anchorPixel.y}
                  x2={hoverPixel.x}
                  y2={hoverPixel.y}
                  stroke="#e53935"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {hover.snapped && (
                <rect
                  x={hoverPixel.x - 6 * hover.unit}
                  y={hoverPixel.y - 6 * hover.unit}
                  width={12 * hover.unit}
                  height={12 * hover.unit}
                  fill="rgba(229, 57, 53, 0.15)"
                  stroke="#e53935"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </Box>
          )}
        </Box>
      </Box>
      <Typography variant="caption" color="text.secondary">
        {helperS}
      </Typography>
    </Box>
  );
}

VectorDrawingPreview.propTypes = {
  drawing: PropTypes.object.isRequired,
  frame: PropTypes.object.isRequired,
  hiddenLayers: PropTypes.instanceOf(Set).isRequired,
  ariaLabel: PropTypes.string,
  markers: PropTypes.array,
  onPickPoint: PropTypes.func,
};
