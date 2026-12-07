import { useCallback } from "react";

import { useDispatch, useStore } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";

import db from "App/db/db";

import {
  BRUSH_PART_MODE_REPLACE,
  BRUSH_TARGET_PART,
  HOST_PART_KIND_SEGMENT,
  HOST_PART_KIND_ZONE,
} from "../constants/hostPartConstants";
import paintHostPartService, {
  PAINT_HOST_PART_ERROR,
} from "../services/paintHostPartService";
import { getHoveredHostPart } from "../utils/hoveredHostPartStore";

const ERROR_LABELS = {
  [PAINT_HOST_PART_ERROR.NO_HOST]: "Cette annotation ne peut pas être peinte",
  [PAINT_HOST_PART_ERROR.NO_PART]:
    "La partie survolée n'existe plus : survolez-la à nouveau",
  [PAINT_HOST_PART_ERROR.UNSTABLE_ZONE]:
    "Zone délimitée par des lignes qui se croisent sans point commun : elle ne peut pas être peinte",
};

// « Pinceau » armed in the 2D editor with the « Partie » target
// (mapEditor.templateBrushTargetMode, see ../README.md): the action of a
// click. Wired by MainMapEditorV3 into InteractionLayer's
// `onHostPartBrushClick` (MESH_BRUSH branch of handleWorldClick).
//
// Returns synchronously whether the click is the brush's (true in « Partie »
// mode, whatever is under the cursor): the caller then skips the convert /
// duplicate path. The part is the one HostPartBrushHoverLayer outlines
// (hoveredHostPartStore); the write is paintHostPartService.
export default function useHostPartBrushClick() {
  const dispatch = useDispatch();
  const store = useStore();

  return useCallback(() => {
    const s = store.getState();
    if (s.mapEditor.templateBrushTargetMode !== BRUSH_TARGET_PART) return false;

    const part = getHoveredHostPart();
    const templateId = s.annotations.newAnnotation?.annotationTemplateId;
    if (!part || !templateId) return true;

    const warn = (message, severity = "warning") =>
      dispatch(setToaster({ message, severity }));

    (async () => {
      try {
        const template = await db.annotationTemplates.get(templateId);
        const shape = template ? resolveDrawingShape(template) : null;
        const kind =
          shape === "POLYGON"
            ? HOST_PART_KIND_ZONE
            : shape === "POLYLINE"
              ? HOST_PART_KIND_SEGMENT
              : null;
        // the hover was computed for another template shape: stale
        if (!kind || kind !== part.kind) return;
        if (!part.valid) {
          warn(ERROR_LABELS[PAINT_HOST_PART_ERROR.UNSTABLE_ZONE]);
          return;
        }
        await paintHostPartService({
          hostId: part.hostId,
          kind,
          partKey: part.partKey,
          template,
          replace:
            store.getState().mapEditor.templateBrushPartMode ===
            BRUSH_PART_MODE_REPLACE,
        });
        dispatch(triggerAnnotationsUpdate());
      } catch (error) {
        if (!error?.code) console.warn("[hostPartBrush] click failed", error);
        warn(
          ERROR_LABELS[error?.code] ??
            "Le pinceau n'a pas pu peindre cette partie",
          error?.code ? "warning" : "error"
        );
      }
    })();
    return true;
  }, [store, dispatch]);
}
