import { getTracePoint } from "./getBaseMapTrace";

// A rectangle drawn on the image of a VERTICAL base map (two corners, image
// px) → the two-point line it stands for on the host (horizontal) base map:
// its ends on the trace, at the abscissas of the rectangle, and its heights.
// - trace: { a, b, normalPxPerM } in host px (getBaseMapTrace).
// - segments: of buildTraceSegments — the line is laid on the trace AS
//   DRAWN: on the offset band holding the middle of the rectangle, if any.
// - hostAltitude / topAltitude / bottomAltitude: world altitudes (m) of the
//   host plane and of the image rows 0 / H.
// → { points: [{x, y}, {x, y}] (host px), offsetZ, height } (m), or null for
//   an empty rectangle.
export default function getPlanPolylineFromElevationRect({
  corners,
  imageSize,
  trace,
  segments = [],
  hostAltitude,
  topAltitude,
  bottomAltitude,
}) {
  const [p, q] = corners ?? [];
  const W = imageSize?.width;
  const H = imageSize?.height;
  if (!p || !q || !W || !H || !trace?.a || !trace?.b) return null;
  if (![hostAltitude, topAltitude, bottomAltitude].every(Number.isFinite)) {
    return null;
  }

  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const t0 = clamp01(Math.min(p.x, q.x) / W);
  const t1 = clamp01(Math.max(p.x, q.x) / W);
  if (!(t1 > t0)) return null;

  const toAltitude = (y) =>
    topAltitude + (y / H) * (bottomAltitude - topAltitude);
  const low = Math.min(toAltitude(p.y), toAltitude(q.y));
  const high = Math.max(toAltitude(p.y), toAltitude(q.y));

  // full-height pieces of the trace first (BASE / BAND), then the others
  const mid = (t0 + t1) / 2;
  const holding = segments.filter((seg) => mid >= seg.x0 && mid <= seg.x1);
  const segment =
    holding.find((seg) => seg.kind !== "ZONE") ?? holding[0] ?? null;
  const offset = Number(segment?.offset) || 0;

  const round = (v) => Math.round(v * 1000) / 1000;
  return {
    points: [
      getTracePoint(trace, t0, offset),
      getTracePoint(trace, t1, offset),
    ],
    offsetZ: round(low - hostAltitude),
    height: round(high - low),
  };
}
