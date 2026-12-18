import { useDispatch, useStore } from "react-redux";

import {
  clearConstraintBuffer,
  setEnabledDrawingMode,
} from "../mapEditorSlice";
import {
  setNewAnnotation,
  setTempAnnotations,
} from "Features/annotations/annotationsSlice";
import {
  cancelInProgressPolyline,
  setAxesPlacementModeActive,
  setExtrudeModeActive,
  setIntersectModeActive,
  setIsolateFaceModeActive,
  setMergeFacesModeActive,
  setMeshingTool,
  setMoveAnnotationModeActive,
  setBaseMapPointHeightModeActive,
  setReferencePointPlacementModeActive,
  setRotateAnnotationModeActive,
  setVertexOffsetModeActive,
} from "Features/threedEditor/threedEditorSlice";
import selectActiveThreedTool from "Features/threedDrawing/utils/selectActiveThreedTool";
import selectActiveMeshHelperTool from "Features/threedMesh/utils/selectActiveMeshHelperTool";
import {
  selectIsSectionBaseMapPlacementActive,
  stopSectionBaseMapPlacement,
} from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import {
  selectIsBlankBaseMapPlacementActive,
  stopBlankBaseMapPlacement,
} from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import {
  selectIsRevolveActive,
  stopRevolve,
} from "Features/threedRevolve/revolveSlice";
import {
  selectIsRectOpeningActive,
  stopRectOpening,
} from "Features/threedRectOpening/rectOpeningSlice";
import { cancelOffsetZoneMove } from "Features/offsetZones/services/offsetZoneMoveService";

// "Quitter le dessin" (X of the drawing helper): leaves the armed draw / tool
// and DROPS the annotation in progress — unlike Escape, whose first press
// commits it. Same redux exit as the MODULE switch: InteractionLayer's
// mode → null effect clears its local points / brush / preview, the 3D bridge
// (useTemplateFaceDrawBridge) deactivates the 3D drawing mode, and
// useAnnotationTransformTool drops a 2D Déplacer / Tourner session. The
// selection is deliberately kept.
const THREED_TOOL_DEACTIVATORS = {
  EXTRUDE: setExtrudeModeActive,
  MOVE_ANNOTATION: setMoveAnnotationModeActive,
  VERTEX_OFFSET: setVertexOffsetModeActive,
  ROTATE_ANNOTATION: setRotateAnnotationModeActive,
  ISOLATE_FACE: setIsolateFaceModeActive,
  MERGE_FACES: setMergeFacesModeActive,
  INTERSECT: setIntersectModeActive,
};

export default function useExitDrawingMode() {
  const dispatch = useDispatch();
  const store = useStore();

  return function exitDrawingMode() {
    const state = store.getState();
    const threedTool = selectActiveThreedTool(state);
    const deactivate = THREED_TOOL_DEACTIVATORS[threedTool];
    if (deactivate) dispatch(deactivate(false));
    // « Ajouter une maille » / « Numéroter » (Maillage module): back to the
    // selection tool.
    if (selectActiveMeshHelperTool(state)) dispatch(setMeshingTool("SELECT"));
    // « + fond de plan » of a section mark: drops the previewed page.
    if (selectIsSectionBaseMapPlacementActive(state)) {
      dispatch(stopSectionBaseMapPlacement());
    }
    // « Ajouter un fond de plan (page blanche) »: drops the previewed page.
    if (selectIsBlankBaseMapPlacementActive(state)) {
      dispatch(stopBlankBaseMapPlacement());
    }
    // « Révolution »: drops the candidate surface.
    if (selectIsRevolveActive(state)) {
      dispatch(stopRevolve());
    }
    // « Ouverture rectangulaire »: drops the previewed opening.
    if (selectIsRectOpeningActive(state)) {
      dispatch(stopRectOpening());
    }
    // « Ajouter un point de repère » armed in the 3D editor.
    if (state.threedEditor.referencePointPlacementMode.active) {
      dispatch(setReferencePointPlacementModeActive(false));
    }
    // « Déplacer le repère local » of a block (the frame placement tool
    // puts the helper back).
    if (
      state.threedEditor.axesPlacementMode.active &&
      state.threedEditor.axesPlacementMode.blockId
    ) {
      dispatch(setAxesPlacementModeActive(false));
    }
    // « Altitude d'un point du fond de plan » armed in the 3D editor.
    if (state.threedEditor.baseMapPointHeightMode.active) {
      dispatch(setBaseMapPointHeightModeActive(false));
    }
    // « Déplacer » on an offset zone: the zone goes back where it was.
    cancelOffsetZoneMove({ state, dispatch });
    // 3D template-less polyline: not covered by the bridge's deactivation.
    dispatch(cancelInProgressPolyline());
    dispatch(clearConstraintBuffer());
    dispatch(setEnabledDrawingMode(null));
    dispatch(setNewAnnotation({}));
    dispatch(setTempAnnotations([]));
  };
}
