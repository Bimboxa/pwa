import commitPointsOffsetsService from "./commitPointsOffsetsService";

// Writes one per-point offset (`offsetTop` | `offsetBottom`, meters) on every
// ref of `pointId` inside the annotation — single-point form of
// commitPointsOffsetsService. Returns true when something was written.
export default async function commitPointOffsetService({
  annotationId,
  pointId,
  field,
  value,
}) {
  if (!annotationId || !pointId) return false;
  if (field !== "offsetTop" && field !== "offsetBottom") return false;
  return commitPointsOffsetsService({
    annotationId,
    offsetsByPointId: { [pointId]: { [field]: value } },
  });
}
