// Annotation as a plugin sees it. The plugin never deals with the storage
// model (normalized db.points, docs/annotations/POINTS_STORAGE.md): it gets
// the resolved geometry converted to METERS in the base map frame (origin
// top-left of the base map image, x to the right, y down).
//
// `annotation` comes from useAnnotationsV2 (points resolved in pixels,
// `qties` computed with withQties). Without a scale on the base map the
// geometry cannot be expressed in meters: `points` is null, `scaled` false.

const round = (v) => Math.round(v * 1e4) / 1e4;

function getNumericQties(qties) {
  const out = {};
  for (const [key, value] of Object.entries(qties ?? {})) {
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

function getBbox(points) {
  if (!points?.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const { x, y } of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    x: round(minX),
    y: round(minY),
    width: round(maxX - minX),
    height: round(maxY - minY),
  };
}

export default function annotationToPluginShape(
  annotation,
  { baseMap, template } = {}
) {
  const meterByPx = baseMap?.meterByPx ?? null;
  const scaled = Number.isFinite(meterByPx) && meterByPx > 0;

  const points = scaled
    ? (annotation.points ?? [])
        .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
        .map((p) => ({ x: round(p.x * meterByPx), y: round(p.y * meterByPx) }))
    : null;

  return {
    id: annotation.id,
    type: annotation.type ?? null,
    label: annotation.label ?? null,
    baseMapId: annotation.baseMapId ?? null,
    listingId: annotation.listingId ?? null,
    templateId: annotation.annotationTemplateId ?? null,
    templateLabel: template?.label ?? null,
    scaled,
    points,
    bbox: getBbox(points),
    qties: getNumericQties(annotation.qties),
  };
}
