import { useDispatch } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";
import { setSubSelection } from "Features/selection/selectionSlice";

import { nanoid } from "@reduxjs/toolkit";

import useUpdateAnnotation from "./useUpdateAnnotation";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import buildIsoSlopeGuideLines from "Features/annotations/utils/buildIsoSlopeGuideLines";
import getPolygonMainAxisPolyline from "Features/geometry/utils/getPolygonMainAxisPolyline";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

const DEFAULT_SLOPE_PCT = 10;

// "Ajouter une pente": appends a guide line running along the main axis of
// the selected POLYGON (longest median of a rectangle, skeleton-like line
// otherwise — see getPolygonMainAxisPolyline) with a default 10 % slope, then
// sub-selects it so the toolbar switches to the guide line row.
// Same storage as the manual ADD_GUIDE_LINE tool: normalized points in
// db.points, `guideLines: [{ points: [{pointId, type}], slopePct }]`.
//
// Polygon with isoHeight edges (isoHeight contour segments and / or isoHeight
// inner lines): the command REPLACES the guide lines by one slope line per
// stretch between two iso edges, each hanging on its iso edges (`isoStart` /
// `isoEnd`) — its slope then follows the iso heights at resolve time (see
// buildIsoSlopeGuideLines / resolveIsoDrivenGuideLines).
// `selectedAnnotation`: the resolved selected annotation (the caller holds it —
// commandsToolbar ctx — so this hook does not re-resolve the selection).
export default function useAddSlopeGuideLine(selectedAnnotation) {
  const dispatch = useDispatch();

  const baseMap = useMainBaseMap();
  const updateAnnotation = useUpdateAnnotation();

  return async () => {
    if (!selectedAnnotation?.id || selectedAnnotation.type !== "POLYGON")
      return;

    const toastError = (message) =>
      dispatch(setToaster({ message, isError: true }));

    const imageSize = baseMap?.image?.imageSize;
    if (!imageSize?.width || !imageSize?.height) {
      toastError("Ajouter une pente : taille de l'image indisponible");
      return;
    }

    // Read the raw record: its guideLines hold point refs, never the resolved
    // x/y of the React-side annotation, and its refs hold the STORED heights
    // (the resolved offsetTop may come from an existing ramp).
    const rawAnnotation = await db.annotations.get(selectedAnnotation.id);
    if (!rawAnnotation) return;
    const prevGuideLines = Array.isArray(rawAnnotation.guideLines)
      ? rawAnnotation.guideLines
      : [];

    const toPointRow = (p) => ({
      id: nanoid(),
      x: p.x / imageSize.width,
      y: p.y / imageSize.height,
      projectId: rawAnnotation.projectId,
      baseMapId: rawAnnotation.baseMapId,
      listingId: rawAnnotation.listingId,
    });
    // Keep the S-C-S arc control points ("circle") so the guide line renders
    // as arcs, like a hand-drawn guide line.
    const toRefs = (rows, axis) =>
      rows.map((row, i) => ({
        pointId: row.id,
        type: axis[i]?.type === "circle" ? "circle" : "square",
      }));

    // --- isoHeight edges: one slope line per stretch, replacing the lines ---
    const storedTop = new Map();
    for (const ref of [
      ...(rawAnnotation.points || []),
      ...(rawAnnotation.innerPoints || []),
    ]) {
      if (ref?.id) storedTop.set(ref.id, Number(ref.offsetTop) || 0);
    }
    const withStoredTop = (pts) =>
      (pts || []).map((p) => ({ ...p, offsetTop: storedTop.get(p?.id) ?? 0 }));
    const isoLines = buildIsoSlopeGuideLines({
      points: withStoredTop(selectedAnnotation.points),
      cuts: selectedAnnotation.cuts,
      innerPoints: withStoredTop(selectedAnnotation.innerPoints),
      innerLines: rawAnnotation.innerLines,
      isoHeightSegmentsIdx: selectedAnnotation.isoHeightSegmentsIdx,
      meterByPx: baseMap?.meterByPx,
      defaultSlopePct: DEFAULT_SLOPE_PCT,
    });
    if (isoLines) {
      if (isoLines.length === 0) {
        toastError(
          "Ajouter une pente : aucune ligne de pente ne rejoint les courbes de niveau"
        );
        return;
      }
      const isoPointRows = [];
      const guideLines = isoLines.map((line) => {
        const rows = line.axis.map(toPointRow);
        isoPointRows.push(...rows);
        return {
          points: toRefs(rows, line.axis),
          slopePct: line.slopePct,
          isoStart: line.isoStart,
          ...(line.isoEnd ? { isoEnd: line.isoEnd } : {}),
        };
      });
      const prevPointIds = prevGuideLines
        .flatMap((g) => (g?.points || []).map((ref) => ref?.pointId))
        .filter(Boolean);
      await withUndoGroup(async () => {
        if (prevPointIds.length > 0) await db.points.bulkDelete(prevPointIds);
        await updateAnnotation(
          { id: selectedAnnotation.id, guideLines },
          { pointRowsToSave: isoPointRows }
        );
      });
      dispatch(
        setSubSelection({
          partId: `${selectedAnnotation.id}::GUIDE_LINE::0`,
          partType: "GUIDE_LINE",
        })
      );
      return;
    }

    // --- no iso edge: one line along the main axis, default slope -----------
    // selectedAnnotation.points / cuts are resolved pixel coordinates.
    const axis = getPolygonMainAxisPolyline(selectedAnnotation.points, {
      cuts: selectedAnnotation.cuts,
    });
    if (!axis || axis.length < 2) {
      toastError("Ajouter une pente : axe principal introuvable");
      return;
    }

    const pointRows = axis.map(toPointRow);
    const guideLine = {
      points: toRefs(pointRows, axis),
      slopePct: DEFAULT_SLOPE_PCT,
    };

    await updateAnnotation(
      {
        id: selectedAnnotation.id,
        guideLines: [...prevGuideLines, guideLine],
      },
      { pointRowsToSave: pointRows }
    );

    dispatch(
      setSubSelection({
        partId: `${selectedAnnotation.id}::GUIDE_LINE::${prevGuideLines.length}`,
        partType: "GUIDE_LINE",
      })
    );
  };
}
