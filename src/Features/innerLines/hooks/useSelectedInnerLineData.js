import { useSelector } from "react-redux";

import { selectSelectedItem } from "Features/selection/selectionSlice";

import useSelectedAnnotation from "Features/annotations/hooks/useSelectedAnnotation";

import { getValidInnerLines } from "../utils/getInnerLineEdges";
import { parseInnerLinePartId } from "../utils/innerLinePartIds";

// The sub-selected inner line of the selected annotation: the line and its
// two end points (resolved refs of the contour / inner points, heights
// included). `line` is null when no inner line is sub-selected.
export default function useSelectedInnerLineData() {
  const annotation = useSelectedAnnotation();
  const selectedItem = useSelector(selectSelectedItem);

  const lineId = parseInnerLinePartId(selectedItem?.partId);
  const line = lineId
    ? getValidInnerLines(annotation).find((l) => l.id === lineId)
    : null;
  if (!line) return { annotation, line: null, pointA: null, pointB: null };

  const refs = [
    ...(annotation.points || []),
    ...(annotation.innerPoints || []),
  ];
  const find = (id) => refs.find((ref) => ref?.id === id) ?? null;
  return {
    annotation,
    line,
    pointA: find(line.points[0].pointId),
    pointB: find(line.points[1].pointId),
  };
}
