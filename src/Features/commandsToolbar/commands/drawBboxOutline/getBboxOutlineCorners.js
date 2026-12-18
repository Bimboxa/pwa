// Corners (pixels) of the footprint rectangle of a bbox annotation, turned by
// its `rotation` (degrees, around the bbox centre — the transform of
// NodeObject3DStatic). Order: top-left, top-right, bottom-right, bottom-left
// of the unrotated box. Null when the bbox is missing or empty.
export default function getBboxOutlineCorners(annotation) {
  const { x, y, width, height } = annotation?.bbox ?? {};
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (!(width > 0) || !(height > 0)) return null;

  const cx = x + width / 2;
  const cy = y + height / 2;
  const angle = ((annotation.rotation || 0) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  return [
    [-width / 2, -height / 2],
    [width / 2, -height / 2],
    [width / 2, height / 2],
    [-width / 2, height / 2],
  ].map(([dx, dy]) => ({
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  }));
}
