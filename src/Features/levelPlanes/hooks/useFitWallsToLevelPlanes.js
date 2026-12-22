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

// « Caler les murs »: sets the foot of the visible walls of the main base map
// on its SURFACE level planes and their head under its UNDERSIDE ones (see
// computeWallsLevelFit). One-shot write, undoable: the walls keep no link to
// the planes.
// Returns fit(planeIds?) — `planeIds` restricts the planes used.
export default function useFitWallsToLevelPlanes() {
  const dispatch = useDispatch();

  // data

  const { baseMap, levelPlanes, walls } = useLevelPlanes();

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

    const { updates, fittedWallCount } = computeWallsLevelFit({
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

    if (fittedWallCount === 0) {
      toast(
        "Aucun mur à caler : les murs visibles sont déjà calés ou hors des plans de niveau"
      );
      return;
    }

    const count = await applyWallsLevelFitService(updates);
    dispatch(triggerAnnotationsUpdate());
    toast(count === 1 ? "1 mur calé" : `${count} murs calés`);
  };
}
