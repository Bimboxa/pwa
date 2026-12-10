import { getStripChunks, ARC_SAMPLES } from "./getStripePolygons";
import { expandArcsInPath } from "./arcSampling";

// Pattern of a STRIP drawn as a support symbol (annotation `band.style`):
// strokes at 45° / 90° / 135° to the band, or dots sitting on the director
// line, laid out at a regular pitch along the visible chunks of the strip.
//
//   annotation  — the STRIP (resolved points, hiddenSegmentsIdx, closeLine)
//   distancePx  — signed band width (getStripDistancePx): same side convention
//                 as the ribbon (open: > 0 = left of the drawing direction;
//                 closed: > 0 = outside the contour)
//   style       — "HATCH_45" | "HATCH_90" | "HATCH_135" | "DOTS"
//
// Returns { lines: [{x1,y1,x2,y2}], dots: [{cx,cy,r}] } in the points' space.
// Shared by the SVG node, the canvas merge and the DXF export. Pure.

const HATCH_ANGLE_DEG = { HATCH_45: 45, HATCH_90: 90, HATCH_135: 135 };

// Pitch between two marks, in band widths.
const HATCH_PITCH_RATIO = 1;
const DOTS_PITCH_RATIO = 2;

// Same shoelace convention as offsetPolygon: > 0 = clockwise on screen, where
// the left normal (-uy, ux) points outside.
function isClockwise(points) {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    area += (p2.x - p1.x) * (p2.y + p1.y);
  }
  return area > 0;
}

// Points at arc-length s0, s0 + pitch… along the path, with the unit tangent.
function samplePath(path, pitch, s0) {
  const samples = [];
  let next = s0;
  let walked = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (!(len > 0)) continue;
    const ux = dx / len;
    const uy = dy / len;
    while (next <= walked + len) {
      const t = next - walked;
      samples.push({ x: a.x + ux * t, y: a.y + uy * t, ux, uy });
      next += pitch;
    }
    walked += len;
  }
  return samples;
}

export default function getStripBandPattern(annotation, distancePx, style) {
  const result = { lines: [], dots: [] };
  const width = Math.abs(distancePx);
  if (!(width > 0)) return result;
  const isDots = style === "DOTS";
  const angleDeg = HATCH_ANGLE_DEG[style];
  if (!isDots && !angleDeg) return result;

  const { effectiveCloseLine, effectivePoints, chunks } =
    getStripChunks(annotation);
  if (!effectivePoints.length) return result;

  // Side of the pattern relative to the left normal of the drawing direction.
  let side = distancePx > 0 ? 1 : -1;
  let paths = chunks.map((chunk) =>
    expandArcsInPath(chunk, ARC_SAMPLES, false)
  );
  if (effectiveCloseLine && effectivePoints.length >= 3) {
    if (!isClockwise(effectivePoints)) side = -side;
    // getStripChunks leaves the closing segment out: add it back.
    const lastIdx = effectivePoints.length - 1;
    const hidden = annotation?.hiddenSegmentsIdx ?? [];
    if (!hidden.includes(lastIdx)) {
      paths.push([effectivePoints[lastIdx], effectivePoints[0]]);
    }
  }
  paths = paths.filter((path) => path?.length >= 2);

  const pitch = width * (isDots ? DOTS_PITCH_RATIO : HATCH_PITCH_RATIO);
  const angle = ((angleDeg ?? 90) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  paths.forEach((path) => {
    samplePath(path, pitch, pitch / 2).forEach(({ x, y, ux, uy }) => {
      const nx = -uy * side;
      const ny = ux * side;
      if (isDots) {
        const r = width / 2;
        result.dots.push({ cx: x + nx * r, cy: y + ny * r, r });
        return;
      }
      // The stroke spans the band width whatever its angle.
      const length = width / sin;
      result.lines.push({
        x1: x,
        y1: y,
        x2: x + (ux * cos + nx * sin) * length,
        y2: y + (uy * cos + ny * sin) * length,
      });
    });
  });

  return result;
}
