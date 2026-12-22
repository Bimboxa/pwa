import { useDispatch } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import reflowOpeningsForHost from "Features/mapEditor/services/reflowOpeningsForHostService";

import { withUndoGroup } from "App/db/undoManager";

import useLevelPlanes from "./useLevelPlanes";
import applyWallsLevelFitService from "../services/applyWallsLevelFitService";
import expandWallsWithSlopeBreaks from "../utils/computeWallSlopeBreaks";
import computeWallsLevelFit from "../utils/computeWallsLevelFit";
import getLevelPlaneZAtPoint from "../utils/getLevelPlaneZAtPoint";
import { getLevelPlaneKind } from "../utils/levelPlanePredicates";

// A vertex drawn ON the outline of a plane belongs to it: 2 cm of slack.
const OUTLINE_TOLERANCE_M = 0.02;

const isXY = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

const ringOf = (points) => (points ?? []).filter(isXY);

// Lines of a RESOLVED plane the walls need a vertex on (px): its outline and
// its holes (a wall enters / leaves the plane, or passes to the next one) and
// the segments of its inner lines (slope breaks of a faceted plane — none on
// a plane with a guide line: a single ramp, see getLevelPlaneZAtPoint).
function getBreakSegments(plane) {
  const segments = [];
  const rings = [plane.points, ...(plane.cuts ?? []).map((cut) => cut?.points)];
  for (const ring of rings) {
    const points = ringOf(ring);
    if (points.length < 3) continue;
    points.forEach((a, i) =>
      segments.push({ a, b: points[(i + 1) % points.length] })
    );
  }

  const hasRamp = (plane.guideLines ?? []).some(
    (g) => g?.points?.length >= 2 && g?.slopePct && !g?.isStairs
  );
  if (hasRamp) return segments;
  const pointsById = new Map();
  for (const p of [...(plane.innerPoints ?? []), ...(plane.points ?? [])]) {
    if (p?.id && isXY(p)) pointsById.set(p.id, p);
  }
  for (const line of plane.innerLines ?? []) {
    const points = (line?.points ?? [])
      .map((ref) => pointsById.get(ref?.pointId ?? ref?.id))
      .filter(Boolean);
    for (let i = 0; i + 1 < points.length; i++) {
      segments.push({ a: points[i], b: points[i + 1] });
    }
  }
  return segments;
}

// « Caler les murs »: sets the foot of the visible walls (lines and strips)
// of a base map (`baseMapId`, the main one by default) on its SURFACE level
// planes and their head under its UNDERSIDE ones (see computeWallsLevelFit).
// A plane split by inner lines (ridge…) is sampled facet by facet
// (getLevelPlaneZAtPoint). The walls get a vertex wherever the planes change
// along them (computeWallSlopeBreaks: outlines, inner lines) and are CUT where
// the height steps from a plane to the next one, each piece at its height.
// One-shot write, undoable: the walls keep no link to
// the planes.
// Returns fit(planeIds?) — `planeIds` restricts the planes used.
export default function useFitWallsToLevelPlanes(baseMapId) {
  const dispatch = useDispatch();

  // data

  const { baseMap, levelPlanes, walls } = useLevelPlanes(baseMapId);
  const createAnnotation = useCreateAnnotation();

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
        breakSegments: getBreakSegments(plane),
        annotation: plane,
      }));
    if (planes.length === 0) {
      toast("Calage des murs : aucun plan de niveau", true);
      return;
    }

    const tolerancePx = OUTLINE_TOLERANCE_M / meterByPx;
    // vertices added (in memory) where the planes change along the walls,
    // then the fit on those walls
    const expanded = expandWallsWithSlopeBreaks({ walls, planes, tolerancePx });
    const { updates, fittedWallCount, approxWallIds } = computeWallsLevelFit({
      walls: expanded.walls,
      planes,
      tolerancePx,
      getPlaneZAt: (plane, point) =>
        getLevelPlaneZAtPoint({
          plane: plane.annotation,
          point,
          meterByPx,
          tolerancePx,
        }),
    });

    // Walls that cannot follow their planes exactly (see
    // computeWallsLevelFit): said, the fix is the user's.
    const approxS =
      approxWallIds.length > 0
        ? ` — ${approxWallIds.length} à vérifier : un segment (arc…) ne suit pas son plan`
        : "";

    if (fittedWallCount === 0) {
      toast(
        `Aucun mur à caler : les murs visibles sont déjà calés ou hors des plans de niveau${approxS}`
      );
      return;
    }

    // the added vertices go on the point of the plane lying there, if any
    const writes = updates.map(({ wallId, closed, pieces }) => {
      const sharedIdByTempId = new Map(
        (expanded.insertionsByWallId[wallId] ?? []).map((insertion) => [
          insertion.tempId,
          insertion.sharedId,
        ])
      );
      return {
        wallId,
        closed,
        pieces: pieces.map((piece) =>
          piece.map((vertex) =>
            vertex.inserted
              ? { ...vertex, sharedId: sharedIdByTempId.get(vertex.id) ?? null }
              : vertex
          )
        ),
      };
    });

    const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
    // one undo step: the walls, their new points and the pieces cut off
    const written = await withUndoGroup(async () => {
      const result = await applyWallsLevelFitService(writes, { imageSize });
      for (const annotation of result.newAnnotations) {
        await createAnnotation(annotation);
      }
      return result;
    });
    dispatch(triggerAnnotationsUpdate());

    // openings hosted on a wall that got new vertices / was cut re-anchor
    const hostIds = [
      ...written.touchedWallIds,
      ...written.newAnnotations.map((annotation) => annotation.id),
    ];
    if (hostIds.length > 0 && baseMap?.projectId) {
      try {
        await reflowOpeningsForHost({
          hostIds,
          projectId: baseMap.projectId,
          imageSize,
          meterByPx,
        });
      } catch (e) {
        console.error("[openings] reflow failed", e);
      }
    }

    const { count, insertedCount, splitCount, skippedWallIds } = written;
    const details = [
      splitCount > 0 &&
        (splitCount === 1 ? "1 coupe" : `${splitCount} coupes`) +
          " aux changements de niveau",
      insertedCount > 0 &&
        (insertedCount === 1
          ? "1 sommet ajouté"
          : `${insertedCount} sommets ajoutés`),
    ].filter(Boolean);
    const detailsS = details.length > 0 ? ` (${details.join(", ")})` : "";
    const skippedS =
      skippedWallIds.length > 0
        ? ` — ${skippedWallIds.length} non coupé(s) : mur avec profil`
        : "";
    toast(
      `${count === 1 ? "1 mur calé" : `${count} murs calés`}${detailsS}${skippedS}${approxS}`
    );
  };
}
