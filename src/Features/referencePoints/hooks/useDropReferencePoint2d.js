import { useDispatch } from "react-redux";

import setBaseMapPositionService from "../services/setBaseMapPositionService";
import updateReferencePointService from "../services/updateReferencePointService";
import getReferencePointDropPatch from "../utils/getReferencePointDropPatch";
import getReferencePointWorldFromBaseMapPx from "../utils/getReferencePointWorldFromBaseMapPx";

import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";

// Drop of a reference point mark dragged in the 2D editor of `baseMap`:
// async (point, fromPx, toPx) => "REFERENCE_POINT" | "BASE_MAP" | null, both
// px in the pixel frame of the base map's annotations.
// - point free (`positionLocked` off): the POINT moves by the drag, parallel
//   to the plane of the base map;
// - point locked: the point stays, the BASE MAP is translated so that the
//   drop spot of the plan lies under the point.
export default function useDropReferencePoint2d(baseMap) {
  const dispatch = useDispatch();

  return async function dropReferencePoint2d(point, fromPx, toPx) {
    if (!point || !baseMap?.id) return null;
    const patch = getReferencePointDropPatch({
      point,
      fromWorld: getReferencePointWorldFromBaseMapPx(fromPx, baseMap),
      toWorld: getReferencePointWorldFromBaseMapPx(toPx, baseMap),
      baseMapPosition: getBaseMapTransform(baseMap).position,
    });
    if (!patch) return null;
    try {
      if (patch.target === "BASE_MAP") {
        await setBaseMapPositionService({
          baseMapId: baseMap.id,
          position: patch.position,
          dispatch,
        });
      } else {
        await updateReferencePointService(point.id, patch.position);
      }
      return patch.target;
    } catch (error) {
      console.error("[referencePoints] drop failed", error);
      return null;
    }
  };
}
