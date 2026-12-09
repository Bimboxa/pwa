const EMPTY = [];

// Splits out the footprints of the subtraction targets hosted by another base
// map ("foreign::" annotations of useAnnotationsV2) whose own base map is in
// `hiddenBaseMapIdSet` (its annotations are not displayed in the 2D editor —
// see useHiddenForeignFootprintBaseMapIdSet). Display only: the holes and the
// quantities of the hosts come from their subtraction targets, never from
// these rows. The revolution footprints are left alone.
//
// Returns { kept, dropped }. `kept` is the input array itself when nothing is
// dropped, and the kept elements keep their reference.
//
// Pure: node-testable.
export default function filterForeignFootprintsByBaseMapDisplay(
  annotations,
  hiddenBaseMapIdSet
) {
  if (!annotations || !hiddenBaseMapIdSet?.size) {
    return { kept: annotations, dropped: EMPTY };
  }
  const kept = [];
  const dropped = [];
  for (const annotation of annotations) {
    const isHidden =
      annotation?.isForeignFootprint &&
      !annotation.isRevolutionFootprint &&
      hiddenBaseMapIdSet.has(annotation.foreignBaseMapId);
    (isHidden ? dropped : kept).push(annotation);
  }
  if (dropped.length === 0) return { kept: annotations, dropped: EMPTY };
  return { kept, dropped };
}
