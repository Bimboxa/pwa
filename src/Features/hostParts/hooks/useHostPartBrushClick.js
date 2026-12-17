import { useCallback, useRef } from "react";

import { useDispatch, useStore } from "react-redux";

import { triggerAnnotationsUpdate } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";

import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import { normalizeEdgeScopeMode } from "Features/meshPaint/constants/edgeScopeModes";
import getMeshPaintMetrics from "Features/meshPaint/utils/getMeshPaintMetrics";
import brushLineHostService from "Features/segmentBrush/services/brushLineHostService";
import createLinesOnHostSegmentsService from "Features/segmentBrush/services/createLinesOnHostSegmentsService";
import { isBrushLineType } from "Features/segmentBrush/utils/brushLineHosts";
import getSegmentBrushRefusalLabel from "Features/segmentBrush/utils/segmentBrushMessages";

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
// (hoveredHostPartStore).
//
// With a Ligne template, the options are the ones of the brush of the 3D
// editor (drawing helper, same mapEditor state):
//   - « Arêtes peintes » (edgeScopeMode): the click covers the segment, the
//     edges continuing it, or every edge — exactly what the hover outlines;
//   - default (« peindre »): a segment of a POLYGON gets a part linked to it
//     (paintHostPartService); a segment of a POLYLINE / STRIP takes the
//     armed template, the line being cut around it (brushLineHostService);
//   - « Créer une annotation » (meshBrushCreateAnnotation): an independent
//     annotation of the armed template is created instead, of the type
//     « Annotation créée » (createLinesOnHostSegmentsService /
//     brushLineHostService).
// A Surface template paints zones: paintHostPartService, as before.
//
// `baseMap`: the base map of the editor (scale: duplicate guard, reflow).
// `canEditAnnotation` (click option): edit rights, asked before a line
// changes template (self-toasting).
export default function useHostPartBrushClick({ baseMap } = {}) {
  const dispatch = useDispatch();
  const store = useStore();
  const baseMapRef = useRef(baseMap);
  baseMapRef.current = baseMap;

  return useCallback(
    ({ canEditAnnotation } = {}) => {
      const s = store.getState();
      if (s.mapEditor.templateBrushTargetMode !== BRUSH_TARGET_PART)
        return false;

      const part = getHoveredHostPart();
      const templateId = s.annotations.newAnnotation?.annotationTemplateId;
      if (!part || !templateId) return true;

      const warn = (message, severity = "warning") =>
        dispatch(setToaster({ message, severity }));

      const isLineHost = isBrushLineType(part.hostType);
      const createAnnotation = Boolean(s.mapEditor.meshBrushCreateAnnotation);
      if (
        isLineHost &&
        !createAnnotation &&
        canEditAnnotation &&
        !canEditAnnotation(part.hostId)
      )
        return true;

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
          if (
            kind === HOST_PART_KIND_SEGMENT &&
            (isLineHost || createAnnotation)
          ) {
            const state = store.getState().mapEditor;
            const options = {
              hostId: part.hostId,
              template,
              lineType:
                state.meshBrushEdgeAnnotationType === "STRIP"
                  ? "STRIP"
                  : "POLYLINE",
              stripOrientation: state.meshBrushStripOrientation < 0 ? -1 : 1,
              metrics: getMeshPaintMetrics(baseMapRef.current),
            };
            const result = isLineHost
              ? await brushLineHostService({
                  ...options,
                  pointIdA: part.startPointId,
                  pointIdB: part.endPointId,
                  edgeScopeMode: normalizeEdgeScopeMode(state.edgeScopeMode),
                  createAnnotation,
                })
              : await createLinesOnHostSegmentsService({
                  ...options,
                  partKeys: part.scopeKeys ?? [part.partKey],
                });
            if (result.status !== "done") {
              warn(getSegmentBrushRefusalLabel(result.reason));
              return;
            }
            dispatch(triggerAnnotationsUpdate());
            return;
          }
          await paintHostPartService({
            hostId: part.hostId,
            kind,
            partKey: part.partKey,
            partKeys: kind === HOST_PART_KIND_SEGMENT ? part.scopeKeys : null,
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
    },
    [store, dispatch]
  );
}
