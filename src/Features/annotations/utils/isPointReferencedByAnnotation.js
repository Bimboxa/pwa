// True when the annotation still references the point (contour, cuts, inner
// points, guide lines, inner lines). Used to decide whether a db.points row
// became an orphan after a ring edit.
export default function isPointReferencedByAnnotation(annotation, pointId) {
  if (!annotation || !pointId) return false;
  if (annotation.points?.some((p) => p?.id === pointId)) return true;
  if (annotation.cuts?.some((c) => c?.points?.some((p) => p?.id === pointId))) {
    return true;
  }
  if (annotation.innerPoints?.some((p) => p?.id === pointId)) return true;
  if (
    annotation.guideLines?.some((g) =>
      g?.points?.some((p) => p?.id === pointId || p?.pointId === pointId)
    )
  ) {
    return true;
  }
  if (
    annotation.innerLines?.some((l) =>
      l?.points?.some((p) => p?.id === pointId || p?.pointId === pointId)
    )
  ) {
    return true;
  }
  return false;
}
