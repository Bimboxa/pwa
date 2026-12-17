import { useCallback, useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { getBaseMapReferenceSize } from "Features/baseMaps/js/getBaseMapRenderScale";
import { AUTO_LINE_MODE } from "Features/commandsToolbar/commands/autoLine/autoLineMode";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import getPolylineContourPoints from "Features/geometry/utils/getPolylineContourPoints";
import getStripePolygons from "Features/geometry/utils/getStripePolygons";

import db from "App/db/db";
import editor from "App/editor";

import createAutoLineAnnotationsService from "../services/createAutoLineAnnotationsService";
import detectAutoLines from "../utils/detectAutoLines";

const NO_RESULT_MESSAGES = {
  NO_SCALE: "Le plan n'a pas d'échelle : impossible de mesurer les murs",
  NO_WALL: "Aucun mur détecté dans les vecteurs",
  MASKED: "Aucun nouveau mur : tout est déjà couvert par des annotations",
};

// Chords per arc of the flashing preview.
const PREVIEW_ARC_SAMPLES = 16;

// Footprint of a detected line, for the flashing preview.
function getLinePolygon(line, meterByPx) {
  if (line.type === "STRIP") {
    const polygons = getStripePolygons(
      {
        type: "STRIP",
        points: line.points,
        strokeWidth: line.strokeWidthCm,
        strokeWidthUnit: "CM",
        stripOrientation: line.stripOrientation,
      },
      meterByPx
    );
    return polygons?.[0]?.points ?? [];
  }
  return getPolylineContourPoints(
    expandArcsInPath(line.points, PREVIEW_ARC_SAMPLES, false),
    (line.strokeWidthCm * 0.01) / meterByPx
  );
}

// « Ligne auto » (AUTO_LINE command) in the 2D editor: detection of the walls
// drawn by the vectors of the main base map, and creation of the proposed
// lines.
//
// - The detection (utils/detectAutoLines) runs when the AUTO_LINE mode is
//   armed and each time an option of SectionAutoLineOptions changes, on the
//   DISPLAYED vectors (`vectorPicker`: hidden source layers are skipped) —
//   those of the visible zone only with the « Limiter à la zone visible »
//   option. The visible `annotations` of the base map are the mask.
// - The candidates go to InteractionLayer through the `detectedSimilarStrips`
//   window event, like « Détection similaire »: they flash in green and Space
//   hands them back to MainMapEditorV3's commit handler, which calls
//   `commitAutoLines` for the strips flagged `isAutoLine` — one batch
//   (services/createAutoLineAnnotationsService).
//
// `enabled`: only the active 2D editor runs the detection.
export default function useAutoLineDetection({
  baseMap,
  annotations,
  vectorPicker,
  enabled = true,
}) {
  const dispatch = useDispatch();
  const store = useStore();

  // data

  const armed = useSelector(
    (s) => s.mapEditor.enabledDrawingMode === AUTO_LINE_MODE
  );
  const type = useSelector((s) =>
    s.mapEditor.autoLineType === "POLYLINE" ? "POLYLINE" : "STRIP"
  );
  const minCm = useSelector((s) => s.mapEditor.autoLineMinCm);
  const maxCm = useSelector((s) => s.mapEditor.autoLineMaxCm);
  const visibleZoneOnly = useSelector(
    (s) => s.mapEditor.autoLineVisibleZoneOnly
  );
  // The vectors load asynchronously: the run waits for them.
  const hasVectors = Boolean(vectorPicker);
  const vectorsHidden = useSelector((s) =>
    Boolean(s.baseMaps.hiddenVectorsBaseMapIds?.includes(baseMap?.id))
  );

  // state

  const latestRef = useRef({});
  latestRef.current = { baseMap, annotations, vectorPicker };

  // helpers

  const toast = useCallback(
    (message, isError = false) => dispatch(setToaster({ message, isError })),
    [dispatch]
  );

  const publish = (strips, type) =>
    window.dispatchEvent(
      new CustomEvent("detectedSimilarStrips", {
        detail: { strips, sourceAnnotation: { isAutoLine: true, type } },
      })
    );

  // effects

  useEffect(() => {
    if (!enabled || !armed) return;
    const current = latestRef.current;
    const meterByPx = current.baseMap?.getMeterByPx?.() ?? 0;
    if (!(meterByPx > 0)) {
      toast(NO_RESULT_MESSAGES.NO_SCALE, true);
      return;
    }
    if (!hasVectors) {
      if (vectorsHidden)
        toast("Affichez les vecteurs du fond de plan pour les détecter", true);
      return;
    }

    const rect = visibleZoneOnly
      ? (editor.viewportInBase?.bounds ?? null)
      : null;
    try {
      const { lines, reason } = detectAutoLines({
        segments: current.vectorPicker.getSegments(rect),
        meterByPx,
        minThicknessCm: minCm,
        maxThicknessCm: maxCm,
        lineType: type,
        // Section footprints of other base maps are not annotations of this
        // plan.
        maskAnnotations: (current.annotations || []).filter(
          (a) => !a.isOverlayFootprint
        ),
        rect,
      });
      const strips = lines
        .map((line) => ({
          centerline: line.points,
          polygon: getLinePolygon(line, meterByPx),
          ...(line.type === "STRIP" && {
            stripOrientation: line.stripOrientation,
            mainLine: line.points,
          }),
          autoLine: line,
        }))
        .filter((strip) => strip.polygon.length >= 3);
      publish(strips, type);
      if (strips.length === 0) {
        toast(NO_RESULT_MESSAGES[reason] ?? NO_RESULT_MESSAGES.NO_WALL, true);
        return;
      }
      toast(
        strips.length > 1
          ? `${strips.length} murs détectés — [Espace] pour les créer`
          : "1 mur détecté — [Espace] pour le créer"
      );
    } catch (err) {
      console.error("[autoLine] detection failed", err);
      publish([], type);
      toast("La détection a échoué", true);
    }
  }, [
    enabled,
    armed,
    type,
    minCm,
    maxCm,
    visibleZoneOnly,
    hasVectors,
    vectorsHidden,
    toast,
  ]);

  // Leaving the mode drops the flashing candidates.
  useEffect(() => {
    if (!enabled || !armed) return undefined;
    return () => publish([], null);
  }, [enabled, armed]);

  // handlers

  // Creates the annotations of the flashing candidates (Space).
  const commitAutoLines = useCallback(
    async (strips) => {
      const lines = (strips || []).map((s) => s.autoLine).filter(Boolean);
      const currentBaseMap = latestRef.current.baseMap;
      if (!lines.length || !currentBaseMap?.id) return;
      const s = store.getState();
      try {
        const templateId = s.mapEditor.autoLineTemplateId;
        const template = templateId
          ? await db.annotationTemplates.get(templateId)
          : null;
        const { annotations: created } = await createAutoLineAnnotationsService(
          {
            lines,
            baseMapId: currentBaseMap.id,
            projectId: currentBaseMap.projectId,
            scopeId: s.scopes.selectedScopeId ?? null,
            imageSize: getBaseMapReferenceSize(currentBaseMap),
            template: template && !template.deletedAt ? template : null,
            layerId: s.layers?.activeLayerId ?? null,
          }
        );
        if (!created.length) return;
        dispatch(triggerAnnotationsUpdate());
        toast(
          created.length > 1
            ? `${created.length} annotations créées`
            : "1 annotation créée"
        );
      } catch (err) {
        console.error("[autoLine] commit failed", err);
        toast("Les annotations n'ont pas pu être créées", true);
      }
    },
    [store, dispatch, toast]
  );

  return { commitAutoLines };
}
