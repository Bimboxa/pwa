// Inner lines of a POLYGON (annotation.innerLines): segments joining contour
// vertices and / or interior vertices (annotation.innerPoints), which split
// the surface into faces.
//
//   innerLines: [{ id, points: [{ pointId }, { pointId }], isoHeight? }]
//
// TOPOLOGY ONLY: each pointId is the id of a ref of `annotation.points` or
// `annotation.innerPoints`; positions and heights (offsetTop / offsetBottom)
// live on those refs, never on the line.

// Ids a line may reference: the contour vertices and the inner points.
export function getInnerLineVertexIds(annotation) {
  const ids = new Set();
  for (const p of annotation?.points || []) if (p?.id) ids.add(p.id);
  for (const p of annotation?.innerPoints || []) if (p?.id) ids.add(p.id);
  return ids;
}

// The lines whose two ends still exist on the annotation. A tool re-minting
// the contour ids (clean, simplify, merge...) leaves dangling lines behind:
// they are ignored everywhere, the interior vertices keep their heights.
export function getValidInnerLines(annotation) {
  const lines = annotation?.innerLines;
  if (!Array.isArray(lines) || lines.length === 0) return [];
  const ids = getInnerLineVertexIds(annotation);
  return lines.filter((line) => {
    const a = line?.points?.[0]?.pointId;
    const b = line?.points?.[1]?.pointId;
    return a && b && a !== b && ids.has(a) && ids.has(b);
  });
}

// Inner lines with every end id passed through `mapId(oldId) -> newId`
// (duplication, paste, point fork...). A line with an unmapped end is
// dropped; `makeId` re-mints the line ids (copies of an annotation).
export function remapInnerLines(innerLines, mapId, makeId = null) {
  if (!Array.isArray(innerLines)) return innerLines;
  const out = [];
  for (const line of innerLines) {
    const a = mapId(line?.points?.[0]?.pointId);
    const b = mapId(line?.points?.[1]?.pointId);
    if (!a || !b || a === b) continue;
    out.push({
      ...line,
      ...(makeId ? { id: makeId() } : {}),
      points: [{ pointId: a }, { pointId: b }],
    });
  }
  return out;
}

// [[idA, idB], ...] — the `edges` input of partitionPolygonByInnerGraph.
export default function getInnerLineEdges(annotation) {
  return getValidInnerLines(annotation).map((line) => [
    line.points[0].pointId,
    line.points[1].pointId,
  ]);
}
