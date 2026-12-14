import { EDGE_SCOPE_MODES } from "../../meshPaint/constants/edgeScopeModes.js";
import {
  HOST_PART_SOURCE_CUT,
  HOST_PART_SOURCE_INNER_LINE,
} from "../constants/hostPartConstants.js";

// Segments ONE click on a segment of a flat POLYGON covers under the edge
// scope (mapEditor.edgeScopeMode, ToggleEdgeScope) — the 2D reading of the
// scope of the 3D brushes:
// - SEGMENT: the clicked segment;
// - CONTINUOUS: the edges that continue it — the whole outer contour, the
//   whole opening (same cut), or the inner lines chained to it end to end;
// - ANNOTATION: every segment of the host.
//
// segments: getPolygonSegments(model); clickedKey: key of the clicked one.
// => segments, the clicked one FIRST ([] when it is not one of them).
//
// Pure: node-testable, relative imports only.
export default function getHostPartScopeSegments(
  segments,
  clickedKey,
  edgeScopeMode
) {
  const list = segments ?? [];
  const clicked = list.find((segment) => segment.key === clickedKey);
  if (!clicked) return [];
  const others = (keep) => [
    clicked,
    ...list.filter((segment) => segment !== clicked && keep(segment)),
  ];
  if (edgeScopeMode === EDGE_SCOPE_MODES.ANNOTATION) return others(() => true);
  if (edgeScopeMode !== EDGE_SCOPE_MODES.CONTINUOUS) return [clicked];

  if (clicked.source === HOST_PART_SOURCE_CUT) {
    return others(
      (segment) =>
        segment.source === HOST_PART_SOURCE_CUT &&
        segment.cutIndex === clicked.cutIndex
    );
  }
  if (clicked.source !== HOST_PART_SOURCE_INNER_LINE)
    return others((segment) => segment.source === clicked.source);

  // inner lines: the ones connected to the clicked one through shared ends
  const lines = list.filter(
    (segment) => segment.source === HOST_PART_SOURCE_INNER_LINE
  );
  const reached = new Set([clicked]);
  const pointIds = new Set([clicked.startPointId, clicked.endPointId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const line of lines) {
      if (reached.has(line)) continue;
      if (pointIds.has(line.startPointId) || pointIds.has(line.endPointId)) {
        reached.add(line);
        pointIds.add(line.startPointId);
        pointIds.add(line.endPointId);
        grew = true;
      }
    }
  }
  return others((segment) => reached.has(segment));
}
