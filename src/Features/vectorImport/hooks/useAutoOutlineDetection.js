import { useCallback, useEffect, useRef } from "react";

import { useDispatch, useSelector } from "react-redux";

import { setToaster } from "Features/layout/layoutSlice";

import { AUTO_OUTLINE_MODE } from "Features/commandsToolbar/commands/autoOutline/autoOutlineMode";

import editor from "App/editor";

import detectAutoOutline, {
  prepareAutoOutline,
} from "../utils/detectAutoOutline";
import { getAutoLineShape } from "../utils/getAutoLinePolygon";

const NO_RESULT_MESSAGES = {
  NO_SCALE: "Le plan n'a pas d'échelle : impossible de mesurer les murs",
  NO_WALL: "Aucun mur détecté dans les vecteurs",
  NO_OUTLINE: "Aucun contour fermé détecté dans les murs des vecteurs",
  MASKED: "Aucun nouveau mur : le contour est déjà couvert par des annotations",
};

// « Contour auto » (AUTO_OUTLINE command) in the 2D editor: detection of the
// outer walls of the main building drawn by the vectors of the main base map.
//
// - The detection (utils/detectAutoOutline) runs when the AUTO_OUTLINE mode
//   is armed and each time an option of SectionAutoLineOptions changes. The
//   exterior is always read on ALL the displayed vectors (`vectorPicker`:
//   hidden source layers are skipped); with « Limiter à la zone visible »
//   only the outer walls crossing the viewport are proposed. The visible
//   `annotations` of the base map are the mask.
// - The candidates are published like those of « Ligne auto »
//   (`detectedSimilarStrips` window event, flagged `isAutoLine`): they flash
//   in green and Space creates them through the commit of
//   hooks/useAutoLineDetection — one batch, template of
//   mapEditor.autoLineTemplateId.
//
// `enabled`: only the active 2D editor runs the detection.
export default function useAutoOutlineDetection({
  baseMap,
  annotations,
  vectorPicker,
  enabled = true,
}) {
  const dispatch = useDispatch();

  // data

  const armed = useSelector(
    (s) => s.mapEditor.enabledDrawingMode === AUTO_OUTLINE_MODE
  );
  const minCm = useSelector((s) => s.mapEditor.autoLineMinCm);
  const maxCm = useSelector((s) => s.mapEditor.autoLineMaxCm);
  const visibleZoneOnly = useSelector(
    (s) => s.mapEditor.autoLineVisibleZoneOnly
  );
  // The vectors load asynchronously: the run waits for them.
  const hasVectors = Boolean(vectorPicker);

  // state

  const latestRef = useRef({});
  latestRef.current = { baseMap, annotations, vectorPicker };
  // Wall pieces of the whole plan, kept while the vectors and the thickness
  // range do not change (the visible zone switch then costs no new pairing).
  const preparedRef = useRef(null);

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
    if (!hasVectors) return;

    try {
      const cached = preparedRef.current;
      const prepared =
        cached?.vectorPicker === current.vectorPicker &&
        cached.meterByPx === meterByPx &&
        cached.minCm === minCm &&
        cached.maxCm === maxCm
          ? cached.prepared
          : prepareAutoOutline({
              segments: current.vectorPicker.getSegments(null),
              meterByPx,
              minThicknessCm: minCm,
              maxThicknessCm: maxCm,
            });
      preparedRef.current = {
        vectorPicker: current.vectorPicker,
        meterByPx,
        minCm,
        maxCm,
        prepared,
      };
      const { lines, reason } = detectAutoOutline({
        prepared,
        meterByPx,
        // Section footprints of other base maps are not annotations of this
        // plan.
        maskAnnotations: (current.annotations || []).filter(
          (a) => !a.isOverlayFootprint
        ),
        rect: visibleZoneOnly ? (editor.viewportInBase?.bounds ?? null) : null,
      });
      const strips = lines
        .map((line) => ({
          centerline: line.points,
          // A closed contour: the band only, its inside stays empty.
          ...getAutoLineShape(line, meterByPx),
          stripOrientation: line.stripOrientation,
          mainLine: line.closeLine
            ? [...line.points, line.points[0]]
            : line.points,
          autoLine: line,
        }))
        .filter((strip) => strip.polygon.length >= 3);
      publish(strips, "STRIP");
      if (strips.length === 0) {
        toast(
          NO_RESULT_MESSAGES[reason] ?? NO_RESULT_MESSAGES.NO_OUTLINE,
          true
        );
        return;
      }
      toast(
        strips.length > 1
          ? `Contour : ${strips.length} bandes détectées — [Espace] pour les créer`
          : "Contour : 1 bande détectée — [Espace] pour la créer"
      );
    } catch (err) {
      console.error("[autoOutline] detection failed", err);
      publish([], "STRIP");
      toast("La détection a échoué", true);
    }
  }, [enabled, armed, minCm, maxCm, visibleZoneOnly, hasVectors, toast]);

  // Leaving the mode drops the flashing candidates.
  useEffect(() => {
    if (!enabled || !armed) return undefined;
    return () => publish([], null);
  }, [enabled, armed]);
}
