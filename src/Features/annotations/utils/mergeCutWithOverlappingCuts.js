import polygonClipping from "polygon-clipping";

import { multiPolygonArea } from "../../geometry/utils/polygonsIntersectionArea.js";
import { cutToMultiPolygon } from "../../duplicatesDetection/utils/cutRings.js";
import mergeCutRings from "../../duplicatesDetection/utils/mergeCutRings.js";

// PURE merge of a NEW cut (opening) with the cuts of its host it bites into:
// two holes sharing an area are stored as ONE hole, their union — stacked
// cuts come off the surface twice and render as an even-odd patchwork.
//
// `cuts` are the host's existing cuts and `newCut` the drawn one, all with
// resolved pixel points `{ id, x, y, type }`.
//
// Returns null when the new cut is to be appended as it is:
//   - it overlaps no existing cut (cuts sharing only a side are neighbours),
//   - an overlapped cut is locked (`isLockedCut(cut, index)`: driven by
//     something else) or holds a point without coordinates,
//   - the union is not ONE ring without a hole (mergeCutRings → null).
// Otherwise `{ points, absorbedIndexes }`: the merged ring as open typed
// points (a vertex without `id` is a new one, the caller mints it) and the
// indexes, in `cuts`, of the cuts it replaces.
//
// `collapseArcs`: see mergeCutRings.

const DEFAULT_MIN_OVERLAP_AREA = 1; // px²

function hasOnlyFinitePoints(cut) {
  return (cut?.points ?? []).every(
    (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
  );
}

export default function mergeCutWithOverlappingCuts({
  cuts,
  newCut,
  isLockedCut,
  collapseArcs,
  minOverlapArea = DEFAULT_MIN_OVERLAP_AREA,
}) {
  if (!cuts?.length || !hasOnlyFinitePoints(newCut)) return null;
  const newMultiPolygon = cutToMultiPolygon(newCut);
  if (!newMultiPolygon) return null;

  const absorbedIndexes = [];
  for (let index = 0; index < cuts.length; index += 1) {
    const cut = cuts[index];
    const multiPolygon = cutToMultiPolygon(cut);
    if (!multiPolygon) continue;
    let overlapArea = 0;
    try {
      overlapArea = multiPolygonArea(
        polygonClipping.intersection(newMultiPolygon, multiPolygon)
      );
    } catch {
      overlapArea = 0;
    }
    if (overlapArea < minOverlapArea) continue;
    if (!hasOnlyFinitePoints(cut) || isLockedCut?.(cut, index)) return null;
    absorbedIndexes.push(index);
  }
  if (!absorbedIndexes.length) return null;

  // existing cuts first: a vertex shared by position keeps the existing point
  const merged = mergeCutRings(
    [...absorbedIndexes.map((index) => cuts[index]), newCut],
    { collapseArcs }
  );
  if (!merged) return null;

  return { points: merged.points, absorbedIndexes };
}
