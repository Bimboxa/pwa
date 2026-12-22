// Points of ONE annotation designated by its sub-selection — the selected
// vertices, both ends of the selected segments, every point of a selected
// opening — or null when the sub-selection is empty, foreign to the
// annotation, or covers its whole outline (contour + openings: a
// double-click selects every segment, the annotation is then moved whole).
//
// « Déplacer » carries these points only: the rest of the annotation stays
// in place (see useAnnotationTransformTool).
//
// Part ids (NodePolylineStatic / NodeStripStatic encoding):
//   "{annotationId}::SEG::{segIdx}"               contour segment
//   "{annotationId}::CUT_SEG::{cutIdx}::{segIdx}" segment of an opening
//   "{annotationId}::CUT::{cutIdx}"               whole opening
// Any other part (label, height cut, hole edge…) designates no point.
//
// annotation: resolved or stored (only the point ids are read).
// selectedItem: selection.selectedItems[0] ({pointId, partId}).
//
// Pure: node-testable.
export default function getSubSelectionPointIds({
  annotation,
  selectedItem,
  selectedPointIds,
  selectedPartIds,
}) {
  if (!annotation?.id) return null;

  const contour = annotation.points ?? [];
  const cuts = annotation.cuts ?? [];
  const isClosed =
    annotation.type === "POLYGON" || annotation.closeLine === true;

  // Points a sub-selection may designate: every ref the transform carries
  // would do, but only the outline is selectable by segment — the other refs
  // (inner points, guide lines…) come from the selected vertices.
  const outlineIds = new Set();
  for (const pt of contour) if (pt?.id != null) outlineIds.add(pt.id);
  for (const cut of cuts) {
    for (const pt of cut?.points ?? [])
      if (pt?.id != null) outlineIds.add(pt.id);
  }
  const ownIds = new Set(outlineIds);
  for (const pt of annotation.innerPoints ?? []) {
    if (pt?.id != null) ownIds.add(pt.id);
  }

  const picked = new Set();
  const pick = (pt) => {
    if (pt?.id != null) picked.add(pt.id);
  };
  const pickSegment = (ring, segIdx, closed) => {
    const n = ring.length;
    if (!Number.isInteger(segIdx) || segIdx < 0 || segIdx >= n) return;
    if (!closed && segIdx >= n - 1) return;
    pick(ring[segIdx]);
    pick(ring[(segIdx + 1) % n]);
  };

  const pointIds = [...(selectedPointIds ?? [])];
  if (selectedItem?.pointId != null) pointIds.push(selectedItem.pointId);
  for (const id of pointIds) if (ownIds.has(id)) picked.add(id);

  const partIds = [...(selectedPartIds ?? [])];
  if (selectedItem?.partId != null) partIds.push(selectedItem.partId);
  for (const partId of partIds) {
    if (typeof partId !== "string") continue;
    const [annotationId, partType, a, b] = partId.split("::");
    if (annotationId !== annotation.id) continue;
    if (partType === "SEG") {
      pickSegment(contour, Number(a), isClosed);
    } else if (partType === "CUT_SEG") {
      pickSegment(cuts[Number(a)]?.points ?? [], Number(b), true);
    } else if (partType === "CUT") {
      for (const pt of cuts[Number(a)]?.points ?? []) pick(pt);
    }
  }

  if (!picked.size) return null;
  const coversOutline = [...outlineIds].every((id) => picked.has(id));
  if (coversOutline) return null;
  return [...picked];
}
