import { resolveDrawingShapeFromType } from "Features/annotations/constants/drawingShapeConfig";

import mergePolylines from "Features/geometry/utils/mergePolylines";
import getClosedByRepeatedPoint from "Features/geometry/utils/getClosedByRepeatedPoint";

import getAnnotationAnglesCount, {
  getAnnotationEndsCount,
} from "./getAnnotationAnglesCount";

// Corner and end counts the lines would have once merged (« Fusionner les
// annotations ») — same chaining as useMergeAnnotations.
//
// Returns { angles, ends }, or null when the merge would change nothing:
// fewer than 2 lines, other shapes, several base maps, a line already
// closed, or lines that do not touch.
//
// Expects resolved points (pixel x / y).
export default function getMergePreviewCounts(annotations) {
  if (!Array.isArray(annotations) || annotations.length < 2) return null;

  const isOpenLine = (a) =>
    a &&
    !a.isMesh3d &&
    !a.closeLine &&
    resolveDrawingShapeFromType(a.type) === "POLYLINE" &&
    getAnnotationAnglesCount(a) != null &&
    !getClosedByRepeatedPoint(a.points).isClosed;

  if (!annotations.every(isOpenLine)) return null;
  if (annotations.some((a) => a.baseMapId !== annotations[0].baseMapId)) {
    return null;
  }

  const groups = mergePolylines(annotations.map((a) => a.points));
  if (groups.length >= annotations.length) return null;

  let angles = 0;
  let ends = 0;
  for (const group of groups) {
    const { isClosed, points } = getClosedByRepeatedPoint(group);
    const merged = { type: "POLYLINE", points, closeLine: isClosed };
    angles += getAnnotationAnglesCount(merged) ?? 0;
    ends += getAnnotationEndsCount(merged) ?? 0;
  }

  return { angles, ends };
}
