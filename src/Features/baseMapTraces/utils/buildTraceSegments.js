// Splits the trace of a VERTICAL base map into segments, along the normalized
// abscissa [0..1] of its image:
//   - BAND: an offset zone that is a full-height rectangle — a vertical band
//     of the image. Its two edges are breakpoints of the trace.
//   - BASE: what is left between the bands, cut again at the session
//     breakpoints (points added on the trace, not stored). Offset 0.
//   - ZONE: any other offset zone (drawn on the elevation), shown over its
//     x extent at its own offset. Its shape is not editable from the trace.
//
// `zones`: [{ id, zoneOffset, points: [{x, y}] }] normalized on the base map.

const EPS = 1e-4;
// A band reaches the top and the bottom of the image, give or take.
const FULL_HEIGHT_EPS = 0.01;
// Smallest gap kept between two breakpoints.
export const MIN_SEGMENT = 1e-3;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function getBandExtent(points) {
  if (!Array.isArray(points) || points.length !== 4) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  if (x1 - x0 < EPS) return null;
  if (y0 > FULL_HEIGHT_EPS || y1 < 1 - FULL_HEIGHT_EPS) return null;
  const isCorner = (p) =>
    (Math.abs(p.x - x0) < EPS || Math.abs(p.x - x1) < EPS) &&
    (Math.abs(p.y - y0) < EPS || Math.abs(p.y - y1) < EPS);
  if (!points.every(isCorner)) return null;
  return { x0, x1 };
}

export default function buildTraceSegments({ zones, sessionBreakpoints }) {
  const bands = [];
  const others = [];
  for (const zone of zones ?? []) {
    const points = (zone.points ?? []).filter(
      (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)
    );
    if (points.length < 3) continue;
    const offset = Number.isFinite(Number(zone.zoneOffset))
      ? Number(zone.zoneOffset)
      : 0;
    const extent = getBandExtent(points);
    if (extent) {
      bands.push({ zoneId: zone.id, offset, ...extent });
    } else {
      const xs = points.map((p) => p.x);
      others.push({
        zoneId: zone.id,
        offset,
        x0: Math.min(...xs),
        x1: Math.max(...xs),
      });
    }
  }
  bands.sort((p, q) => p.x0 - q.x0);

  // BASE intervals: [0, 1] minus the bands.
  const baseIntervals = [];
  let cursor = 0;
  for (const band of bands) {
    const start = clamp01(band.x0);
    if (start - cursor > EPS) baseIntervals.push([cursor, start]);
    cursor = Math.max(cursor, clamp01(band.x1));
  }
  if (1 - cursor > EPS) baseIntervals.push([cursor, 1]);

  const session = [...new Set(sessionBreakpoints ?? [])]
    .filter((x) => Number.isFinite(x))
    .sort((p, q) => p - q);

  const segments = [];
  const breakpoints = [];

  for (const [start, end] of baseIntervals) {
    const cuts = session.filter(
      (x) => x - start > MIN_SEGMENT / 2 && end - x > MIN_SEGMENT / 2
    );
    const stops = [start, ...cuts, end];
    for (let i = 0; i < stops.length - 1; i += 1) {
      segments.push({
        key: `BASE::${stops[i].toFixed(6)}`,
        kind: "BASE",
        zoneId: null,
        x0: stops[i],
        x1: stops[i + 1],
        offset: 0,
      });
    }
    for (const x of cuts) {
      breakpoints.push({
        key: `S::${x.toFixed(6)}`,
        kind: "SESSION",
        x,
        edges: [],
      });
    }
  }

  for (const band of bands) {
    segments.push({
      key: `ZONE::${band.zoneId}`,
      kind: "BAND",
      zoneId: band.zoneId,
      x0: band.x0,
      x1: band.x1,
      offset: band.offset,
    });
    for (const side of ["x0", "x1"]) {
      const x = band[side];
      // The ends of the trace are its two end vertices, not breakpoints.
      if (x < EPS || x > 1 - EPS) continue;
      const edge = { zoneId: band.zoneId, x };
      const shared = breakpoints.find(
        (bp) => bp.kind === "BAND_EDGE" && Math.abs(bp.x - x) < EPS
      );
      if (shared) shared.edges.push(edge);
      else {
        breakpoints.push({
          key: `E::${band.zoneId}::${side}`,
          kind: "BAND_EDGE",
          x,
          edges: [edge],
        });
      }
    }
  }

  for (const zone of others) {
    segments.push({
      key: `ZONE::${zone.zoneId}`,
      kind: "ZONE",
      zoneId: zone.zoneId,
      x0: clamp01(zone.x0),
      x1: clamp01(zone.x1),
      offset: zone.offset,
    });
  }

  // Range of each breakpoint: up to its neighbours (or the ends).
  breakpoints.sort((p, q) => p.x - q.x);
  breakpoints.forEach((bp, index) => {
    const prev = index > 0 ? breakpoints[index - 1].x : 0;
    const next = index < breakpoints.length - 1 ? breakpoints[index + 1].x : 1;
    bp.min = Math.min(bp.x, prev + MIN_SEGMENT);
    bp.max = Math.max(bp.x, next - MIN_SEGMENT);
  });

  segments.sort((p, q) => p.x0 - q.x0);
  return { segments, breakpoints };
}
