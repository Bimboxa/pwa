import { useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";

import { clearSubSelection } from "Features/threedEditor/threedEditorSlice";
import {
  selectSelectedItem,
  selectSelectedPointIds,
  setSelectedPointIds,
  setSubSelection,
} from "Features/selection/selectionSlice";

import {
  INNER_LINE_PART_TYPE,
  getInnerLinePartId,
} from "Features/innerLines/utils/innerLinePartIds";

// Mirrors the 3D vertex / edge sub-selection (threedEditor.subSelection) into
// the selection slice, so the properties panel opens on it like in 2D:
//   - sub-selected vertices → `selectedPointIds` (points panel: heights);
//   - ONE sub-selected edge → `partId` of the selected item: the contour
//     segment (`::SEG::idx`) or the inner line (`::INNER_LINE::id`).
// Only what this hook wrote is ever cleared (a face part selected on the
// annotation is left alone). The other way round, leaving the panel (its
// back arrow clears the points / the part) drops the 3D sub-selection.
//
// `getAnnotationSource(annotationId)`: the resolved annotation of the scene.
export default function useSubSelectionPanelMirror({
  enabled,
  getAnnotationSource,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  const key = useSelector((s) => {
    const sub = s.threedEditor.subSelection;
    if (!sub?.annotationId || !sub.items?.length) return null;
    return `${sub.annotationId}#${sub.items
      .map((item) => `${item.kind}:${item.pointIds.join(",")}`)
      .join(";")}`;
  });
  const selectedPointIds = useSelector(selectSelectedPointIds);
  const selectedPartId = useSelector(selectSelectedItem)?.partId ?? null;

  const getSourceRef = useRef(getAnnotationSource);
  getSourceRef.current = getAnnotationSource;
  // What the last forward sync wrote: { pointIds: string, partId }.
  const mirroredRef = useRef({ pointIds: "", partId: null });

  // 3D sub-selection → selection slice.
  useEffect(() => {
    if (!enabled) return;
    const state = store.getState();
    const sub = state.threedEditor.subSelection;
    const items = key ? sub.items : [];
    const vertexIds = items
      .filter((item) => item.kind === "VERTEX")
      .flatMap((item) => item.pointIds);
    const edges = items.filter((item) => item.kind === "EDGE");

    let partId = null;
    let partType = null;
    if (vertexIds.length === 0 && edges.length === 1) {
      const [a, b] = edges[0].pointIds;
      if (edges[0].innerLineId) {
        partId = getInnerLinePartId(sub.annotationId, edges[0].innerLineId);
        partType = INNER_LINE_PART_TYPE;
      } else {
        const points = getSourceRef.current?.(sub.annotationId)?.points || [];
        const n = points.length;
        const idx = points.findIndex((p, i) => {
          const next = points[(i + 1) % n];
          return (
            (p?.id === a && next?.id === b) || (p?.id === b && next?.id === a)
          );
        });
        if (idx >= 0) {
          partId = `${sub.annotationId}::SEG::${idx}`;
          partType = "SEG";
        }
      }
    }

    const prev = mirroredRef.current;
    const nextPointIds = vertexIds.join(",");
    const current = state.selection;
    const currentPartId = current.selectedItems[0]?.partId ?? null;
    mirroredRef.current = { pointIds: nextPointIds, partId };

    if (nextPointIds !== prev.pointIds) {
      const stillOurs =
        (current.selectedPointIds || []).join(",") === prev.pointIds;
      if (nextPointIds || stillOurs) dispatch(setSelectedPointIds(vertexIds));
    }
    if (partId !== prev.partId) {
      // Never drop a part this hook did not write (a face of the annotation).
      if (partId || currentPartId === prev.partId) {
        dispatch(setSubSelection({ partId, partType }));
      }
    }
  }, [enabled, key, dispatch, store]);

  // Selection slice → 3D sub-selection: the panel was left.
  useEffect(() => {
    if (!enabled) return;
    const mirrored = mirroredRef.current;
    const pointsLeft =
      mirrored.pointIds && (selectedPointIds || []).length === 0;
    const partLeft = mirrored.partId && selectedPartId !== mirrored.partId;
    if (!pointsLeft && !partLeft) return;
    mirroredRef.current = { pointIds: "", partId: null };
    dispatch(clearSubSelection());
  }, [enabled, selectedPointIds, selectedPartId, dispatch]);
}
