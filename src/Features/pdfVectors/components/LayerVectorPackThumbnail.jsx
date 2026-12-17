import { useEffect, useRef } from "react";

import { Box } from "@mui/material";

import {
  decodeVectorPack,
  isPackObjectClosed,
  isPackPolygon,
} from "Features/vectorImport/utils/vectorPack";

// The vectors of a pack file, drawn in pink over the thumbnail of the base
// map they belong to (list of base maps to create of the PDF creator).
// Fills its positioned parent, which has the aspect ratio of the image.
//
// file: the pack (File, vectorImport/utils/vectorPack).

const PREVIEW_COLOR = "#e6007e";
const FILL_OPACITY = 0.3;
// internal resolution: a thumbnail is ~300 css px wide
const CANVAS_WIDTH = 900;

export default function LayerVectorPackThumbnail({ file }) {
  // state

  const canvasRef = useRef(null);

  // effects

  useEffect(() => {
    if (!file) return undefined;
    let cancelled = false;
    file.arrayBuffer().then((buffer) => {
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      const pack = decodeVectorPack(buffer);
      const { coords, ringStart, objectRing } = pack;
      const scale = CANVAS_WIDTH / pack.size.width;
      canvas.width = CANVAS_WIDTH;
      canvas.height = Math.max(1, Math.round(pack.size.height * scale));
      const strokes = new Path2D();
      const fills = new Path2D();
      for (let object = 0; object < pack.objectCount; object++) {
        const polygon = isPackPolygon(pack, object);
        const closed = isPackObjectClosed(pack, object);
        const target = polygon ? fills : strokes;
        for (let r = objectRing[object]; r < objectRing[object + 1]; r++) {
          const start = ringStart[r];
          const end = ringStart[r + 1];
          target.moveTo(
            coords[start * 2] * scale,
            coords[start * 2 + 1] * scale
          );
          for (let p = start + 1; p < end; p++)
            target.lineTo(coords[p * 2] * scale, coords[p * 2 + 1] * scale);
          if (closed) target.closePath();
        }
      }
      const context = canvas.getContext("2d");
      context.fillStyle = PREVIEW_COLOR;
      context.globalAlpha = FILL_OPACITY;
      context.fill(fills, "evenodd");
      context.globalAlpha = 1;
      context.strokeStyle = PREVIEW_COLOR;
      context.lineWidth = 1.5;
      context.stroke(strokes);
    });
    return () => {
      cancelled = true;
    };
  }, [file]);

  // render

  return (
    <Box
      component="canvas"
      ref={canvasRef}
      sx={{
        position: "absolute",
        top: 0,
        left: 0,
        width: 1,
        height: 1,
        zIndex: 1,
        pointerEvents: "none",
      }}
    />
  );
}
