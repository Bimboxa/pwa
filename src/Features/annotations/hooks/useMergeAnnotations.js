import { useDispatch, useSelector } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { resolveDrawingShapeFromType } from "Features/annotations/constants/drawingShapeConfig";

import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import mergePolylines from "Features/geometry/utils/mergePolylines";
import getClosedByRepeatedPoint from "Features/geometry/utils/getClosedByRepeatedPoint";
import mergePolygonAnnotationsService from "Features/annotations/services/mergePolygonAnnotationsService";

import db from "App/db/db";

export default function useMergeAnnotations() {
  const dispatch = useDispatch();
  const baseMap = useMainBaseMap();
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);

  return async (annotations, { shape } = {}) => {
    const resolvedShape =
      shape || resolveDrawingShapeFromType(annotations[0].type);
    const annotation0 = annotations[0];

    if (resolvedShape === "POLYLINE") {
      // polyline merge

      const polylinesList = annotations.map((a) => a.points);
      const groups = mergePolylines(polylinesList);

      // A chain looping back to its start ([A, B, C, D, A]) becomes a closed
      // line: the duplicated closing point is dropped and closeLine is set.
      const getGroupUpdates = (group) => {
        const { isClosed, points } = getClosedByRepeatedPoint(group);
        return {
          points,
          ...(isClosed ? { closeLine: true } : {}),
          ...(activeLayerId ? { layerId: activeLayerId } : {}),
        };
      };

      const otherAnnotations = annotations.slice(1);
      const idsToDelete = otherAnnotations
        .filter((_, i) => i >= groups.length - 1)
        .map((a) => a.id);

      await db.transaction("rw", db.annotations, async () => {
        await db.annotations.update(annotation0.id, getGroupUpdates(groups[0]));
        for (let i = 0; i < otherAnnotations.length; i++) {
          if (i < groups.length - 1) {
            await db.annotations.update(
              otherAnnotations[i].id,
              getGroupUpdates(groups[i + 1])
            );
          }
        }
        if (idsToDelete.length > 0) {
          await db.annotations.bulkDelete(idsToDelete);
        }
      });

      dispatch(triggerAnnotationsUpdate());
      return;
    } else if (resolvedShape === "POLYGON") {
      const result = await mergePolygonAnnotationsService(annotations, {
        baseMap,
        activeLayerId,
        winnerIndex: 0,
        dilationSchedule: [2, 6, 20],
      });

      if (!result.merged) {
        console.warn("Merge failed: polygons are too far apart to merge.");
        return;
      }
    }

    dispatch(triggerAnnotationsUpdate());
  };
}
