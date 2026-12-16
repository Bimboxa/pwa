import { useDispatch, useSelector } from "react-redux";

import {
  selectSelectedItems,
  selectSelectedPointIds,
  setSelectedPointIds,
} from "Features/selection/selectionSlice";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import syncAutoInnerLinesService from "Features/innerLines/services/syncAutoInnerLinesService";
import unsharePointsFromMesh3d from "Features/mapEditor/services/unsharePointsFromMesh3d";

// Applies a partial update (e.g. {type:"circle"} or {offsetBottom:1.5}) to every
// selected point inside the parent annotation. Walks both the outer contour
// (annotation.points) and every cut ring (annotation.cuts[i].points), then
// writes back via a single db.annotations.update.
//
// A type change on a vertex shared with an isMesh3d annotation first drops
// the share (the annotation gets its own point, the selection follows the
// new id): the mesh projection is geometry-locked and keeps the original.
export default function useUpdateSelectedPoints() {
  const dispatch = useDispatch();
  const selectedItems = useSelector(selectSelectedItems);
  const selectedItem = selectedItems[0];
  const selectedPointIds = useSelector(selectSelectedPointIds);

  return async (partial) => {
    const annotationId = selectedItem?.nodeId || selectedItem?.id;
    if (!annotationId || !selectedPointIds?.length || !partial) return;

    // A height change may fold / flatten the 3D faces of a POLYGON: its auto
    // inner lines follow, in the same undo step.
    const changesHeight = "offsetTop" in partial || "offsetBottom" in partial;
    await withUndoGroup(async () => {
      let pointIds = selectedPointIds;
      if ("type" in partial) {
        const pointIdMap = await unsharePointsFromMesh3d({
          annotationId,
          pointIds,
        });
        if (Object.keys(pointIdMap).length) {
          pointIds = pointIds.map((id) => pointIdMap[id] ?? id);
          dispatch(setSelectedPointIds(pointIds));
        }
      }

      const annotation = await db.annotations.get(annotationId);
      if (!annotation) return;

      const idSet = new Set(pointIds);
      const remap = (pts) =>
        (pts || []).map((p) => (idSet.has(p.id) ? { ...p, ...partial } : p));

      const updates = { points: remap(annotation.points) };
      if (annotation.cuts) {
        updates.cuts = annotation.cuts.map((c) => ({
          ...c,
          points: remap(c.points),
        }));
      }
      if (annotation.innerPoints) {
        updates.innerPoints = remap(annotation.innerPoints);
      }
      if (Array.isArray(annotation.guideLines)) {
        // guideLine refs key on `pointId` (not `id`).
        updates.guideLines = annotation.guideLines.map((gl) => ({
          ...gl,
          points: (gl?.points || []).map((g) =>
            idSet.has(g.pointId) ? { ...g, ...partial } : g
          ),
        }));
      }

      await db.annotations.update(annotationId, updates);
      if (changesHeight) await syncAutoInnerLinesService({ annotationId });
    });
  };
}
