// Symbol of a "Terminaison" POINT, in LOCAL coordinates: origin on the point,
// +x pointing away from the line (rotate by the termination angle to place it).
// A bar across the line (along y), with strokes at 45° or dots on the +x side.
//
//   size  — bar length
//   style — "HATCH" | "DOTS"
//
// Returns { bar: {x1,y1,x2,y2}, lines: [{x1,y1,x2,y2}], dots: [{cx,cy,r}] }.
// Shared by the SVG node, the canvas merge and the DXF export. Pure.

const MARK_COUNT = 3;
// Depth of the hatch strokes, as a fraction of the bar length.
const HATCH_DEPTH_RATIO = 0.35;

export default function getTerminationGeometry({ size, style }) {
  const half = size / 2;
  const result = {
    bar: { x1: 0, y1: -half, x2: 0, y2: half },
    lines: [],
    dots: [],
  };
  if (!(size > 0)) return result;

  const step = size / MARK_COUNT;
  for (let i = 0; i < MARK_COUNT; i++) {
    const y = -half + step * (i + 0.5);
    if (style === "DOTS") {
      const r = step * 0.35;
      result.dots.push({ cx: r, cy: y, r });
    } else {
      const depth = size * HATCH_DEPTH_RATIO;
      result.lines.push({
        x1: 0,
        y1: y - depth / 2,
        x2: depth,
        y2: y + depth / 2,
      });
    }
  }
  return result;
}

// Rotates + translates a local geometry to the point position (canvas / DXF).
export function placeTerminationGeometry(geometry, { x, y, angle }) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = (px, py) => x + px * cos - py * sin;
  const ty = (px, py) => y + px * sin + py * cos;
  const line = (l) => ({
    x1: tx(l.x1, l.y1),
    y1: ty(l.x1, l.y1),
    x2: tx(l.x2, l.y2),
    y2: ty(l.x2, l.y2),
  });
  return {
    bar: line(geometry.bar),
    lines: geometry.lines.map(line),
    dots: geometry.dots.map((d) => ({
      cx: tx(d.cx, d.cy),
      cy: ty(d.cx, d.cy),
      r: d.r,
    })),
  };
}
