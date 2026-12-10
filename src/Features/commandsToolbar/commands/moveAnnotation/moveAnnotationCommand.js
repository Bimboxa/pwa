import { OpenWith } from "@mui/icons-material";

import { setMoveAnnotationModeActive } from "Features/threedEditor/threedEditorSlice";
import { activateMoveTool } from "Features/threedVertexOffset/utils/resolveVertexOffsetTarget";

import startToolGroupDraw from "../../utils/startToolGroupDraw";
import { startOffsetZoneMove } from "Features/offsetZones/offsetZoneMoveSlice";
import { cancelOffsetZoneMove } from "Features/offsetZones/services/offsetZoneMoveService";
import { getZoneOffset } from "Features/offsetZones/utils/offsetZonePredicates";

import {
  DRAW_IN_PROGRESS_REASON,
  TOOL_IN_PROGRESS_REASON,
  getThreedToolState,
  getToolGroupState,
} from "../../utils/drawToolCommandState";

// « Déplacer » (M): 2D — the MOVE_ANNOTATION tool group (move an annotation
// from one of its points, Features/annotationTransform); 3D — activateMoveTool
// (a selected face arms the vertex offset mode instead of the whole-annotation
// move, Features/threedAnnotationMove / threedVertexOffset); in the Maillage
// module it carries a cut line (Features/threedCutLines); in the 2D editor of
// the Fonds de plan module it moves the selected section mark
// (Features/baseMapLinks) or the trace of a vertical base map
// (Features/baseMapTraces, a pseudo POLYLINE of the same tool). Shift+M stays the
// quick point editing toggle (plainOnly).
export default {
  key: "MOVE_ANNOTATION",
  usesSelection: true,
  tags: ["DRAWING_COMMAND"],
  label: "Déplacer",
  Icon: OpenWith,
  hotkey: { key: "m", plainOnly: true },
  getState(ctx) {
    // Offset zone (Features/offsetZones) selected in the 3D editor: the tool
    // slides it along the normal of its base map (Fonds de plan and Dessin
    // modules), whatever the drawing tools gate says.
    if (ctx.isThreedEditor && ctx.offsetZoneMoveActive) {
      return { enabled: true, active: true };
    }
    if (ctx.isThreedEditor && ctx.selectedAnnotation?.isOffsetZone) {
      if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
      if (ctx.enabledDrawingMode) {
        return { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
      }
      if (ctx.activeThreedTool) {
        return { enabled: false, reason: TOOL_IN_PROGRESS_REASON };
      }
      return { enabled: true };
    }
    if (ctx.isThreedEditor) {
      return getThreedToolState(ctx, ["MOVE_ANNOTATION", "VERTEX_OFFSET"]);
    }
    // Fonds de plan module (2D): the module has no drawing tools (its
    // listings popper is a legend), but a selected section mark — on its
    // plan, or located on a vertical base map — is moved with this tool.
    if (ctx.viewerKey === "BASE_MAPS") {
      if (ctx.readOnly) return { enabled: false, reason: ctx.readOnlyReason };
      if (ctx.enabledDrawingMode) {
        return ctx.activeToolType === "MOVE_ANNOTATION"
          ? { enabled: true, active: true }
          : { enabled: false, reason: DRAW_IN_PROGRESS_REASON };
      }
      if (
        ctx.selectedAnnotation?.type !== "BASE_MAP_LINK" &&
        !ctx.selectedAnnotation?.isOffsetZone &&
        !ctx.selectedTraceBaseMapId
      ) {
        return {
          enabled: false,
          reason: "Sélectionnez un trait de coupe ou une zone décalée",
        };
      }
      return { enabled: true };
    }
    return getToolGroupState(ctx, "MOVE_ANNOTATION");
  },
  run(ctx, { dispatch, store, getThreedEditor }) {
    if (ctx.isThreedEditor && ctx.offsetZoneMoveActive) {
      cancelOffsetZoneMove({ state: store.getState(), dispatch });
      return;
    }
    if (ctx.isThreedEditor && ctx.selectedAnnotation?.isOffsetZone) {
      dispatch(
        startOffsetZoneMove({
          zoneId: ctx.selectedAnnotation.id,
          baseMapId: ctx.selectedAnnotation.baseMapId,
          zoneOffset: getZoneOffset(ctx.selectedAnnotation),
        })
      );
      return;
    }
    if (ctx.isThreedEditor && ctx.viewerKey === "MESHES") {
      // Maillage module: the tool carries a cut line — never the vertex
      // offset mode a selected maille face would arm (activateMoveTool).
      dispatch(
        setMoveAnnotationModeActive(
          !store.getState().threedEditor.moveAnnotationMode.active
        )
      );
      return;
    }
    if (ctx.isThreedEditor) {
      activateMoveTool({
        dispatch,
        state: store.getState(),
        editor: getThreedEditor(),
      });
      return;
    }
    startToolGroupDraw(dispatch, store.getState(), "MOVE_ANNOTATION");
  },
};
