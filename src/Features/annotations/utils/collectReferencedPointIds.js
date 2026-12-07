// Collect every db.points id referenced by a set of annotations, across every
// id-bearing field the resolve pipeline reads (resolvePoints / resolveCuts /
// resolveGuideLine). Kept in one place so the read path (useAnnotationsV2,
// which fetches only referenced points) and the purge path
// (purgeDeletedAnnotationsService, which deletes unreferenced "orphan" points)
// share the exact same definition of "referenced" — a divergence would let the
// purge delete a point the renderer still needs.
//
// Fields carrying point ids:
//   - annotation.point.id                    (POINT / MARKER / revolution axis)
//   - annotation.points[].id                 (POLYLINE / POLYGON / STRIP / ...)
//   - annotation.innerPoints[].id            (POLYGON Steiner points)
//   - annotation.cuts[].points[].id          (holes)
//   - annotation.guideLines[].points[].pointId (slope guide lines — note key)
//   - annotation.isoHeightLines[].points[].pointId (contour lines — note key)
//   - annotation.profileLines[].points[].pointId (shell profiles — note key)
//   - annotation.layoutLines[].points[].pointId (layout lines — note key)
//   - annotation.heightCuts[].points[].pointId (height cut traces — note key)
//   - annotation.heightCutFaces[].points[].pointId (seed of a height face)
//   - annotation.innerLineFaces[].points[].pointId (seed of an inner zone)
export default function collectReferencedPointIds(annotations, target) {
  const ids = target instanceof Set ? target : new Set();
  if (!Array.isArray(annotations)) return ids;
  for (const a of annotations) {
    if (!a) continue;
    if (a.point?.id) ids.add(a.point.id);
    if (Array.isArray(a.points))
      for (const p of a.points) if (p?.id) ids.add(p.id);
    if (Array.isArray(a.innerPoints))
      for (const p of a.innerPoints) if (p?.id) ids.add(p.id);
    if (Array.isArray(a.cuts))
      for (const c of a.cuts)
        if (Array.isArray(c?.points))
          for (const p of c.points) if (p?.id) ids.add(p.id);
    if (Array.isArray(a.guideLines))
      for (const g of a.guideLines)
        if (Array.isArray(g?.points))
          for (const ref of g.points) if (ref?.pointId) ids.add(ref.pointId);
    if (Array.isArray(a.isoHeightLines))
      for (const l of a.isoHeightLines)
        if (Array.isArray(l?.points))
          for (const ref of l.points) if (ref?.pointId) ids.add(ref.pointId);
    if (Array.isArray(a.profileLines))
      for (const l of a.profileLines)
        if (Array.isArray(l?.points))
          for (const ref of l.points) if (ref?.pointId) ids.add(ref.pointId);
    if (Array.isArray(a.layoutLines))
      for (const l of a.layoutLines)
        if (Array.isArray(l?.points))
          for (const ref of l.points) if (ref?.pointId) ids.add(ref.pointId);
    if (Array.isArray(a.heightCuts))
      for (const l of a.heightCuts)
        if (Array.isArray(l?.points))
          for (const ref of l.points) if (ref?.pointId) ids.add(ref.pointId);
    if (Array.isArray(a.heightCutFaces))
      for (const l of a.heightCutFaces)
        if (Array.isArray(l?.points))
          for (const ref of l.points) if (ref?.pointId) ids.add(ref.pointId);
    if (Array.isArray(a.innerLineFaces))
      for (const l of a.innerLineFaces)
        if (Array.isArray(l?.points))
          for (const ref of l.points) if (ref?.pointId) ids.add(ref.pointId);
  }
  return ids;
}
