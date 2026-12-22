// Resolved annotation with some of its points at new pixel positions — the
// preview of a « Déplacer » restricted to a sub-selection (the other points
// stay in place). Every ref the transform carries is covered (same sets as
// getTransformedPointRefs).
//
// pointUpdates: Map pointId → {x, y} (pixels).
//
// Pure: node-testable.
const LINE_KEYS = [
  "guideLines",
  "isoHeightLines",
  "profileLines",
  "layoutLines",
  "heightCuts",
  "heightCutFaces",
  "innerLineFaces",
];

export default function applyPointUpdatesToAnnotation(
  annotation,
  pointUpdates
) {
  if (!annotation || !pointUpdates?.size) return annotation;

  const movePoint = (pt) => {
    const to = pointUpdates.get(pt?.id);
    return to ? { ...pt, x: to.x, y: to.y } : pt;
  };
  const moveLineRef = (ref) => {
    const to = pointUpdates.get(ref?.pointId ?? ref?.id);
    return to ? { ...ref, x: to.x, y: to.y } : ref;
  };

  const next = { ...annotation };
  if (annotation.points) next.points = annotation.points.map(movePoint);
  if (annotation.cuts) {
    next.cuts = annotation.cuts.map((cut) =>
      cut?.points ? { ...cut, points: cut.points.map(movePoint) } : cut
    );
  }
  if (annotation.innerPoints) {
    next.innerPoints = annotation.innerPoints.map(movePoint);
  }
  for (const key of LINE_KEYS) {
    if (!annotation[key]) continue;
    next[key] = annotation[key].map((line) =>
      line?.points ? { ...line, points: line.points.map(moveLineRef) } : line
    );
  }
  return next;
}
