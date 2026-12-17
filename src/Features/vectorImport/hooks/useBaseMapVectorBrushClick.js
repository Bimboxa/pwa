import { useCallback } from "react";
import { useDispatch, useStore } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { BRUSH_TARGET_PART } from "Features/hostParts/constants/hostPartConstants";
import { getHoveredHostPart } from "Features/hostParts/utils/hoveredHostPartStore";
import { normalizeEdgeScopeMode } from "Features/meshPaint/constants/edgeScopeModes";
import {
  getEffectiveMeshBrushPartType,
  resolveBrushDrawingShape,
} from "Features/meshPaint/utils/meshBrushTools";

import db from "App/db/db";

import createAnnotationsFromBaseMapVectorService from "../services/createAnnotationsFromBaseMapVectorService";
import {
  VECTOR_BRUSH_REFUSAL,
  VECTOR_BRUSH_REFUSAL_LABELS,
} from "../utils/getVectorBrushItems";
import { getHoveredBaseMapVector } from "../utils/hoveredBaseMapVectorStore";

// « Pinceau » armed in the 2D editor, click on an imported vector of the
// base map (DXF / SVG): the vector is reference data, so it is never
// converted — the click creates the annotation(s) of the armed template on
// it, whatever the « Dupliquer » switch and the « Partie / Annotation »
// target. Wired by MainMapEditorV3 into InteractionLayer's
// `onBaseMapVectorBrushClick` (MESH_BRUSH branch of handleWorldClick).
//
// The options are the ones of the brush of the 3D editor, shown in the
// drawing helper by SectionVectorBrushOptions: « Partie peinte »
// (mapEditor.meshBrushPartMode — a line vector is always read as edges),
// « Arêtes peintes » (mapEditor.edgeScopeMode) and « Annotation créée »
// (mapEditor.meshBrushEdgeAnnotationType / meshBrushStripOrientation).
//
// The vector is the one outlined under the cursor by
// LayerBaseMapVectorBrushHover (utils/hoveredBaseMapVectorStore): the click
// takes exactly what the hover shows.
//
// Returns synchronously whether the click is taken: false without a hovered
// vector, and in « Partie » mode while a part of an annotation is outlined
// (that part is what the user aims at, the vector merely lies under the
// cursor).
export default function useBaseMapVectorBrushClick() {
  const dispatch = useDispatch();
  const store = useStore();

  return useCallback(() => {
    const hovered = getHoveredBaseMapVector();
    if (!hovered) return false;
    const { vector, clicked } = hovered;
    const s = store.getState();
    if (
      s.mapEditor.templateBrushTargetMode === BRUSH_TARGET_PART &&
      getHoveredHostPart()
    )
      return false;

    const warn = (message, severity = "warning") =>
      dispatch(setToaster({ message, severity }));
    const templateId = s.annotations.newAnnotation?.annotationTemplateId;
    const { meshBrushPartMode, edgeScopeMode } = s.mapEditor;
    const lineType =
      s.mapEditor.meshBrushEdgeAnnotationType === "STRIP"
        ? "STRIP"
        : "POLYLINE";
    const stripOrientation = s.mapEditor.meshBrushStripOrientation < 0 ? -1 : 1;

    (async () => {
      try {
        const template = templateId
          ? await db.annotationTemplates.get(templateId)
          : null;
        if (!template) {
          warn("Aucun gabarit armé");
          return;
        }
        const { annotations, refusal } =
          await createAnnotationsFromBaseMapVectorService({
            vector,
            template,
            partType: getEffectiveMeshBrushPartType(
              resolveBrushDrawingShape(template),
              meshBrushPartMode
            ),
            edgeScopeMode: normalizeEdgeScopeMode(edgeScopeMode),
            clicked,
            lineType,
            stripOrientation,
            layerId: store.getState().layers?.activeLayerId ?? null,
          });
        if (refusal) {
          warn(
            VECTOR_BRUSH_REFUSAL_LABELS[refusal] ??
              VECTOR_BRUSH_REFUSAL_LABELS[VECTOR_BRUSH_REFUSAL.INCOMPATIBLE]
          );
          return;
        }
        if (annotations?.length) dispatch(triggerAnnotationsUpdate());
      } catch (err) {
        console.warn("[vectorBrush] click failed", err);
        warn(
          err?.userMessage ??
            err?.message ??
            "Le pinceau n'a pas pu créer l'annotation",
          "error"
        );
      }
    })();
    return true;
  }, [store, dispatch]);
}
