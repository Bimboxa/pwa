import isolatePolylineSegment from "../../isolateSegment/utils/isolatePolylineSegment.js";
import { EDGE_SCOPE_MODES } from "../../meshPaint/constants/edgeScopeModes.js";

// What ONE click of the brush covers on a POLYLINE / STRIP, under the edge
// scope (mapEditor.edgeScopeMode):
// - SEGMENT: the clicked segment (an S-C-S arc is taken whole);
// - CONTINUOUS / ANNOTATION: the whole line.
//
// points: the RAW annotation.points refs; pointIdA / pointIdB: the two ends
// of the clicked segment (either order — a half of an arc is fine).
// => null (segment not found), else
//    { whole: true,  refs, closeLine }             the whole line
//    { whole: false, refs, closeLine: false,       a part of it
//      startPointId }   start of the range, for planIsolateSegment
//
// Pure: node-testable.
export default function getLineBrushRange(
  points,
  closeLine,
  pointIdA,
  pointIdB,
  edgeScopeMode
) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const n = points.length;
  const closed = Boolean(closeLine) && n >= 3;
  const count = closed ? n : n - 1;
  let index = -1;
  for (let i = 0; i < count; i++) {
    const a = points[i]?.id;
    const b = points[(i + 1) % n]?.id;
    if (
      (a === pointIdA && b === pointIdB) ||
      (a === pointIdB && b === pointIdA)
    ) {
      index = i;
      break;
    }
  }
  if (index < 0) return null;

  const whole = { whole: true, refs: points, closeLine: closed };
  if (edgeScopeMode !== EDGE_SCOPE_MODES.SEGMENT) return whole;

  const split = isolatePolylineSegment(points, index, closed);
  if (!split) return null;
  if (!split.before && !split.after) return whole;
  return {
    whole: false,
    refs: split.isolated.points,
    closeLine: false,
    startPointId: points[split.start]?.id,
  };
}
