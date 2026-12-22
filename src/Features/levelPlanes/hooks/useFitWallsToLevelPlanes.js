import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import getAnnotationHeightAtPoint from "Features/annotations/utils/getAnnotationHeightAtPoint";

import useLevelPlanes from "./useLevelPlanes";
import applyWallsLevelFitService from "../services/applyWallsLevelFitService";
import computeWallsLevelFit from "../utils/computeWallsLevelFit";
import { getLevelPlaneKind } from "../utils/levelPlanePredicates";

// A vertex drawn ON the outline of a plane belongs to it: 2 cm of slack.
const OUTLINE_TOLERANCE_M = 0.02;

const ringOf = (points) =>
  (points ?? []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));

// « Caler les murs »: sets the foot of the visible walls (lines) of a base map
// (`baseMapId`, the main one by default) on its SURFACE level planes and their head under its UNDERSIDE ones (see
// computeWallsLevelFit). One-shot write, undoable: the walls keep no link to
// the planes.
// Returns fit(planeIds?) — `planeIds` restricts the planes used.
export default function useFitWallsToLevelPlanes(baseMapId) {
  const dispatch = useDispatch();

  // data

  const { baseMap, levelPlanes, walls } = useLevelPlanes(baseMapId);

  // handlers

  return async function fit(planeIds) {
    const toast = (message, isError = false) =>
      dispatch(setToaster({ message, isError }));

    const meterByPx = baseMap?.getMeterByPx?.();
    if (!meterByPx || meterByPx <= 0) {
      toast("Calage des murs : échelle du plan non définie", true);
      return;
    }

    const planes = levelPlanes
      .filter((plane) => !planeIds || planeIds.includes(plane.id))
      .map((plane) => ({
        id: plane.id,
        kind: getLevelPlaneKind(plane),
        outer: ringOf(plane.points),
        holes: (plane.cuts ?? []).map((cut) => ringOf(cut?.points)),
        annotation: plane,
      }));
    if (planes.length === 0) {
      toast("Calage des murs : aucun plan de niveau", true);
      return;
    }

    const { updates, fittedWallCount, approxWallIds } = computeWallsLevelFit({
      walls,
      planes,
      tolerancePx: OUTLINE_TOLERANCE_M / meterByPx,
      getPlaneZAt: (plane, point) => {
        const heights = getAnnotationHeightAtPoint({
          annotation: plane.annotation,
          point,
          meterByPx,
        });
        return heights ? (heights.top ?? heights.bottom) : null;
      },
    });

    // Walls that cannot follow their planes exactly (see
    // computeWallsLevelFit): said, the fix is the user's.
    const approxS =
      approxWallIds.length > 0
        ? ` — ${approxWallIds.length} à vérifier : à cheval sur un plan ou sur un changement de pente (ajoutez-y un sommet)`
        : "";

    if (fittedWallCount === 0) {
      toast(
        `Aucun mur à caler : les murs visibles sont déjà calés ou hors des plans de niveau${approxS}`
      );
      return;
    }

    const count = await applyWallsLevelFitService(updates);
    dispatch(triggerAnnotationsUpdate());
    toast(`${count === 1 ? "1 mur calé" : `${count} murs calés`}${approxS}`);
  };
}
