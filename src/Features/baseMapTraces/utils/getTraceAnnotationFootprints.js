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
// host plane up to `offsetZ + height`.
// - annotations: resolved annotations of the host (points in host px).
// - trace: { a, b } ends of the trace in host px (getBaseMapTrace).
// - hostAltitude: world altitude (m) of the host plane.
// - topAltitude / bottomAltitude: world altitudes of the image rows 0 / H.
// → [{ id, x, y, width, height, color }] in image px (y down). Annotations
//   whose projection misses the image are dropped.
export default function getTraceAnnotationFootprints({
  annotations,
  trace,
  imageSize,
  hostAltitude,
  topAltitude,
  bottomAltitude,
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

    const base = hostAltitude + (Number(annotation.offsetZ) || 0);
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
