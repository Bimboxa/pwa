import db from "App/db/db";

// Lines already drawn on a base map (the POLYLINE / POLYGON annotations of
// the scope, or without scope), as straight segments in metres from the
// image top-left corner (y down) — what the vectorized section is compared
// to, to flag its duplicates. Arcs are read as their chords.
//
// widthM / heightM: size of the base map image in metres.
// → [{a: {x, y}, b: {x, y}}]
export default async function getBaseMapExistingSegmentsService({
  baseMapId,
  scopeId,
  widthM,
  heightM,
}) {
  const [annotations, points] = await Promise.all([
    db.annotations.where("baseMapId").equals(baseMapId).toArray(),
    db.points.where("baseMapId").equals(baseMapId).toArray(),
  ]);
  // Soft-deleted points take part in no computation.
  const pointById = new Map(
    points.filter((p) => !p.deletedAt).map((p) => [p.id, p])
  );
  const resolve = (ref) => {
    const point = pointById.get(ref?.id) ?? ref;
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
    return { x: point.x * widthM, y: point.y * heightM };
  };

  const segments = [];
  const addRing = (refs, closed) => {
    const ring = (refs || []).map(resolve).filter(Boolean);
    if (ring.length < 2) return;
    const count = closed ? ring.length : ring.length - 1;
    for (let i = 0; i < count; i++) {
      segments.push({ a: ring[i], b: ring[(i + 1) % ring.length] });
    }
  };

  annotations.forEach((annotation) => {
    if (annotation.deletedAt) return;
    if (annotation.type !== "POLYLINE" && annotation.type !== "POLYGON") return;
    if (annotation.scopeId && scopeId && annotation.scopeId !== scopeId) return;
    const closed =
      annotation.type === "POLYGON" || Boolean(annotation.closeLine);
    addRing(annotation.points, closed);
    if (annotation.type === "POLYGON") {
      (annotation.cuts || []).forEach((cut) => addRing(cut?.points, true));
    }
  });
  return segments;
}
