import { useSelector } from "react-redux";

import { selectSelectedItem } from "Features/selection/selectionSlice";

import commitInnerLineService from "Features/innerLines/services/commitInnerLineService";

// Commits a drawn polyline (pixel space, snap metadata included) as inner
// lines of the currently selected POLYGON. `tolerance` (pixels): distance
// under which a click counts as ON a vertex / an edge. The selection is left
// as is, so the next stroke still snaps on the polygon's own vertices.
export default function useHandleCommitInnerLine() {
  const selectedItem = useSelector(selectSelectedItem);

  return async (pixelPts, { tolerance } = {}) => {
    const annotationId = selectedItem?.nodeId || selectedItem?.id;
    if (!annotationId) return;
    await commitInnerLineService({
      annotationId,
      drawnPoints: pixelPts,
      tolerance,
    });
  };
}
