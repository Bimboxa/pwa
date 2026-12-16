// Fixed drawing-to-image frame of a vector import. The preview, the raster
// and the annotation records all go through it.
// `yDown: false` (default): drawing Y points up (CAD), the image flips it.
// `yDown: true`: drawing Y already points down (screen-like sources).
export function getVectorFrame(
  bounds,
  maxSize = 2400,
  { paddingRatio = 0.025, yDown = false } = {}
) {
  const spanX = bounds.maxX - bounds.minX,
    spanY = bounds.maxY - bounds.minY;
  const span = Math.max(spanX, spanY);
  if (!(span > 0) || !Number.isFinite(span))
    throw new Error("L’emprise du dessin est vide ou invalide.");
  const padding = span * paddingRatio;
  const scale = maxSize / (span + padding * 2);
  return {
    minX: bounds.minX - padding,
    maxY: bounds.maxY + padding,
    scale,
    width: Math.max(1, Math.ceil((spanX + padding * 2) * scale)),
    height: Math.max(1, Math.ceil((spanY + padding * 2) * scale)),
    // Only written for Y-down frames, so historical frames keep their shape.
    ...(yDown && { yDown: true, minY: bounds.minY - padding }),
  };
}

export function vectorPointToPixel(p, frame) {
  return {
    x: (p.x - frame.minX) * frame.scale,
    y: frame.yDown
      ? (p.y - frame.minY) * frame.scale
      : (frame.maxY - p.y) * frame.scale,
  };
}

export function pixelToVectorPoint(pixel, frame) {
  return {
    x: pixel.x / frame.scale + frame.minX,
    y: frame.yDown
      ? pixel.y / frame.scale + frame.minY
      : frame.maxY - pixel.y / frame.scale,
  };
}

// Drawing rotations are counter-clockwise in the drawing's own axes; the
// image (Y down) needs the clockwise screen angle, in radians.
export function getScreenRotation(rotation, frame) {
  return frame.yDown ? rotation : -rotation;
}
