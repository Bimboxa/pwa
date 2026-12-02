// Vertices of a RAW annotation row (db.annotations) used for the offset zone
// membership test, in the space given by `size` (pixels of the base map image;
// {width: 1, height: 1} keeps the normalized storage space).
//
// - contour types (POLYGON, POLYLINE, STRIP, COTE, RULER…): `points` id refs;
// - single point types (MARKER, POINT, DISC, DETAIL…): `point` id ref;
// - bbox types (RECTANGLE, IMAGE, OBJECT_3D, BLOCK_INSTANCE): the 4 corners
//   of the normalized inline `bbox`, rotation applied in pixel space;
// - LABEL / FREE_TEXT: the inline `targetPoint` (else `labelPoint`).
import getRectangleCorners from "Features/rectangles/utils/getRectangleCorners";

const isFinitePt = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

function resolveRef(ref, pointsIndex, size) {
  if (!ref) return null;
  const row = ref.id ? pointsIndex?.[ref.id] : null;
  const source = isFinitePt(row) ? row : isFinitePt(ref) ? ref : null;
  if (!source) return null;
  const point = { x: source.x * size.width, y: source.y * size.height };
  if (ref.type) point.type = ref.type;
  return point;
}

/** Resolves a list of point refs ({id, type?}) — unknown ids are dropped. */
export function resolveRefs(refs, pointsIndex, size = { width: 1, height: 1 }) {
  return (refs ?? [])
    .map((ref) => resolveRef(ref, pointsIndex, size))
    .filter(Boolean);
}

/** Ids of the db.points rows the membership test of this row needs. */
export function getMembershipPointIds(annotation) {
  const ids = [];
  (annotation?.points ?? []).forEach((ref) => ref?.id && ids.push(ref.id));
  if (annotation?.point?.id) ids.push(annotation.point.id);
  (annotation?.cuts ?? []).forEach((cut) =>
    (cut?.points ?? []).forEach((ref) => ref?.id && ids.push(ref.id))
  );
  return ids;
}

export default function getAnnotationMembershipVertices(
  annotation,
  pointsIndex,
  size = { width: 1, height: 1 }
) {
  if (!annotation) return [];

  if (annotation.points?.length) {
    return resolveRefs(annotation.points, pointsIndex, size);
  }

  if (annotation.point) {
    const point = resolveRef(annotation.point, pointsIndex, size);
    return point ? [point] : [];
  }

  const bbox = annotation.bbox;
  if (bbox && Number.isFinite(bbox.x) && Number.isFinite(bbox.width)) {
    const corners = getRectangleCorners({
      bbox: {
        x: bbox.x * size.width,
        y: bbox.y * size.height,
        width: bbox.width * size.width,
        height: bbox.height * size.height,
      },
      rotation: annotation.rotation,
    });
    if (corners) return corners;
  }

  const anchor = isFinitePt(annotation.targetPoint)
    ? annotation.targetPoint
    : isFinitePt(annotation.labelPoint)
      ? annotation.labelPoint
      : null;
  if (anchor) {
    return [{ x: anchor.x * size.width, y: anchor.y * size.height }];
  }

  return [];
}
