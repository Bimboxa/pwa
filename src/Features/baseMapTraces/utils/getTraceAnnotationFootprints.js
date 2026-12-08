// Same color as on the plan: a line (POLYLINE / STRIP) is drawn with its
// stroke color, a surface with its fill color.
const LINE_TYPES = ["POLYLINE", "STRIP"];

function getFootprintColor(annotation) {
  const isLine =
    LINE_TYPES.includes(annotation.type) ||
    LINE_TYPES.includes(annotation.drawingShape);
  return isLine
    ? (annotation.strokeColor ?? annotation.fillColor ?? annotation.color)
    : (annotation.fillColor ?? annotation.strokeColor ?? annotation.color);
}

// Footprints, on the image of a VERTICAL base map, of the annotations drawn
// on the host (horizontal) base map: each annotation is projected on the
// trace (abscissas) and spans its own heights — from its `offsetZ` above the
// host plane up to `offsetZ + height` (above the plane of its own base map,
// `foreignAltitude`, for the footprint of an annotation hosted elsewhere).
// - annotations: resolved annotations of the host (points in host px).
// - trace: { a, b } ends of the trace in host px (getBaseMapTrace).
// - hostAltitude: world altitude (m) of the host plane.
// - topAltitude / bottomAltitude: world altitudes of the image rows 0 / H.
// - maxDistance (m, optional): annotations further than this from the trace
//   are left out — measured along the normal, from the trace AS DRAWN: where
//   an offset zone shifts it (`segments` of buildTraceSegments, with their
//   `offset` in m along `trace.normalPxPerM`), from the shifted segment.
//   An annotation is kept as soon as one of its points (or the middle of
//   one of its edges) is within reach.
// → [{ id, x, y, width, height, color }] in image px (y down). Annotations
//   whose projection misses the image are dropped.
export default function getTraceAnnotationFootprints({
  annotations,
  trace,
  imageSize,
  hostAltitude,
  topAltitude,
  bottomAltitude,
  maxDistance = null,
  segments = [],
}) {
  const { a, b } = trace ?? {};
  const W = imageSize?.width;
  const H = imageSize?.height;
  if (!a || !b || !W || !H) return [];
  if (![hostAltitude, topAltitude, bottomAltitude].every(Number.isFinite)) {
    return [];
  }
  if (topAltitude === bottomAltitude) return [];

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (!(len2 > 0)) return [];

  const toY = (altitude) =>
    ((altitude - topAltitude) / (bottomAltitude - topAltitude)) * H;

  // Distance (m) of a host point to the trace as drawn, null out of its ends.
  const n = trace.normalPxPerM;
  const n2 = n ? n.x * n.x + n.y * n.y : 0;
  const filterByDistance = Number.isFinite(maxDistance) && n2 > 0;
  const getDistance = (p) => {
    const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
    if (t < 0 || t > 1) return null;
    const d = ((p.x - a.x) * n.x + (p.y - a.y) * n.y) / n2;
    const offsets = segments
      .filter((seg) => t >= seg.x0 && t <= seg.x1)
      .map((seg) => Number(seg.offset) || 0);
    if (!offsets.length) offsets.push(0);
    return Math.min(...offsets.map((offset) => Math.abs(d - offset)));
  };
  const isWithinReach = (points) => {
    const samples = [...points];
    for (let i = 1; i < points.length; i += 1) {
      samples.push({
        x: (points[i - 1].x + points[i].x) / 2,
        y: (points[i - 1].y + points[i].y) / 2,
      });
    }
    return samples.some((p) => {
      const distance = getDistance(p);
      return distance != null && distance <= maxDistance;
    });
  };

  const footprints = [];
  (annotations ?? []).forEach((annotation) => {
    const points = (annotation.points ?? []).filter(
      (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)
    );
    if (!points.length) return;

    let t0 = Infinity;
    let t1 = -Infinity;
    points.forEach((p) => {
      const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
      t0 = Math.min(t0, t);
      t1 = Math.max(t1, t);
    });
    if (t1 < 0 || t0 > 1) return;
    if (filterByDistance && !isWithinReach(points)) return;

    // A foreign footprint (subtraction target hosted by another base map)
    // keeps the `offsetZ` of the original, measured from its own plane.
    const planeAltitude = Number.isFinite(annotation.foreignAltitude)
      ? annotation.foreignAltitude
      : hostAltitude;
    const base = planeAltitude + (Number(annotation.offsetZ) || 0);
    const top = base + (Number(annotation.height) || 0);
    const y0 = toY(Math.max(base, top));
    const y1 = toY(Math.min(base, top));

    footprints.push({
      id: annotation.id,
      x: t0 * W,
      y: Math.min(y0, y1),
      width: (t1 - t0) * W,
      height: Math.abs(y1 - y0),
      color: getFootprintColor(annotation),
    });
  });
  return footprints;
}
