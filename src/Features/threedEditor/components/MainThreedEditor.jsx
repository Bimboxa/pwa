import { useRef, useState, useEffect, useCallback, useMemo } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { Box3, Raycaster, Vector2, Vector3 } from "three";

import selectPlanningBottomInset from "Features/planning/utils/selectPlanningBottomInset";

import { getSelectedAnnotationIds } from "Features/annotations/utils/annotationLabelSelection";
import useAutoLoadMapsInThreedEditor from "../hooks/useAutoLoadMapsInThreedEditor";
import useAutoLoadPhotoPlansInThreedEditor from "../hooks/useAutoLoadPhotoPlansInThreedEditor";
import useAutoLoadAnnotationsInThreedEditor from "../hooks/useAutoLoadAnnotationsInThreedEditor";
import useAutoLoadBaseMapVectorsInThreedEditor from "../hooks/useAutoLoadBaseMapVectorsInThreedEditor";
import useDeleteAnnotationOnKeyboardInThreedEditor from "../hooks/useDeleteAnnotationOnKeyboardInThreedEditor";
import useCycleSelectionHotkeyInThreedEditor, {
  THREED_PICK_STACK_VIEWER,
} from "../hooks/useCycleSelectionHotkeyInThreedEditor";
import useApplyBaseMapOpacityIn3d from "../hooks/useApplyBaseMapOpacityIn3d";
import useApplyBaseMapVisibilityIn3d from "../hooks/useApplyBaseMapVisibilityIn3d";
import useApplyBaseMapsScanModeIn3d from "../hooks/useApplyBaseMapsScanModeIn3d";
import useApplyBaseMapClippingIn3d from "Features/baseMapClipping/hooks/useApplyBaseMapClippingIn3d";
import useBaseMapClipBoxDragHandlers from "Features/baseMapClipping/hooks/useBaseMapClipBoxDragHandlers";
import ThreedBaseMapClipBoxes from "Features/baseMapClipping/components/ThreedBaseMapClipBoxes";
import SliderBaseMapClipLevelsThreed from "Features/baseMapClipping/components/SliderBaseMapClipLevelsThreed";
import useApplyBaseMapTransformsIn3d from "../hooks/useApplyBaseMapTransformsIn3d";
import useApplyOffsetZonesIn3d from "Features/offsetZones/hooks/useApplyOffsetZonesIn3d";
import useRevolutionSectionIn3d from "../hooks/useRevolutionSectionIn3d";
import useSyncClippingPlanTo3D from "../hooks/useSyncClippingPlanTo3D";
import useNavigateCameraOnEvent from "../hooks/useNavigateCameraOnEvent";
import useSelectAnnotationOnEvent from "../hooks/useSelectAnnotationOnEvent";
import useSelectMainBaseMap from "../hooks/useSelectMainBaseMap";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useEditorGrid from "Features/editorGrid/hooks/useEditorGrid";
import useScaleFigure from "Features/scaleFigure/hooks/useScaleFigure";
import PopperScaleFigure from "Features/scaleFigure/components/PopperScaleFigure";
import PopperReferencePoint from "Features/referencePoints/components/PopperReferencePoint";
import PopperEditBaseMap from "Features/baseMaps/components/PopperEditBaseMap";
import ReferencePointPlacementOverlayThreed from "Features/referencePoints/components/ReferencePointPlacementOverlayThreed";
import BaseMapPointHeightOverlayThreed from "Features/baseMapPointHeight/components/BaseMapPointHeightOverlayThreed";
import useSyncReferencePointsThreed from "Features/referencePoints/hooks/useSyncReferencePointsThreed";
import pickReferencePointAtEvent from "Features/referencePoints/utils/pickReferencePointAtEvent";
import getReferencePointTooltip from "Features/referencePoints/utils/getReferencePointTooltip";
import { buildReferencePointSelectionItem } from "Features/referencePoints/utils/referencePointSelection";
import {
  SCALE_FIGURE_SELECTION_ITEM,
  selectIsScaleFigureSelected,
} from "Features/scaleFigure/utils/scaleFigureSelection";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useDisabledBaseMapIds from "Features/baseMaps/hooks/useDisabledBaseMapIds";
import getBaseMapPlaneFrame from "../js/utilsImagesManager/getBaseMapPlaneFrame";
import {
  setSelectedNode,
  setSelectedMainBaseMapId,
  setAnnotationToolbarPosition,
  setAnnotationsToolbarPosition,
} from "Features/mapEditor/mapEditorSlice";
import { setSelectedBaseMapId } from "Features/baseMaps/baseMapsSlice";
import db from "App/db/db";
import { setToaster } from "Features/layout/layoutSlice";
import addAnnotationSubtraction from "Features/annotations/services/addAnnotationSubtraction";
import bakeSubtractionPickService from "Features/annotationMesh3d/services/bakeSubtractionPickService";
import {
  clearItemPartSelection,
  selectSelectedItem,
  selectSelectedItems,
  selectSelectedPartIds,
  setSelectedItem,
  setSelectedItems,
  setShowAnnotationsProperties,
  setAnnotationPropertiesTab,
  toggleItemSelection,
} from "Features/selection/selectionSlice";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import {
  VIEW_DISTANCE_AUTO,
  resolveViewDistance,
} from "Features/threedEditor/constants/viewDistances";
import {
  selectEffectiveViewerKey,
  selectIsPovViewer,
  selectPovFramingActive,
} from "Features/viewers/utils/effectiveViewerKey";

import applyAnnotationMaterialState, {
  // states
  STATE_DIM,
  STATE_HOVER,
  STATE_NONE,
  STATE_SOLO_TRANSPARENT,
  STATE_SOLO_WIREFRAME,
  setHighlightClippingPlanes,
} from "Features/threedEditor/js/utilsAnnotationsManager/applyAnnotationMaterialState";
import { SOLO_DIM_STYLE } from "Features/annotations/constants/soloDimStyle";
import {
  buildEdgeHelper,
  buildVertexHelper,
  disposeSubSelectionHelper,
  buildSubSelectionHelpers,
  findClosestEdgeToCursor,
  findClosestVertexToCursor,
} from "Features/threedEditor/js/utilsAnnotationsManager/subSelectionHelpers";
import {
  filterIntersectionsByClipping,
  getActiveClippingPlane,
  isWorldPointVisible,
} from "Features/threedEditor/js/utilsAnnotationsManager/clippingPick";
import {
  buildFaceHoverOverlay,
  buildMeshesHoverOverlay,
  getFaceRegion,
  DEFAULT_FACE_ANGLE_DEG,
  disposeFaceHoverOverlay,
  setFaceHoverClippingPlanes,
} from "Features/threedEditor/js/utilsAnnotationsManager/faceHoverHighlight";
import getInnerZoneFaceRegion, {
  getInnerZoneHit,
} from "Features/innerLines/js/getInnerZoneFaceRegion";
import getFaceRegionQties, {
  countDisplayedTriangles,
} from "Features/threedEditor/js/utilsAnnotationsManager/getFaceRegionQties";
import ThreedHoverTooltip from "./ThreedHoverTooltip";
import CursorAltitudeThreed from "./CursorAltitudeThreed";
import ButtonToggleCursorAltitude from "Features/mapEditor/components/ButtonToggleCursorAltitude";
import ButtonQuickCoteThreed from "./ButtonQuickCoteThreed";
import BaseMapsGrid3dController from "Features/baseMapsGrid3d/components/BaseMapsGrid3dController";
import { selectBaseMapsGridDessinOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridDessin";
import ThreedLassoOverlay from "./ThreedLassoOverlay";
import ThreedPopperEditAnnotations from "./ThreedPopperEditAnnotations";
import ThreedImageModeOverlay from "./ThreedImageModeOverlay";
import ThreedBaseMapFileDrop from "./ThreedBaseMapFileDrop";
import LocalScansGate from "Features/localScans/components/LocalScansGate";
import BaseMapSelectionOutlineThreed from "./BaseMapSelectionOutlineThreed";
import ThreedSelectionDimmer from "./ThreedSelectionDimmer";
import PanelWebglUnavailable from "./PanelWebglUnavailable";

import { Box } from "@mui/material";

import ThreedEditor from "Features/threedEditor/js/ThreedEditor";
import {
  setActiveThreedEditor,
  clearActiveThreedEditor,
} from "Features/threedEditor/services/threedEditorRegistry";
import PopperEditAnnotation from "Features/mapEditor/components/PopperEditAnnotation";
import {
  setAnchorPosition,
  setClickedNode,
} from "Features/contextMenu/contextMenuSlice";
import DialogHollowOutAnnotationOutlet from "Features/annotations/components/DialogHollowOutAnnotationOutlet";
import PopperMapListings from "Features/mapEditor/components/PopperMapListings";
import PopperDrawingHelper from "Features/mapEditor/components/PopperDrawingHelper";
import useSectionBaseMapPlacement from "Features/baseMapLinks/hooks/useSectionBaseMapPlacement";
import { selectIsSectionBaseMapPlacementActive } from "Features/baseMapLinks/sectionBaseMapPlacementSlice";
import BlankBaseMapPlacementOverlayThreed from "Features/threedBaseMapCreate/components/BlankBaseMapPlacementOverlayThreed";
import { selectIsBlankBaseMapPlacementActive } from "Features/threedBaseMapCreate/blankBaseMapPlacementSlice";
import RevolveOverlayThreed from "Features/threedRevolve/components/RevolveOverlayThreed";
import { selectIsRevolveActive } from "Features/threedRevolve/revolveSlice";
import RectOpeningOverlayThreed from "Features/threedRectOpening/components/RectOpeningOverlayThreed";
import { selectIsRectOpeningActive } from "Features/threedRectOpening/rectOpeningSlice";
import OffsetOverlayThreed from "Features/offset/components/OffsetOverlayThreed";
import { OFFSET_MODE } from "Features/offset/constants/offsetConstants";
import { selectIsSectionLineThreedHelperActive } from "Features/baseMapLinks/utils/sectionLineHelperSelectors";
import getBaseMapLinkNavTargetId from "Features/baseMapLinks/utils/getBaseMapLinkNavTargetId";
import PopperBaseMapsList from "Features/popperMapListings/components/PopperBaseMapsList";
import PortalEditorFloatingPanels from "Features/layout/components/PortalEditorFloatingPanels";
import PopperImages from "Features/popperImages/components/PopperImages";
import ImagesPrintZonesOverlay from "Features/popperImages/components/ImagesPrintZonesOverlay";
import { setImagesCount } from "Features/popperImages/popperImagesSlice";
import getImageAnnotationsDisplayIndex from "Features/popperImages/utils/getImageAnnotationsDisplayIndex";
import useThreedImageAnchorProjector from "Features/threedEditor/hooks/useThreedImageAnchorProjector";
import PopperSubtractHelper from "Features/mapEditor/components/PopperSubtractHelper";
import useSubtractPickHotkeysInThreedEditor from "../hooks/useSubtractPickHotkeysInThreedEditor";
import PopperSweepAlongLineHelper from "Features/mapEditor/components/PopperSweepAlongLineHelper";
import useSweepPickHotkeysInThreedEditor from "../hooks/useSweepPickHotkeysInThreedEditor";
import useHideAnnotationHotkeysInThreedEditor from "../hooks/useHideAnnotationHotkeysInThreedEditor";
import useCopyAnnotationStyleHotkeysInThreedEditor from "../hooks/useCopyAnnotationStyleHotkeysInThreedEditor";
import useDrawingPreferredBaseMapId from "Features/threedDrawing/hooks/useDrawingPreferredBaseMapId";
import { setSweepProfileAnnotationId } from "Features/mapEditor/mapEditorSlice";
import {
  createSweepAlongLineService,
  SWEEP_ERROR_MESSAGES,
} from "Features/annotations/services/sweepAlongLineService";
import buildAnnotationSelectionItem from "Features/annotations/utils/buildAnnotationSelectionItem";
import { makeInRect } from "Features/annotations/utils/segmentCrossesRect";
import {
  getLassoMode,
  LASSO_MODE_CROSSING,
} from "Features/mapEditorGeneric/utils/lassoMode";
import box3HitsLassoRect, {
  projectWorldToClient,
} from "Features/threedEditor/utils/box3HitsLassoRect";
import useBusinessObjectLinkHotkeysInThreedEditor from "../hooks/useBusinessObjectLinkHotkeysInThreedEditor";
import pickAnnotationForBusinessObjectLinkService from "Features/businessObjects/services/pickAnnotationForBusinessObjectLinkService";
import { isForeignFootprintId } from "Features/annotations/constants/foreignFootprint";
import ClippingToolbarThreed from "./ClippingToolbarThreed";
import ButtonToggleWalkMode from "./ButtonToggleWalkMode";
import ButtonZoomOutThreed from "./ButtonZoomOutThreed";
import AxesGizmoThreed from "./AxesGizmoThreed";
import { SOLO_BAR_BOTTOM_CSS_VAR } from "Features/annotations/components/SheetAnnotationTemplatesSoloPhone";
import ButtonToggleThreedViewer from "Features/viewers/components/ButtonToggleThreedViewer";
import useIsLandscape from "Features/layout/hooks/useIsLandscape";
import selectActiveThreedTool from "Features/threedDrawing/utils/selectActiveThreedTool";
import DrawingOverlayThreed from "Features/threedDrawing/components/DrawingOverlayThreed";
import FaceCutAxisOverlayThreed from "Features/threedFaceCut/components/FaceCutAxisOverlayThreed";
import useDrawingPointerHandlers from "Features/threedDrawing/hooks/useDrawingPointerHandlers";
import useSurfaceHoverDetectThreed from "Features/threedDrawing/hooks/useSurfaceHoverDetectThreed";
import useTemplateFaceDrawBridge from "Features/threedDrawing/hooks/useTemplateFaceDrawBridge";
import { selectIsTemplateCoteDrawActive } from "Features/threedDrawing/utils/templateCoteDrawSelectors";
import { selectIsTemplateRulerDrawActive } from "Features/threedDrawing/utils/templateRulerDrawSelectors";
import {
  bumpSnapIndexEpoch,
  clearSubSelection,
  setAntiAliasingShrink,
  setMeshingModeActive,
  setSubSelection,
  toggleSubSelectionItem,
} from "Features/threedEditor/threedEditorSlice";
import useSubSelectionPanelMirror from "Features/threedEditor/hooks/useSubSelectionPanelMirror";
import ThreedCoteAnnotations from "Features/threedDimensions/components/ThreedCoteAnnotations";
import ThreedRulerAnnotations from "Features/threedDimensions/components/ThreedRulerAnnotations";
import ThreedAnnotationLabels from "Features/threedAnnotationLabels/components/ThreedAnnotationLabels";
import useAnnotationLabelDragHandlers from "Features/threedAnnotationLabels/hooks/useAnnotationLabelDragHandlers";
import ThreedRevolutionAxisHandles from "Features/revolutionAxes/components/ThreedRevolutionAxisHandles";
import useRevolutionAxisHandleDragHandlers from "Features/revolutionAxes/hooks/useRevolutionAxisHandleDragHandlers";
import ThreedRevolutionAxisHorizontalCuts from "Features/revolutionAxes/components/ThreedRevolutionAxisHorizontalCuts";
import useRevolutionAxisCutHandleDragHandlers from "Features/revolutionAxes/hooks/useRevolutionAxisCutHandleDragHandlers";
import RevolutionAxisCutOverlayThreed from "Features/revolutionAxes/components/RevolutionAxisCutOverlayThreed";
import useCoteLabelDragHandlers from "Features/threedDimensions/hooks/useCoteLabelDragHandlers";
import useRulerLabelDragHandlers from "Features/threedDimensions/hooks/useRulerLabelDragHandlers";
import {
  handleDimensionCardClick,
  pickDimensionCard,
} from "Features/threedDimensions/services/dimensionCardClick";
import { getDimensionGroups } from "Features/threedDimensions/services/dimensionObjectsStore";
import ThreedCutLineAnnotations from "Features/threedCutLines/components/ThreedCutLineAnnotations";
import CutLineAxisOverlayThreed from "Features/threedCutLines/components/CutLineAxisOverlayThreed";
import CutPlaneOverlayThreed from "Features/threedCutLines/components/CutPlaneOverlayThreed";
import { selectIsCutLineDrawActive } from "Features/threedDrawing/utils/templateFaceDrawSelectors";
import useCutLineTranslateHandlers from "Features/threedCutLines/hooks/useCutLineTranslateHandlers";
import useCutLineVertexHandlers from "Features/threedCutLines/hooks/useCutLineVertexHandlers";
import {
  handleCutLineClick,
  pickCutLine,
} from "Features/threedCutLines/js/pickCutLine";
import MeshingOverlayThreed from "Features/threedMesh/components/MeshingOverlayThreed";
import ShootLanceOverlayThreed from "Features/threedMesh/components/ShootLanceOverlayThreed";
import ThreedMeshes from "Features/threedMesh/components/ThreedMeshes";
import ThreedMeshPaints from "Features/meshPaint/components/ThreedMeshPaints";
import MeshBrushThreed from "Features/meshPaint/components/MeshBrushThreed";
import BusinessObjectLinkBrushThreed from "Features/businessObjects/components/BusinessObjectLinkBrushThreed";
import ThreedBusinessObjectPartLinks from "Features/businessObjects/components/ThreedBusinessObjectPartLinks";
import { selectLinkBrushPartType } from "Features/businessObjects/utils/linkToolSelectors";
import MeshPaintsResyncThreed from "Features/meshPaint/components/MeshPaintsResyncThreed";
import { selectIsMeshBrushActive } from "Features/meshPaint/utils/meshBrushSelectors";
import SurfaceLayoutThreed from "Features/surfaceLayout/components/SurfaceLayoutThreed";
import { selectIsSurfaceLayoutActive } from "Features/surfaceLayout/utils/surfaceLayoutSelectors";
import { setHighlightedMeshPaintId } from "Features/meshPaint/meshPaintSlice";
import { buildMeshPaintSelectionItem } from "Features/meshPaint/utils/meshPaintPartId";
import { hideAnnotations } from "Features/hiddenAnnotations/hiddenAnnotationsSlice";
import { HIDE_ANNOTATION_MODE } from "Features/commandsToolbar/commands/hideAnnotation/hideAnnotationMode";
import { COPY_ANNOTATION_STYLE_MODE } from "Features/annotations/constants/copyAnnotationStyleMode";
import useApplyCopiedAnnotationStyle from "Features/annotations/hooks/useApplyCopiedAnnotationStyle";
import pickDisplayedMeshPaint from "Features/meshPaint/services/pickDisplayedMeshPaint";
import buildMeshPaintHoverHelper from "Features/meshPaint/services/buildMeshPaintHoverHelper";
import PopperEditMesh3d from "Features/threedMesh/components/PopperEditMesh3d";
import PopperEditMeshes3d from "Features/threedMesh/components/PopperEditMeshes3d";
import useMeshingPointerHandlers from "Features/threedMesh/hooks/useMeshingPointerHandlers";
import useSelectAllVisibleHotkey from "Features/threedMesh/hooks/useSelectAllVisibleHotkey";
import useMesh3dLabelDragHandlers from "Features/threedMesh/hooks/useMesh3dLabelDragHandlers";
import { isMesh3dLabelGestureActive } from "Features/threedMesh/services/mesh3dLabelGestureStore";
import ExtrudeToolbarThreed from "Features/threedExtrude/components/ExtrudeToolbarThreed";
import ExtrudeOverlayThreed from "Features/threedExtrude/components/ExtrudeOverlayThreed";
import useExtrudePointerHandlers from "Features/threedExtrude/hooks/useExtrudePointerHandlers";
import VertexOffsetOverlayThreed from "Features/threedVertexOffset/components/VertexOffsetOverlayThreed";
import useVertexOffsetPointerHandlers from "Features/threedVertexOffset/hooks/useVertexOffsetPointerHandlers";
import useVertexDragPointerHandlers from "Features/threedVertexDrag/hooks/useVertexDragPointerHandlers";
import VertexDragOverlayThreed from "Features/threedVertexDrag/components/VertexDragOverlayThreed";
import {
  isVertexDragGestureActive,
  wouldVertexDragGrab,
} from "Features/threedVertexDrag/services/vertexDragGestureStore";
import useAnnotationPermissions from "Features/mapEditor/hooks/useAnnotationPermissions";
import useDeleteMesh3dPartsOnKeyboard from "Features/annotationMesh3d/hooks/useDeleteMesh3dPartsOnKeyboard";
import Mesh3dPartsHighlightThreed from "Features/annotationMesh3d/components/Mesh3dPartsHighlightThreed";
import SurfacePiecesHighlightThreed from "Features/threedFaceCut/components/SurfacePiecesHighlightThreed";
import { getSurfaceFaceAtTriangle } from "Features/threedFaceCut/services/resolveSurfaceFaceParts";
import {
  getSelectedSurfacePieces,
  getSurfacePiecePartId,
} from "Features/threedFaceCut/utils/surfacePieceParts";
import {
  MESH3D_EDGE_HOVER_WIDTH_PX,
  MESH3D_PART_HOVER_COLOR,
} from "Features/annotationMesh3d/constants/mesh3dPartColors";
import pickMesh3dEdge, {
  buildMesh3dEdgeLines,
  pickDisplayedMesh3dEdge,
} from "Features/annotationMesh3d/services/pickMesh3dEdge";
import selectMesh3dPart, {
  selectMesh3dComponent,
  selectMesh3dEdgeChain,
  selectMesh3dSurface,
} from "Features/annotationMesh3d/services/selectMesh3dPart";
import getMesh3dObjectSurfaces from "Features/annotationMesh3d/services/getMesh3dObjectSurfaces";
import getDisplayedMesh3d, {
  isDisplayedObject3dTooDense,
} from "Features/annotationMesh3d/services/getDisplayedMesh3d";
import locateHitFaceOnMesh3d from "Features/annotationMesh3d/services/locateHitFaceOnMesh3d";
import {
  MESH3D_FACE_PART,
  getMesh3dEdgePartId,
  getMesh3dFacePartId,
  getSelectedMesh3dParts,
  isMesh3dFaceSelected,
} from "Features/annotationMesh3d/utils/mesh3dPartIds";
import { getMesh3dFacesEdges } from "Features/annotationMesh3d/utils/getMesh3dComponentParts";
import getMesh3dFacesBorderParts from "Features/annotationMesh3d/utils/getMesh3dFacesBorderParts";
import useMoveBaseMapPointerHandlers from "Features/threedBaseMapMove/hooks/useMoveBaseMapPointerHandlers";
import MoveBaseMapOverlayThreed from "Features/threedBaseMapMove/components/MoveBaseMapOverlayThreed";
import MoveBaseMapToolbarThreed from "Features/threedBaseMapMove/components/MoveBaseMapToolbarThreed";
import MoveOffsetZoneOverlayThreed from "Features/offsetZones/components/MoveOffsetZoneOverlayThreed";
import { selectOffsetZoneMoveActive } from "Features/offsetZones/offsetZoneMoveSlice";
import useRotateBaseMapPointerHandlers from "Features/threedBaseMapMove/hooks/useRotateBaseMapPointerHandlers";
import RotateBaseMapOverlayThreed from "Features/threedBaseMapMove/components/RotateBaseMapOverlayThreed";
import RotateBaseMapToolbarThreed from "Features/threedBaseMapMove/components/RotateBaseMapToolbarThreed";
import useAxesPlacementPointerHandlers from "Features/threedAxesPlacement/hooks/useAxesPlacementPointerHandlers";
import AxesPlacementOverlayThreed from "Features/threedAxesPlacement/components/AxesPlacementOverlayThreed";
import AxesPlacementToolbarThreed from "Features/threedAxesPlacement/components/AxesPlacementToolbarThreed";
import useMoveAnnotationPointerHandlers from "Features/threedAnnotationMove/hooks/useMoveAnnotationPointerHandlers";
import useCopyAnnotationHotkeyThreed from "Features/threedAnnotationMove/hooks/useCopyAnnotationHotkeyThreed";
import useIsolateFacePointerHandlers from "Features/isolateSegment/hooks/useIsolateFacePointerHandlers";
import useMergeFacesPointerHandlers from "Features/threedMergeFaces/hooks/useMergeFacesPointerHandlers";
import useIntersectMode from "Features/annotationIntersection/hooks/useIntersectMode";
import MoveAnnotationOverlayThreed from "Features/threedAnnotationMove/components/MoveAnnotationOverlayThreed";
import useRotateAnnotationPointerHandlers from "Features/threedAnnotationMove/hooks/useRotateAnnotationPointerHandlers";
import RotateAnnotationOverlayThreed from "Features/threedAnnotationMove/components/RotateAnnotationOverlayThreed";
import useWalkMode from "Features/threedEditor/hooks/useWalkMode";
import useObject3DPlacementHandlers from "Features/threedEditor/hooks/useObject3DPlacementHandlers";
import useObject3DFileDropHandlers from "Features/threedEditor/hooks/useObject3DFileDropHandlers";
import { selectIsObject3DPlacementActive } from "Features/threedEditor/utils/object3DPlacementSelectors";
import useBlockInstancePlacementHandlers from "Features/blocks/hooks/useBlockInstancePlacementHandlers";
import BannerBlockEdition from "Features/blocks/components/BannerBlockEdition";
import ThreedBlockLocalFrames from "Features/blocks/components/ThreedBlockLocalFrames";
import ThreedBlockInstancePlacementSnapOverlay from "Features/blocks/components/ThreedBlockInstancePlacementSnapOverlay";
import { selectIsBlockLocalFramePlacementActive } from "Features/blocks/utils/blockLocalFramePlacement";
import getGridEdgeThresholdDeg from "Features/threedEditor/utils/getGridEdgeThresholdDeg";
import {
  getMesh3dSprites,
  getMesh3dFaceMeshes,
} from "Features/threedMesh/services/mesh3dObjectsStore";
import { filterIntersectionsByVisibility } from "Features/threedEditor/js/utilsAnnotationsManager/visibilityPick";
import { hasCarvedSolid } from "Features/threedEditor/js/utilsAnnotationsManager/getSolidMeshFromObject3D";
import { filterIntersectionsByHatchGaps } from "Features/threedEditor/js/utilsAnnotationsManager/hatchPick";
import preferLineHits, {
  getAnnotationNodeId,
  isLineObject,
} from "Features/threedEditor/js/utilsAnnotationsManager/preferLineHits";
import collectAnnotationItemsAlongRay from "Features/threedEditor/js/utilsAnnotationsManager/collectAnnotationItemsAlongRay";
import { setPickStack } from "Features/selection/services/pickStackStore";
import ThreedAnnotationsVisibility from "./ThreedAnnotationsVisibility";
import ThreedInitialFitOnLanding from "./ThreedInitialFitOnLanding";
import ThreedLandingCamera from "./ThreedLandingCamera";

// Maille groups currently in the scene (mesh3dId → parent group). Empty
// outside the MESHES viewer: ThreedMeshes unpublishes its objects there.
function collectMesh3dGroups() {
  const groups = new Map();
  for (const faceMesh of getMesh3dFaceMeshes()) {
    const mesh3dId = faceMesh.userData?.mesh3dId;
    const group = faceMesh.parent;
    if (mesh3dId && group && !groups.has(mesh3dId)) {
      groups.set(mesh3dId, group);
    }
  }
  return groups;
}

// Lasso hover cue for a maille: emissive tint on the face materials. The
// selected/dimmed look of mailles is baked at rebuild time (buildFaceGeometry),
// so a reversible emissive override is the non-destructive live highlight.
function setMesh3dGroupLassoHover(group, hovered) {
  group.traverse((child) => {
    if (child.isMesh && child.material?.emissive) {
      child.material.emissive.setHex(hovered ? 0x00ff00 : 0x000000);
      child.material.emissiveIntensity = hovered ? 0.5 : 1;
    }
  });
}

// Lasso hover cue for a COTE / RULER group: its solid dimension lines get the
// selected thickness (each Line2 owns its LineMaterial, see makeLine in
// ThreedCoteAnnotations / ThreedRulerAnnotations). The dashed extension and
// leader lines are left alone. The selected style proper is re-rendered by
// the components once the selection is dispatched.
const DIMENSION_LASSO_LINEWIDTH = 2;
function setDimensionGroupLassoHover(group, hovered) {
  group.traverse((child) => {
    const mat = child.material;
    if (!child.isLine2 || !mat || mat.dashed) return;
    if (hovered) {
      if (child.userData.lassoBaseLinewidth == null) {
        child.userData.lassoBaseLinewidth = mat.linewidth;
      }
      mat.linewidth = DIMENSION_LASSO_LINEWIDTH;
    } else if (child.userData.lassoBaseLinewidth != null) {
      mat.linewidth = child.userData.lassoBaseLinewidth;
      delete child.userData.lassoBaseLinewidth;
    }
  });
}

export default function MainThreedEditor() {
  // ref

  const containerRef = useRef();
  const threedEditorRef = useRef();
  const raycasterRef = useRef(new Raycaster());
  // Solo-selected annotation at each of the last two clicks ({ soloId, time }):
  // the double-click reads what was selected BEFORE its first click.
  const clickSoloHistoryRef = useRef([]);
  const mouseRef = useRef(new Vector2());
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const hoverRafRef = useRef(null);
  const lastPointerEventRef = useRef(null);
  const prevHoveredObjectRef = useRef(null);
  const lastHoveredIdRef = useRef(null);
  // Pointer cursor shown over a section mark (BASE_MAP_LINK): a thin target,
  // the cursor tells it is clickable.
  const sectionMarkCursorRef = useRef(false);
  // Pointer cursor set by the hover of a reference point mark.
  const referencePointCursorRef = useRef(false);
  // Mesh annotations: the hover addresses one face / edge ("F3", "E2_7").
  const lastHoveredPartKeyRef = useRef(null);
  // Quantities of the hovered face of a regular annotation, computed once per
  // face (key = the face stipple's key).
  const hoveredFaceQtiesRef = useRef({ key: null, qties: null });
  const meshEdgeHoverRef = useRef({ helper: null, key: null });
  // Hovered painted part (« Pinceau », db.meshPaints): its own helper (green
  // line / blue stipple) — the paint objects are never hit by the generic
  // raycast, pickDisplayedMeshPaint finds them.
  const paintHoverRef = useRef({ helper: null, key: null });
  const tooltipApiRef = useRef(null);
  // Lasso (shift+drag) state
  const lassoStartRef = useRef(null); // { x, y } in client coords, or null
  const lassoRectRef = useRef(null); // current rect (client coords)
  const lassoOverlayRef = useRef(null); // imperative API of <ThreedLassoOverlay />
  const orbitWasEnabledRef = useRef(true); // remember orbit state to restore
  const lassoLiveIdsRef = useRef(new Set()); // ids currently shown as green during the drag
  const lassoLiveMesh3dIdsRef = useRef(new Set()); // maille ids currently shown as green
  const lassoLiveDimensionIdsRef = useRef(new Set()); // COTE / RULER ids previewed (bold line)
  const lassoPreviewRafRef = useRef(null); // rAF handle for the preview pass
  // Sub-selection helpers (vertex/edge highlight on the selected annotation):
  // ephemeral hover helper (replaced as the cursor moves) and persistent
  // selected helper (replaced when the user clicks a different vertex/edge).
  const subHoverHelperRef = useRef(null);
  const subSelectedHelperRef = useRef(null);
  const subHoverKeyRef = useRef(null); // "V:<idx>" or "E:<a>-<b>" or null
  // Face hover overlay (blue-dot stipple on the hovered face): transient Mesh
  // added as a child of the hit mesh, keyed on
  // `${mesh.uuid}:${angleDeg}:${regionId}` so moving within the same face
  // never rebuilds — and so changing the angle setting does rebuild.
  const faceHoverOverlayRef = useRef(null);
  const faceHoverKeyRef = useRef(null);

  // state

  const [containerElExists, setContainerElExists] = useState(false);
  // The browser refused the WebGL context: no editor, a panel instead.
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [rendererIsReady, setRendererIsReady] = useState(false); // to trigger the effect load shapes with an existing loadShapes func.

  const dispatch = useDispatch();
  // Read the store directly (no re-render on state changes) so we can resolve
  // the current selection inside event handlers without making MainThreedEditor
  // re-render on every selection change — re-renders here would re-fire
  // useAutoLoadAnnotationsInThreedEditor and destroy + recreate every
  // annotation 3D object.
  const store = useStore();
  // Promote a basemap to "main" — shared with the base maps list.
  const selectMainBaseMap = useSelectMainBaseMap();
  const selectedViewerKey = useSelector(selectEffectiveViewerKey);
  const isThreedViewer = isThreedFamilyViewerKey(selectedViewerKey);
  // The Maillage module (MESHES viewer) is meshing-only: meshing mode is
  // forced on so its pointer handlers work right away — its tools are armed
  // from the commands toolbar (see the effect below, which also re-arms
  // meshing after a cote session).
  const isMeshesViewer = selectedViewerKey === "MESHES";
  // BaseMap module in 3D: no drawing listings panel — with the left panel
  // folded, the popper shows as a read-only legend + base maps list.
  const isBaseMapsModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "BASE_MAPS"
  );
  // Viewer module (key THREED): read-only consultation. The left panel
  // (PanelViewerAnnotations) owns the legend when VISIBLE; otherwise the
  // popper shows it (SELECT-only) — same visibility pattern as Dessin below.
  const isViewerModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "THREED"
  );
  // Dessin module (key MAP) toggled to 3D: the left panel (PanelDrawing)
  // takes over the listings popper (#310) whenever it is docked (pinned open
  // from the top bar) — the popper then UNMOUNTS.
  const isDessinModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "MAP"
  );
  const leftPanelDocked = useSelector((s) => s.leftPanel.leftPanelDocked);
  const dessinPanelDocked = isDessinModule && leftPanelDocked;
  const viewerPanelDocked = isViewerModule && leftPanelDocked;
  // Dessin module with the 3D base maps grid displayed: direct display of
  // the table, no listings popper over it (nor the docked panel, see
  // SectionViewer).
  const dessinGridOpen = useSelector(selectBaseMapsGridDessinOpen);

  // Entering/leaving the 3D viewer keeps whatever right panel is open: the
  // SETTINGS panel switches its content (3D view settings <-> 2D editor
  // settings) with the displayed editor, so nothing needs closing.

  const {
    enabled: gridEnabled,
    stepM: gridStepM,
    dynamic: gridDynamic,
  } = useEditorGrid();
  const {
    enabled: scaleFigureEnabled,
    figure: scaleFigure,
    position: scaleFigurePosition,
  } = useScaleFigure();
  const scaleFigureSelected = useSelector(selectIsScaleFigureSelected);
  // "Axes" section of the 3D view settings: orientation gizmo (DOM overlay),
  // in-scene axes helper + yaw of the displayed frame (purely visual).
  const axesSettings = useSelector((s) => s.threedEditor.axesSettings);
  // "Wireframe" section of the 3D view settings: grid-edge lines visibility +
  // EdgesGeometry dihedral threshold, synced live to the AnnotationsManager.
  const showWireframe = useSelector((s) => s.threedEditor.showWireframe);
  const showTessellation = useSelector((s) => s.threedEditor.showTessellation);
  const wireframeAngleDeg = useSelector(
    (s) => s.threedEditor.wireframeAngleDeg
  );
  // Capture mode ("Export rapide", shared with the 2D viewer). Toggles are
  // rare, so the re-render cost is acceptable here.
  const imageModeEnabled = useSelector((s) => s.mapEditor.imageModeEnabled);
  // The POV viewer and the global Capture tool (hotkey V) arm the capture framing
  // on demand (mask + rect + legend) — only when this 3D editor is the one
  // displayed (isThreedViewer).
  const isPovViewer = useSelector(selectIsPovViewer);
  const povFramingActive = useSelector(selectPovFramingActive);
  const captureToolActive = useSelector((s) => s.mapEditor.captureToolActive);
  const captureFramingActive =
    imageModeEnabled ||
    ((povFramingActive || captureToolActive) && isThreedViewer);
  // Right panel state: the bottom-right overlay group (zoom out + 2D/3D
  // toggle) shifts left when the panel overlay is open, mirroring the 2D
  // bottom-right cluster in UILayerDesktop.
  const rightPanelKey = useSelector((s) => s.rightPanel.selectedMenuItemKey);
  const rightPanelWidth = useSelector((s) => s.rightPanel.width);
  const rightPanelOpen = Boolean(rightPanelKey);
  // PLANNING module: the bottom planning panel overlays the editor — the
  // bottom-right group lifts by its height so it stays reachable.
  const planningBottomInset = useSelector(selectPlanningBottomInset);
  // Render mode (Standard / Réaliste / Photoréaliste).
  const renderMode = useSelector((s) => s.threedEditor.renderMode);
  // PHOTOREAL environment (Standard / Extérieur / Intérieur).
  const environment3d = useSelector((s) => s.threedEditor.environment3d);
  // PHOTOREAL cast shadows on / off.
  const showShadows3d = useSelector((s) => s.threedEditor.showShadows3d);
  const lightMode3d = useSelector((s) => s.threedEditor.lightMode3d);
  // Mouse navigation preset (Standard / Iso 2D + orbite / Iso SketchUp).
  const navigationPreset = useSelector((s) => s.threedEditor.navigationPreset);
  const cameraOrtho = useSelector((s) => s.threedEditor.cameraOrtho);
  const maxViewDistance = useSelector((s) => s.threedEditor.maxViewDistance);
  const clippingEnabled = useSelector(
    (s) => s.threedEditor.clippingPlane.enabled
  );
  const clippingEditing = useSelector(
    (s) => s.threedEditor.clippingPlane.editing
  );
  // Mirror editorMode into a ref so pointer handlers can read the current
  // value without depending on state — re-creating the handlers would
  // invalidate the registered listeners and break drag tracking mid-stream.
  const editorMode = useSelector((s) => s.threedEditor.editorMode);
  const editorModeRef = useRef(editorMode);
  useEffect(() => {
    editorModeRef.current = editorMode;
  }, [editorMode]);

  // Mirror drawingMode.active into a ref so the existing pointer handlers can
  // short-circuit without re-creating their callbacks (which would reset the
  // drag tracking mid-stream).
  const drawingActive = useSelector((s) => s.threedEditor.drawingMode.active);
  // Dessin module: Extruder / Déplacer / Tourner are armed from « Outils de
  // dessin » and show their help in the drawing helper (popper / Dessin
  // panel) — no bottom toolbar for them.
  const dessinToolHelperShown = useSelector(
    (s) => selectActiveThreedTool(s) != null
  );
  const drawingActiveRef = useRef(drawingActive);
  useEffect(() => {
    drawingActiveRef.current = drawingActive;
  }, [drawingActive]);

  // Cote armed (COTE template row in PopperMapListings, or the "Dessin" tool
  // on its cote type): it rides the 3D drawing mode (useDrawingPointerHandlers).
  // No bottom toolbar: the drawing helper panel (SectionDrawingHelperContent)
  // carries the message, the axis locks, the typed length and Esc.
  const coteDrawActive = useSelector(selectIsTemplateCoteDrawActive);
  // Cut line armed (Features/threedCutLines): its own bottom toolbar
  // (trace mode Libre / X / Y / Z, « Décalage »).
  const cutLineDrawActive = useSelector(selectIsCutLineDrawActive);
  // Ruler armed (RULER template row, or the "Dessin" tool on its ruler
  // type): rides the drawing mode too; ToolbarDrawingDraft (SectionViewer)
  // owns the bottom bar — its tool toggle « Règle (clics) / (2 clics) » —
  // so no 3D toolbar is swapped in (nor the meshing one in the Maillage
  // module).
  const rulerDrawActive = useSelector(selectIsTemplateRulerDrawActive);

  // Maillage module: meshing is forced on. Arming a cote (COTE template row in
  // PopperMapListings) switches meshing off via the slice's mutual exclusion
  // (the cote rides the drawing mode), so meshing is re-armed as soon as the
  // drawing mode ends — otherwise the meshing tools would stay inert until
  // the user leaves and re-enters the module. Same for the frame placement
  // and the base map move / rotate commands of the toolbar (3D modes the
  // slice excludes from meshing too), and for « Déplacer » / « Tourner »
  // carrying a cut line.
  const axesPlacementModeActive = useSelector(
    (s) =>
      s.threedEditor.axesPlacementMode.active ||
      // Same for the placement of reference points.
      s.threedEditor.referencePointPlacementMode.active ||
      // … and the pick of a base map point (« Altitude d'un point »).
      s.threedEditor.baseMapPointHeightMode.active
  );
  const baseMapPoseModeActive = useSelector(
    (s) =>
      s.threedEditor.moveBaseMapMode.active ||
      s.threedEditor.rotateBaseMapMode.active ||
      // « Ajouter un fond de plan (page blanche) »
      Boolean(s.blankBaseMapPlacement?.active)
  );
  const annotationPoseModeActive = useSelector(
    (s) =>
      s.threedEditor.moveAnnotationMode.active ||
      s.threedEditor.rotateAnnotationMode.active
  );
  useEffect(() => {
    if (!isMeshesViewer) {
      dispatch(setMeshingModeActive(false));
      return;
    }
    if (
      !drawingActive &&
      !axesPlacementModeActive &&
      !baseMapPoseModeActive &&
      !annotationPoseModeActive
    ) {
      dispatch(setMeshingModeActive(true));
    }
  }, [
    isMeshesViewer,
    drawingActive,
    axesPlacementModeActive,
    baseMapPoseModeActive,
    annotationPoseModeActive,
    dispatch,
  ]);

  // Maillage module: « Séparer les surfaces en contact » is switched off on
  // entry (the mailles are built on the displayed faces — at their drawn
  // dimensions, touching faces really touch). The bottom bar toggle stays
  // available; the value the user had before is restored on leaving.
  useEffect(() => {
    if (!isMeshesViewer) return undefined;
    const previous = store.getState().threedEditor.antiAliasingShrink;
    dispatch(setAntiAliasingShrink(false));
    return () => {
      dispatch(setAntiAliasingShrink(previous));
    };
  }, [isMeshesViewer, dispatch, store]);

  // Same pattern for meshing mode — useMeshingPointerHandlers owns the
  // pointer (hover stipple, maille creation, cut tools) while active.
  const meshingActive = useSelector((s) => s.threedEditor.meshingMode.active);
  const meshingActiveRef = useRef(meshingActive);
  useEffect(() => {
    meshingActiveRef.current = meshingActive;
  }, [meshingActive]);

  // Same pattern for extrude mode — useExtrudePointerHandlers owns the
  // pointer (top-face hover stipple, arm / commit) while active.
  const extrudeActive = useSelector((s) => s.threedEditor.extrudeMode.active);
  const extrudeActiveRef = useRef(extrudeActive);
  useEffect(() => {
    extrudeActiveRef.current = extrudeActive;
  }, [extrudeActive]);

  // Same pattern for « Isoler une face » — useIsolateFacePointerHandlers
  // owns the pointer (face hover stipple, click) while active.
  const isolateFaceActive = useSelector(
    (s) => s.threedEditor.isolateFaceMode.active
  );
  const isolateFaceActiveRef = useRef(isolateFaceActive);
  useEffect(() => {
    isolateFaceActiveRef.current = isolateFaceActive;
  }, [isolateFaceActive]);

  // Same pattern for « Fusionner des faces » — useMergeFacesPointerHandlers
  // owns the pointer (face hover stipple, click) while active.
  const mergeFacesActive = useSelector(
    (s) => s.threedEditor.mergeFacesMode.active
  );
  const mergeFacesActiveRef = useRef(mergeFacesActive);
  useEffect(() => {
    mergeFacesActiveRef.current = mergeFacesActive;
  }, [mergeFacesActive]);

  // Same pattern for « Intersection » — useIntersectMode previews the curve
  // and owns Espace / Escape; the scene is not clickable meanwhile.
  const intersectActive = useSelector(
    (s) => s.threedEditor.intersectMode.active
  );
  const intersectActiveRef = useRef(intersectActive);
  useEffect(() => {
    intersectActiveRef.current = intersectActive;
  }, [intersectActive]);

  // Same pattern for the vertex offset mode (« Déplacer » on a selected
  // face) — useVertexOffsetPointerHandlers owns the pointer (face vertex
  // handles, arm / commit) while active.
  const vertexOffsetActive = useSelector(
    (s) => s.threedEditor.vertexOffsetMode.active
  );
  const vertexOffsetActiveRef = useRef(vertexOffsetActive);
  useEffect(() => {
    vertexOffsetActiveRef.current = vertexOffsetActive;
  }, [vertexOffsetActive]);

  // Same pattern for walk mode — WalkModeController owns the camera and the
  // keyboard; clicks are the pointer-lock re-acquire fallback, and hover
  // raycasts would read frozen client coords while the pointer is locked.
  const walkActive = useSelector((s) => s.threedEditor.walkMode.active);
  // Narrow window: editor only, the floating panels are hidden.
  const compactLayout = useSelector((s) => s.layout.compactLayout);
  // Phone layout (consultation): the commands dock floats at the bottom of
  // the editor in portrait (on the left in landscape) — the bottom-right
  // controls are lifted above it, the hover / keyboard tools are left out.
  const isPhoneLayout = useSelector((s) => s.layout.deviceType === "MOBILE");
  const isPhoneLandscape = useIsLandscape() && isPhoneLayout;
  const phoneDockInset = isPhoneLayout && !isPhoneLandscape ? 76 : 0;
  const walkActiveRef = useRef(walkActive);
  useEffect(() => {
    walkActiveRef.current = walkActive;
  }, [walkActive]);

  // Same pattern for the "Déplacer" (move base map) mode —
  // useMoveBaseMapPointerHandlers owns the pointer while active.
  const moveBaseMapActive = useSelector(
    (s) => s.threedEditor.moveBaseMapMode.active
  );
  const moveBaseMapActiveRef = useRef(moveBaseMapActive);
  useEffect(() => {
    moveBaseMapActiveRef.current = moveBaseMapActive;
  }, [moveBaseMapActive]);

  // Same pattern for the « + fond de plan » placement of a section mark —
  // useSectionBaseMapPlacement owns the clicks while active (a click must
  // not change the selection nor the main base map under the preview).
  const sectionBaseMapPlacementActive = useSelector(
    selectIsSectionBaseMapPlacementActive
  );
  // « Ajouter un fond de plan (page blanche) » owns the pointer the same way
  // (BlankBaseMapPlacementOverlayThreed): it shares the ref, so every guard
  // of the section placement covers it.
  const blankBaseMapPlacementActive = useSelector(
    selectIsBlankBaseMapPlacementActive
  );
  // « Révolution » too (RevolveOverlayThreed): its clicks give the axis and
  // validate the candidate.
  const revolveActive = useSelector(selectIsRevolveActive);
  // « Ouverture rectangulaire » too (RectOpeningOverlayThreed): its clicks
  // carve the opening.
  const rectOpeningActive = useSelector(selectIsRectOpeningActive);
  // « Offset » too (OffsetOverlayThreed): its clicks pick an edge and
  // validate the offset.
  const offsetActive = useSelector(
    (s) => s.mapEditor.enabledDrawingMode === OFFSET_MODE
  );
  const sectionBaseMapPlacementActiveRef = useRef(
    sectionBaseMapPlacementActive ||
      blankBaseMapPlacementActive ||
      revolveActive ||
      rectOpeningActive ||
      offsetActive
  );
  useEffect(() => {
    sectionBaseMapPlacementActiveRef.current =
      sectionBaseMapPlacementActive ||
      blankBaseMapPlacementActive ||
      revolveActive ||
      offsetActive;
  }, [
    sectionBaseMapPlacementActive,
    blankBaseMapPlacementActive,
    revolveActive,
    rectOpeningActive,
    offsetActive,
  ]);
  const sectionLineThreedHelperActive = useSelector(
    selectIsSectionLineThreedHelperActive
  );
  // « Déplacer » on an offset zone: its helper shows the same way.
  const offsetZoneMoveActive = useSelector(selectOffsetZoneMoveActive);

  // Same pattern for the base maps grid ("table à plans", G) —
  // useBaseMapsGrid3dPointer owns the hover / click / double-click while the
  // sheets lie on the table.
  const baseMapsGridActive = useSelector(
    (s) => s.threedEditor.baseMapsGridMode.active
  );
  const baseMapsGridActiveRef = useRef(baseMapsGridActive);
  useEffect(() => {
    baseMapsGridActiveRef.current = baseMapsGridActive;
  }, [baseMapsGridActive]);

  // Same pattern for the "Tourner" (rotate base map) mode —
  // useRotateBaseMapPointerHandlers owns the pointer while active.
  const rotateBaseMapActive = useSelector(
    (s) => s.threedEditor.rotateBaseMapMode.active
  );
  const rotateBaseMapActiveRef = useRef(rotateBaseMapActive);
  useEffect(() => {
    rotateBaseMapActiveRef.current = rotateBaseMapActive;
  }, [rotateBaseMapActive]);

  // Same pattern for the « Orienter le repère » (axes placement) mode —
  // useAxesPlacementPointerHandlers owns the pointer while active.
  const axesPlacementActive = useSelector(
    (s) => s.threedEditor.axesPlacementMode.active
  );
  // The placement of reference points (« Point de repère » command) owns
  // the pointer the same way (ReferencePointPlacementOverlayThreed): it
  // shares the ref, so every guard of the frame placement covers it.
  const referencePointPlacementActive = useSelector(
    (s) => s.threedEditor.referencePointPlacementMode.active
  );
  // Same for the pick of a base map point (« Altitude d'un point du fond de
  // plan » command, BaseMapPointHeightOverlayThreed).
  const baseMapPointHeightActive = useSelector(
    (s) => s.threedEditor.baseMapPointHeightMode.active
  );
  // « Déplacer le repère local » of a block rides the same tool, with the
  // drawing helper instead of the bottom toolbar.
  const blockLocalFramePlacementActive = useSelector(
    selectIsBlockLocalFramePlacementActive
  );
  const axesPlacementToolbarShown =
    axesPlacementActive && !blockLocalFramePlacementActive;
  const pointerOwnedByPlacement =
    axesPlacementActive ||
    referencePointPlacementActive ||
    baseMapPointHeightActive;
  const axesPlacementActiveRef = useRef(pointerOwnedByPlacement);
  useEffect(() => {
    axesPlacementActiveRef.current = pointerOwnedByPlacement;
  }, [pointerOwnedByPlacement]);

  // Same pattern for the "Déplacer" (move annotation) mode —
  // useMoveAnnotationPointerHandlers owns the pointer while active.
  const moveAnnotationActive = useSelector(
    (s) => s.threedEditor.moveAnnotationMode.active
  );
  const moveAnnotationActiveRef = useRef(moveAnnotationActive);
  useEffect(() => {
    moveAnnotationActiveRef.current = moveAnnotationActive;
  }, [moveAnnotationActive]);

  // Same pattern for the "Tourner" (rotate annotation) mode —
  // useRotateAnnotationPointerHandlers owns the pointer while active.
  const rotateAnnotationActive = useSelector(
    (s) => s.threedEditor.rotateAnnotationMode.active
  );
  const rotateAnnotationActiveRef = useRef(rotateAnnotationActive);
  useEffect(() => {
    rotateAnnotationActiveRef.current = rotateAnnotationActive;
  }, [rotateAnnotationActive]);

  // Same pattern for OBJECT_3D placement mode (derived state) —
  // useObject3DPlacementHandlers owns the pointer while active.
  const placementActive = useSelector(selectIsObject3DPlacementActive);
  const placementActiveRef = useRef(placementActive);
  useEffect(() => {
    placementActiveRef.current = placementActive;
  }, [placementActive]);

  // Subtraction pick mode (both directions). Mirrored into refs for the same
  // reason as above: handleClick must not re-create on these, or every
  // annotation object in the scene would be rebuilt (see the comment on
  // annotations identity at the top of this component).
  const subtractSourceAnnotationId = useSelector(
    (s) => s.mapEditor.subtractSourceAnnotationId
  );
  const subtractSourceAnnotationIdRef = useRef(subtractSourceAnnotationId);
  useEffect(() => {
    subtractSourceAnnotationIdRef.current = subtractSourceAnnotationId;
  }, [subtractSourceAnnotationId]);

  const subtractTargetAnnotationId = useSelector(
    (s) => s.mapEditor.subtractTargetAnnotationId
  );
  const subtractTargetAnnotationIdRef = useRef(subtractTargetAnnotationId);
  useEffect(() => {
    subtractTargetAnnotationIdRef.current = subtractTargetAnnotationId;
  }, [subtractTargetAnnotationId]);

  const subtractPickActive = Boolean(
    subtractSourceAnnotationId || subtractTargetAnnotationId
  );

  // « Extruder le long d'une ligne » pick mode (the armed polyline is the
  // profile, the clicked annotation the guide) — same ref mirroring.
  const sweepProfileAnnotationId = useSelector(
    (s) => s.mapEditor.sweepProfileAnnotationId
  );
  const sweepProfileAnnotationIdRef = useRef(sweepProfileAnnotationId);
  useEffect(() => {
    sweepProfileAnnotationIdRef.current = sweepProfileAnnotationId;
  }, [sweepProfileAnnotationId]);
  const sweepPickActive = Boolean(sweepProfileAnnotationId);
  // Base map the swept annotation is created on: the one selected in the
  // Dessin module (3D selection, else the 2D main base map) — the same rule
  // as a 3D drawing that the geometry alone cannot place.
  const sweepTargetBaseMapId = useDrawingPreferredBaseMapId();
  const sweepTargetBaseMapIdRef = useRef(sweepTargetBaseMapId);
  useEffect(() => {
    sweepTargetBaseMapIdRef.current = sweepTargetBaseMapId;
  }, [sweepTargetBaseMapId]);

  // Escape exits the mode: InteractionLayer owns that in 2D but is not mounted
  // here.
  useSubtractPickHotkeysInThreedEditor();
  useSweepPickHotkeysInThreedEditor();
  // « Masquer l'annotation » pick mode (commands toolbar): its clicks are
  // handled in handleClick below, reading the mode through the store.
  useHideAnnotationHotkeysInThreedEditor();
  useCopyAnnotationStyleHotkeysInThreedEditor();
  // Same for the business-object picking mode (LINK / EXCLUDE), armed from
  // the Quantités modules' object rows; its clicks are handled in handleClick
  // below, reading the slice through the store (no re-render).
  useBusinessObjectLinkHotkeysInThreedEditor();

  // Sub-selection (vertex / edge inside the selected annotation). Sourced
  // from threedEditorSlice. We subscribe via useSelector with a primitive
  // key so React only re-renders when the meaningful identity changes.
  const subSelectionKey = useSelector((s) => {
    const sub = s.threedEditor.subSelection;
    if (!sub?.annotationId || !sub.items?.length) return null;
    return `${sub.annotationId}#${sub.items
      .map((item) => `${item.kind}:${item.pointIds.join(",")}`)
      .join(";")}`;
  });
  // Bumped when the sub-selected annotation is rebuilt (a height changed):
  // the yellow helpers are re-placed on the new geometry.
  const [subSelectionReadyTick, setSubSelectionReadyTick] = useState(0);
  // The sub-selection opens the points / segment / inner line panel.
  useSubSelectionPanelMirror({
    enabled: isThreedViewer,
    getAnnotationSource: (id) =>
      threedEditorRef.current?.sceneManager?.annotationsManager?.getAnnotationSource?.(
        id
      ),
  });

  useDrawingPointerHandlers();
  // Surface drawn by clicks: hover detection of a closed zone (S, Space).
  useSurfaceHoverDetectThreed();
  useMeshingPointerHandlers({ tooltipApiRef, rendererIsReady });
  // Maillage module: Ctrl/Cmd+A selects everything displayed.
  useSelectAllVisibleHotkey({ enabled: isMeshesViewer });
  useExtrudePointerHandlers();
  useVertexOffsetPointerHandlers();
  // Mesh annotations: Delete on the selected faces / edges (before the
  // annotation delete shortcut). Their highlight is Mesh3dPartsHighlightThreed.
  useDeleteMesh3dPartsOnKeyboard();
  useRotateBaseMapPointerHandlers();
  useAxesPlacementPointerHandlers();
  // Reference points of the scope → sceneManager.referencePointsManager.
  useSyncReferencePointsThreed({ threedEditorRef, rendererIsReady });
  useWalkMode();
  useObject3DPlacementHandlers();
  // Model files (.obj / .glb) dropped from the OS → templateless OBJECT_3D.
  useObject3DFileDropHandlers(containerRef);
  // Same one-click placement for the instances of a block (Features/blocks).
  useBlockInstancePlacementHandlers();
  useTemplateFaceDrawBridge();
  useCoteLabelDragHandlers({ rendererIsReady });
  useRulerLabelDragHandlers({ rendererIsReady });
  // Cut line vertices (Features/threedCutLines): hand cursor, click =
  // sub-selection, drag = move (Shift locks).
  useCutLineVertexHandlers({ rendererIsReady });
  // Cut line segments: hand cursor on the selected line, drag = translate
  // the whole line (perpendicular of the segment in its face, else a user
  // axis).
  useCutLineTranslateHandlers({ rendererIsReady });
  useMesh3dLabelDragHandlers({ rendererIsReady });
  useRevolutionAxisHandleDragHandlers({ rendererIsReady });
  useRevolutionAxisCutHandleDragHandlers({ rendererIsReady });
  // « + fond de plan » of a section mark: preview, drag, Space validation.
  useSectionBaseMapPlacement({ rendererIsReady });

  // Drive the 3D clipping plane from the 2D-defined segment (top view).
  useSyncClippingPlanTo3D({ threedEditorRef, rendererIsReady });

  // Helper: derive the right material state for a given annotation id, based
  // on the current selection in the store and whether the cursor is currently
  // over it. Selection wins over hover — a selected annotation always shows
  // its original material, even while hovered. Hovered mesh annotations show
  // their original material too (un-dimmed when a selection exists): the
  // highlight is the face-level stipple overlay, not a whole-object recolor.
  // Line-only hits (POINT height trait — no faces) keep the green recolor.
  const getStateForId = useCallback(
    (id, isHovered, isLineHover = false) => {
      const items = store.getState().selection.selectedItems || [];
      const ids = getSelectedAnnotationIds(items);
      // Maille (MESH3D) selections dim annotations too — same "everything
      // translucent except the selection" mechanism.
      const hasSelection =
        ids.length > 0 ||
        items.some((i) => i.type === "NODE" && i.nodeType === "MESH3D");
      if (ids.includes(id)) return STATE_NONE;
      if (isHovered) return isLineHover ? STATE_HOVER : STATE_NONE;
      if (hasSelection) return STATE_DIM;
      // Solo: an annotation left out of the solo goes back to its dimmed
      // look once the hover leaves it (ThreedSelectionDimmer's rule).
      const object =
        threedEditorRef.current?.sceneManager?.annotationsManager
          ?.annotationsObjectsMap?.[id];
      if (object?.userData?.soloDimmed === true) {
        return store.getState().viewers?.soloDimStyle ===
          SOLO_DIM_STYLE.WIREFRAME
          ? STATE_SOLO_WIREFRAME
          : STATE_SOLO_TRANSPARENT;
      }
      return STATE_NONE;
    },
    [store]
  );

  // Helper: when exactly one annotation is selected, return its id (so we can
  // run sub-element raycasts against just that face). Returns null otherwise.
  const getSoloSelectedAnnotationId = useCallback(() => {
    const items = store.getState().selection.selectedItems || [];
    const ids = getSelectedAnnotationIds(items);
    if (ids.length !== 1) return null;
    return ids[0];
  }, [store]);

  const clearSubHoverHelper = useCallback(() => {
    if (subHoverHelperRef.current) {
      disposeSubSelectionHelper(subHoverHelperRef.current);
      subHoverHelperRef.current = null;
      subHoverKeyRef.current = null;
      threedEditorRef.current?.renderScene?.();
    }
  }, []);

  const clearFaceStipple = useCallback(() => {
    if (!faceHoverOverlayRef.current && faceHoverKeyRef.current == null) {
      return;
    }
    disposeFaceHoverOverlay(faceHoverOverlayRef.current);
    faceHoverOverlayRef.current = null;
    faceHoverKeyRef.current = null;
    threedEditorRef.current?.renderScene?.();
  }, []);

  // Hovered edge of a mesh annotation (thick green line).
  const clearMeshEdgeHover = useCallback(() => {
    const { helper } = meshEdgeHoverRef.current;
    if (!helper) return;
    helper.parent?.remove(helper);
    helper.geometry?.dispose?.();
    helper.material?.dispose?.();
    meshEdgeHoverRef.current = { helper: null, key: null };
    threedEditorRef.current?.renderScene?.();
  }, []);

  // Hovered painted part (thick green line / blue stipple on the paint).
  // True while ThreedHoverTooltip shows a painted part (setPaint).
  const paintTooltipShownRef = useRef(false);
  const clearPaintHover = useCallback(() => {
    const { helper } = paintHoverRef.current;
    if (!helper) return;
    helper.dispose();
    paintHoverRef.current = { helper: null, key: null };
    threedEditorRef.current?.renderScene?.();
  }, []);

  // Face-level hover feedback: the face stipple, or the edge line of a mesh
  // annotation, or the painted part helper.
  const clearFaceHoverOverlay = useCallback(() => {
    clearFaceStipple();
    clearMeshEdgeHover();
    clearPaintHover();
  }, [clearFaceStipple, clearMeshEdgeHover, clearPaintHover]);

  // Generic scene raycast of the hover / click / double-click: mesh hits
  // only — three's raycaster detects plain Line / LineSegments within
  // `params.Line.threshold` (1 unit by default), so the black edge outlines
  // of extrudeClosedShape / extrudePolylineWall would otherwise win well
  // before the cursor reaches a surface; fat lines (Line2) ARE meshes and
  // carry their own raycast (attachFatLineRaycast). Hits cut away by the
  // clipping plane and hits on hidden objects are dropped; `hatchGaps` lets
  // the ray through the gaps of a hatched fill; `preferLines` moves a flat
  // line drawn on a face ahead of that face at a distance tie
  // (preferLineHits).
  const raycastScene = useCallback(
    (event, rect, { hatchGaps = true, preferLines = true } = {}) => {
      const sceneManager = threedEditorRef.current?.sceneManager;
      const camera = sceneManager?.camera;
      const scene = sceneManager?.scene;
      if (!camera || !scene) return [];
      const clippingPlane = getActiveClippingPlane(sceneManager);
      mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycasterRef.current.setFromCamera(mouseRef.current, camera);
      let intersects = filterIntersectionsByVisibility(
        filterIntersectionsByClipping(
          raycasterRef.current.intersectObjects(scene.children, true).filter(
            (i) =>
              i.object?.isMesh ||
              // POINT marker sprite: its own raycast (createPointSprite).
              i.object?.userData?.isAnnotationPointSprite ||
              // Tick / arrow / label sprite of a section mark
              // (buildBaseMapLinkObject3D): addresses the mark like its line.
              i.object?.userData?.isSectionMarkSprite
          ),
          clippingPlane
        )
      );
      if (hatchGaps) {
        intersects = filterIntersectionsByHatchGaps(
          intersects,
          camera,
          rect.height
        );
      }
      return preferLines ? preferLineHits(intersects) : intersects;
    },
    []
  );

  // Painted part under the cursor (after raycastScene: the raycaster is set
  // from the cursor). The nearest face hit is the occluder of hidden edges.
  const pickPaintUnderCursor = useCallback((event, rect, intersects) => {
    const sceneManager = threedEditorRef.current?.sceneManager;
    const camera = sceneManager?.camera;
    if (!camera) return null;
    return pickDisplayedMeshPaint({
      raycaster: raycasterRef.current,
      camera,
      rect,
      cursor: { x: event.clientX - rect.left, y: event.clientY - rect.top },
      clippingPlane: getActiveClippingPlane(sceneManager),
      sceneHit: intersects.find((i) => !isLineObject(i.object)) ?? null,
    });
  }, []);

  // Sync the « Grille » command (editorGrid slice, shared with the 2D editor)
  // and the user frame → sceneManager.groundGridManager: endless ground grid
  // on the horizontal plane of the frame, lines along its axes.
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    const groundGrid = editor.sceneManager?.groundGridManager;
    if (!groundGrid) return;
    groundGrid.setSettings({ stepM: gridStepM, dynamic: gridDynamic });
    groundGrid.setFrame({
      origin: axesSettings.origin,
      yawDeg: axesSettings.yawDeg,
    });
    groundGrid.setEnabled(gridEnabled);
    editor.renderScene();
  }, [
    gridEnabled,
    gridStepM,
    gridDynamic,
    axesSettings.origin,
    axesSettings.yawDeg,
    rendererIsReady,
  ]);

  // Sync the « Personnage » command (scaleFigure slice) →
  // sceneManager.scaleFigureManager: the chosen cut-out character, standing
  // where the user moved it (« Déplacer » tool) — by default on the origin of
  // the user frame.
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    const figureManager = editor.sceneManager?.scaleFigureManager;
    if (!figureManager) return;
    figureManager.setFigure({
      imageUrl: scaleFigure?.imageUrl,
      heightM: scaleFigure?.heightM,
    });
    figureManager.setPosition(scaleFigurePosition ?? axesSettings.origin);
    figureManager.setEnabled(scaleFigureEnabled);
    figureManager.setSelected(scaleFigureSelected);
    editor.renderScene();
  }, [
    scaleFigureEnabled,
    scaleFigureSelected,
    scaleFigure?.imageUrl,
    scaleFigure?.heightM,
    scaleFigurePosition,
    axesSettings.origin,
    rendererIsReady,
  ]);

  // Sync the "Axes" settings → sceneManager.axes (visibility, yaw of the
  // displayed frame around world Y — same sense as a base map angleDeg —
  // and origin). This effect is the only writer of the helper's committed
  // pose (« Orienter le repère » poses it live, then commits through the
  // store). The helper's origin is a snappable point (useVertexSnap
  // buildIndex), so the snap index is refreshed AFTER the helper is posed —
  // bumping in the reducer would let the overlays (children, effects first)
  // rebuild the index from the stale pose.
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    const axes = editor.sceneManager?.axes;
    if (!axes) return;
    axes.visible = axesSettings.showSceneAxes;
    axes.rotation.y = (axesSettings.yawDeg * Math.PI) / 180;
    const [ox, oy, oz] = axesSettings.origin ?? [0, 0, 0];
    axes.position.set(ox, oy, oz);
    editor.renderScene();
    dispatch(bumpSnapIndexEpoch());
  }, [
    axesSettings.showSceneAxes,
    axesSettings.yawDeg,
    axesSettings.origin,
    rendererIsReady,
    dispatch,
  ]);

  // Sync the Wireframe settings → AnnotationsManager (visibility toggle +
  // EdgesGeometry threshold rebuild on the built annotation objects; newly
  // built / carved objects pick the stored settings up through finishRoot).
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    editor.sceneManager?.annotationsManager?.setWireframeSettings({
      visible: showWireframe,
      thresholdDeg: getGridEdgeThresholdDeg({
        showTessellation,
        wireframeAngleDeg,
      }),
    });
  }, [showWireframe, showTessellation, wireframeAngleDeg, rendererIsReady]);

  // Sync renderMode → RenderModeManager (tone mapping / shadows /
  // environment). The annotation materials rebuild independently through
  // useAutoLoadAnnotationsInThreedEditor (realisticShading option).
  useEffect(() => {
    if (!rendererIsReady) return;
    threedEditorRef.current?.sceneManager?.renderModeManager?.setMode(
      renderMode
    );
  }, [renderMode, rendererIsReady]);

  // Sync environment3d (Standard / Extérieur / Intérieur) → RenderModeManager.
  // Ordered BEFORE the setMode sync would also work: setEnvironment only
  // re-applies the renderer state when PHOTOREAL is active, and setMode reads
  // the stored envKey when entering PHOTOREAL.
  useEffect(() => {
    if (!rendererIsReady) return;
    threedEditorRef.current?.sceneManager?.renderModeManager?.setEnvironment(
      environment3d
    );
  }, [environment3d, rendererIsReady]);

  // Sync showShadows3d → RenderModeManager (same contract as setEnvironment:
  // stored when not in PHOTOREAL, applied when the mode is entered).
  useEffect(() => {
    if (!rendererIsReady) return;
    threedEditorRef.current?.sceneManager?.renderModeManager?.setShadows(
      showShadows3d
    );
  }, [showShadows3d, rendererIsReady]);

  // Sync lightMode3d (device preference, Configuration > Éditeur 3D) →
  // SceneManager (render resolution while the camera moves).
  useEffect(() => {
    if (!rendererIsReady) return;
    threedEditorRef.current?.sceneManager?.setLightMode(lightMode3d);
  }, [lightMode3d, rendererIsReady]);

  // Sync navigationPreset (device preference, Configuration > Éditeur 3D) →
  // ControlsManager mouse button mapping.
  useEffect(() => {
    if (!rendererIsReady) return;
    threedEditorRef.current?.sceneManager?.controlsManager?.setNavigationPreset(
      navigationPreset
    );
  }, [navigationPreset, rendererIsReady]);

  // Sync « Caméra ortho » (bottom bar toggle) → ControlsManager projection
  // (perspective / orthographic camera swap; walk mode keeps perspective).
  useEffect(() => {
    if (!rendererIsReady) return;
    threedEditorRef.current?.sceneManager?.controlsManager?.setOrthographic(
      cameraOrtho
    );
  }, [cameraOrtho, rendererIsReady]);

  // Sync clipping plane enabled → ClippingManager (create on first enable).
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    const clippingManager = editor.sceneManager?.clippingManager;
    if (!clippingManager) return;
    if (clippingEnabled) clippingManager.ensureCreated();
    clippingManager.setEnabled(clippingEnabled);
    // Keep the hover/dim highlight materials clipped in sync with the plane, so
    // highlighting a clipped annotation doesn't render its hidden half.
    // (global plane + slabs of the base maps used as clipping planes)
    const highlightPlanes = clippingManager.getAnnotationClipPlanes();
    setHighlightClippingPlanes(highlightPlanes);
    setFaceHoverClippingPlanes(highlightPlanes);
  }, [clippingEnabled, rendererIsReady]);

  // Sync clipping plane editing → gizmo visibility.
  useEffect(() => {
    const editor = threedEditorRef.current;
    if (!editor || !rendererIsReady) return;
    const clippingManager = editor.sceneManager?.clippingManager;
    if (!clippingManager) return;
    clippingManager.setEditing(clippingEditing);
  }, [clippingEditing, rendererIsReady]);

  // helpers

  // const animate = () => {
  //   threedEditorRef.current?.renderScene();
  //   requestAnimationFrame(animate);
  // };

  // effect - init

  useEffect(() => {
    const width = containerRef.current?.getBoundingClientRect().width;
    const height = containerRef.current?.getBoundingClientRect().height;
    if (width && height) {
      setContainerElExists(true);
    }
  }, []);

  useEffect(() => {
    if (containerElExists) {
      // new WebGLRenderer() throws when the browser has no WebGL context to
      // give (GPU process crash limit reached, acceleration disabled…). This
      // editor is mounted in 2D too: uncaught, the error takes the whole app
      // down.
      let threedEditor;
      try {
        threedEditor = new ThreedEditor({
          containerEl: containerRef.current,
          onRendererIsReady: () => setRendererIsReady(true),
        });
        threedEditor.init();
      } catch (e) {
        console.error("[MainThreedEditor] WebGL unavailable", e);
        try {
          threedEditor?.dispose?.();
        } catch {
          // half-built editor: nothing more to release
        }
        setWebglUnavailable(true);
        return;
      }
      threedEditorRef.current = threedEditor;
      setActiveThreedEditor(threedEditor);

      threedEditor.renderScene();
      //animate();

      return () => {
        threedEditor.dispose?.();
        clearActiveThreedEditor();
      };
    }
  }, [containerElExists]);

  useAutoLoadMapsInThreedEditor({
    threedEditor: threedEditorRef.current,
    rendererIsReady,
  });

  useAutoLoadPhotoPlansInThreedEditor({
    threedEditor: threedEditorRef.current,
    rendererIsReady,
  });

  useApplyBaseMapOpacityIn3d({ rendererIsReady });

  useApplyBaseMapVisibilityIn3d({ rendererIsReady });

  useApplyBaseMapsScanModeIn3d({ rendererIsReady });

  useApplyBaseMapTransformsIn3d();
  // Offset zones: masked image + shifted zone groups (Features/offsetZones).
  useApplyOffsetZonesIn3d({ rendererIsReady });

  useApplyBaseMapClippingIn3d({ rendererIsReady });
  useBaseMapClipBoxDragHandlers({ rendererIsReady });

  useRevolutionSectionIn3d({ rendererIsReady });

  useNavigateCameraOnEvent({
    threedEditor: threedEditorRef.current,
    rendererIsReady,
  });

  useSelectAnnotationOnEvent();

  const annotations = useAutoLoadAnnotationsInThreedEditor({
    threedEditor: threedEditorRef.current,
    rendererIsReady,
  });

  // vectors imported with the base maps (DXF / SVG…): merged geometries
  useAutoLoadBaseMapVectorsInThreedEditor({
    threedEditor: threedEditorRef.current,
    rendererIsReady,
  });

  useAnnotationLabelDragHandlers({ rendererIsReady, annotations });

  // Photos (IMAGE annotations): display numbering shared with the 3D cards /
  // anchor badges, and the anchor projector of the PopperImages leaders.
  const { images: imageAnnotations, indexById: imageDisplayIndexById } =
    useMemo(() => getImageAnnotationsDisplayIndex(annotations), [annotations]);
  const anchorProjector3d = useThreedImageAnchorProjector();
  // The bottom bar shows the photos controls when the editor has photos.
  const imagesCount = imageAnnotations.length;
  useEffect(() => {
    if (isThreedViewer) dispatch(setImagesCount(imagesCount));
  }, [dispatch, isThreedViewer, imagesCount]);

  useDeleteAnnotationOnKeyboardInThreedEditor({ annotations });
  useCycleSelectionHotkeyInThreedEditor();

  // Annotations built in the scene per base map: the badges of the sheets
  // of the Dessin module's base maps grid (what the table draws).
  const annotationsCountByBaseMapId = useMemo(() => {
    const counts = {};
    (annotations ?? []).forEach((a) => {
      if (!a.baseMapId) return;
      counts[a.baseMapId] = (counts[a.baseMapId] ?? 0) + 1;
    });
    return counts;
  }, [annotations]);

  // Sync the max view distance (device preference, Configuration > Éditeur
  // 3D) → ControlsManager. AUTO follows the loaded scan base maps (main +
  // visible extras). Only while the 3D editor is shown, and never from an
  // EMPTY list in AUTO: leaving 3D (and re-entering it) emits a transient
  // `[]`, which would shrink the range in the middle of the 2D ↔ 3D camera
  // transition.
  const viewDistanceMainBaseMap = useMainBaseMap();
  const { value: viewDistanceBaseMaps = [] } = useBaseMaps();
  const visibleBaseMapIdsIn3d = useSelector(
    (s) => s.threedEditor.visibleBaseMapIdsIn3d
  );
  // Same participation rule as useApplyBaseMapVisibilityIn3d: a visible extra
  // of a folder disabled for the scope is not in the scene.
  const { disabledIds: viewDistanceDisabledIds } = useDisabledBaseMapIds();
  const isViewDistanceExtra = (b) =>
    visibleBaseMapIdsIn3d?.includes(b.id) && !viewDistanceDisabledIds.has(b.id);
  const sceneBaseMapsKey = [
    viewDistanceMainBaseMap?.id,
    ...(viewDistanceBaseMaps ?? [])
      .filter(isViewDistanceExtra)
      .map((b) => b.id),
  ].join(",");
  const appliedViewDistanceRef = useRef({ setting: null, distance: null });
  useEffect(() => {
    if (!rendererIsReady || !isThreedViewer) return;
    const sceneBaseMaps = [
      viewDistanceMainBaseMap,
      ...(viewDistanceBaseMaps ?? []).filter(isViewDistanceExtra),
    ].filter(Boolean);
    const applied = appliedViewDistanceRef.current;
    const isStaleList =
      maxViewDistance === VIEW_DISTANCE_AUTO &&
      sceneBaseMaps.length === 0 &&
      applied.setting === maxViewDistance;
    if (isStaleList) return;
    const distance = resolveViewDistance(maxViewDistance, sceneBaseMaps);
    if (applied.setting === maxViewDistance && applied.distance === distance)
      return;
    appliedViewDistanceRef.current = { setting: maxViewDistance, distance };
    threedEditorRef.current?.sceneManager?.controlsManager?.setRegularMaxDistance(
      distance
    );
  }, [maxViewDistance, sceneBaseMapsKey, rendererIsReady, isThreedViewer]);

  // Base map move tool — the resolved annotations give the revolution
  // families (plan axis ↔ posed elevations) following the carried map live.
  useMoveBaseMapPointerHandlers({ annotations });
  // Annotation move / rotate tools (Dessin module) — need the resolved
  // annotations for the carry-set resolution and the 2D write-back.
  useMoveAnnotationPointerHandlers({ annotations });
  // Ctrl+C: the selection in hand as a copy, dropped at each click.
  useCopyAnnotationHotkeyThreed({ annotations });
  useRotateAnnotationPointerHandlers({ annotations });
  // Press-drag of the sub-selected vertices / edges of the selected POLYGON:
  // their height (inner points and inner lines included). Stands down while
  // any tool mode owns the pointer — the list of handleClick.
  const { canEditAnnotation } = useAnnotationPermissions({ annotations });
  // « Copier le style » brush (COPY_ANNOTATION_STYLE): the click of
  // handleClick applies the copied params — through a ref, handleClick is
  // not rebuilt on it.
  const applyCopiedAnnotationStyle = useApplyCopiedAnnotationStyle();
  const copyStyleClickRef = useRef(null);
  copyStyleClickRef.current = (annotationId) => {
    if (!annotationId || isForeignFootprintId(annotationId)) return;
    if (!canEditAnnotation(annotationId)) return;
    applyCopiedAnnotationStyle(annotationId);
  };
  useVertexDragPointerHandlers({
    rendererIsReady,
    enabled: isThreedViewer,
    getIsBlocked: () =>
      editorModeRef.current === "BASEMAP_POSITION" ||
      drawingActiveRef.current ||
      meshingActiveRef.current ||
      extrudeActiveRef.current ||
      isolateFaceActiveRef.current ||
      mergeFacesActiveRef.current ||
      intersectActiveRef.current ||
      vertexOffsetActiveRef.current ||
      walkActiveRef.current ||
      placementActiveRef.current ||
      moveBaseMapActiveRef.current ||
      sectionBaseMapPlacementActiveRef.current ||
      rotateBaseMapActiveRef.current ||
      axesPlacementActiveRef.current ||
      moveAnnotationActiveRef.current ||
      rotateAnnotationActiveRef.current ||
      baseMapsGridActiveRef.current,
    getSoloAnnotationId: getSoloSelectedAnnotationId,
    canEditAnnotation,
    // The fixed helpers (green hover, yellow selection) would stay behind
    // while the ghost moves: hidden for the drag. After a commit the
    // selection helper is rebuilt on the new geometry (ready tick).
    onDragStart: () => {
      clearSubHoverHelper();
      if (subSelectedHelperRef.current) {
        subSelectedHelperRef.current.visible = false;
      }
    },
    onDragCancel: () => {
      if (subSelectedHelperRef.current) {
        subSelectedHelperRef.current.visible = true;
        threedEditorRef.current?.renderScene?.();
      }
    },
  });
  // « Isoler une face » (Dessin module): permissions on the resolved list.
  useIsolateFacePointerHandlers({ annotations });
  // « Fusionner des faces » (Dessin module): same.
  useMergeFacesPointerHandlers({ annotations });
  // « Intersection » (Dessin module): preview + Espace to draw the curve.
  useIntersectMode({ annotations });

  // Click handler for raycasting
  const handleClick = useCallback(
    (event) => {
      if (!threedEditorRef.current || !rendererIsReady || !isThreedViewer)
        return;
      // In BASEMAP_POSITION mode the pointer is reserved for the transform
      // gizmo and the camera — annotation selection is intentionally disabled.
      if (editorModeRef.current === "BASEMAP_POSITION") return;
      // Right click (a right drag is the camera pan and never reaches here):
      // selects like a left click, except that a selection already holding
      // the hit annotation is kept, then opens the shortcuts menu of the
      // commands toolbar (MenuCommandShortcuts) at the cursor.
      const isRightClick = event.button === 2;
      // Drawing mode owns the pointer; useDrawingPointerHandlers handles clicks.
      if (drawingActiveRef.current) return;
      // Meshing mode owns the pointer; useMeshingPointerHandlers handles it
      // (its own value-card pre-pass included).
      if (meshingActiveRef.current) return;
      // Extrude mode owns the pointer; useExtrudePointerHandlers handles it.
      if (extrudeActiveRef.current) return;
      // « Isoler une face » owns the pointer; useIsolateFacePointerHandlers
      // handles it.
      if (isolateFaceActiveRef.current) return;
      // « Fusionner des faces » too (useMergeFacesPointerHandlers).
      if (mergeFacesActiveRef.current) return;
      if (intersectActiveRef.current) return;
      // Vertex offset mode owns the pointer; useVertexOffsetPointerHandlers
      // handles it.
      if (vertexOffsetActiveRef.current) return;
      // Walk mode: clicks only re-acquire the pointer lock, never select.
      if (walkActiveRef.current) return;
      // OBJECT_3D placement owns the pointer; useObject3DPlacementHandlers
      // handles it.
      if (placementActiveRef.current) return;
      // Move / rotate base-map modes own the pointer; their handler hooks
      // handle it.
      if (moveBaseMapActiveRef.current) return;
      if (sectionBaseMapPlacementActiveRef.current) return;
      if (rotateBaseMapActiveRef.current) return;
      if (axesPlacementActiveRef.current) return;
      // Same for the annotation move / rotate modes.
      if (moveAnnotationActiveRef.current) return;
      if (rotateAnnotationActiveRef.current) return;
      // Base maps grid: useBaseMapsGrid3dPointer handles the clicks.
      if (baseMapsGridActiveRef.current) return;

      // Selection before this click, for the double-click (handleDoubleClick).
      clickSoloHistoryRef.current = [
        ...clickSoloHistoryRef.current.slice(-1),
        { soloId: getSoloSelectedAnnotationId(), time: performance.now() },
      ];

      const threedEditor = threedEditorRef.current;
      const sceneManager = threedEditor.sceneManager;
      const renderer = sceneManager.renderer;
      const camera = sceneManager.camera;
      const scene = sceneManager.scene;

      if (!renderer || !camera || !scene) return;

      // Active clipping plane (null when off) — every picking path below ignores
      // geometry hidden by the cut.
      const clippingPlane = getActiveClippingPlane(sceneManager);

      // Check if the click target is within the renderer's DOM element
      // This prevents clicks on portals (like PopperEditAnnotation) from triggering the raycaster
      const rendererElement = renderer.domElement;
      const clickTarget = event.target;

      // If the click is not on the renderer element or its children, ignore it
      // This handles cases where the click is on a portal (like MUI Popper)
      if (!rendererElement.contains(clickTarget)) {
        return;
      }

      // Get bounding rect for mouse coordinate calculation
      const rect = rendererElement.getBoundingClientRect();

      // Basic sanity check - if element has zero dimensions, skip
      if (rect.width === 0 || rect.height === 0) {
        return;
      }

      // Link brush of the business objects armed (face / edge of an
      // annotation): its own pointer handlers commit the click
      // (BusinessObjectLinkBrushThreed), nothing is selected meanwhile.
      if (!isRightClick && selectLinkBrushPartType(store.getState())) return;

      // Cote / ruler value card sprite hit-test — runs before the annotation
      // raycast (which filters `.isMesh` and so never sees the label
      // sprites). Selects the annotation from any of its cards, or
      // sub-selects the clicked card of the already-selected one
      // (dimensionCardClick, shared with the Maillage module's handlers).
      mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouseRef.current.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycasterRef.current.setFromCamera(mouseRef.current, camera);
      // « Masquer l'annotation » armed (commands toolbar): the click hides
      // the annotation under the cursor for the session instead of selecting
      // it — read through the store (no re-render of this callback).
      // A right click keeps its usual meaning (select + shortcuts menu).
      const hideMode =
        !isRightClick &&
        store.getState().mapEditor.enabledDrawingMode === HIDE_ANNOTATION_MODE;
      // « Copier le style » brush armed (ToolbarEditAnnotation): the click
      // applies the copied params to the annotation under the cursor instead
      // of selecting it. Same pick as « Masquer l'annotation ».
      const copyStyleMode =
        !isRightClick &&
        store.getState().mapEditor.enabledDrawingMode ===
          COPY_ANNOTATION_STYLE_MODE;
      const cardSprite = pickDimensionCard(raycasterRef.current, clippingPlane);
      if (cardSprite) {
        if (hideMode) {
          dispatch(hideAnnotations([cardSprite.userData.annotationId]));
          return;
        }
        if (copyStyleMode) {
          copyStyleClickRef.current?.(cardSprite.userData.annotationId);
          return;
        }
        handleDimensionCardClick({
          dispatch,
          selectedItems: selectSelectedItems(store.getState()),
          sprite: cardSprite,
          event,
        });
        return;
      }

      // Cut line hit-test (Features/threedCutLines) — fat lines, same
      // reason as the cards above.
      const cutLineHit = pickCutLine(raycasterRef.current, clippingPlane);
      if (cutLineHit) {
        if (hideMode) {
          dispatch(hideAnnotations([cutLineHit.annotationId]));
          return;
        }
        // A cut line carries none of the copied params.
        if (copyStyleMode) return;
        handleCutLineClick({
          dispatch,
          selectedItems: selectSelectedItems(store.getState()),
          hit: cutLineHit,
          event,
        });
        return;
      }

      // Maille label sprite hit-test — same reason as the cote sprites above.
      const mesh3dSprites = hideMode || copyStyleMode ? [] : getMesh3dSprites();
      if (mesh3dSprites.length > 0) {
        mouseRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        mouseRef.current.y =
          -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycasterRef.current.setFromCamera(mouseRef.current, camera);
        const spriteHits = filterIntersectionsByClipping(
          raycasterRef.current.intersectObjects(mesh3dSprites, false),
          clippingPlane
        );
        const mesh3dId = spriteHits[0]?.object?.userData?.mesh3dId;
        if (mesh3dId) {
          const item = {
            id: mesh3dId,
            nodeId: mesh3dId,
            type: "NODE",
            nodeType: "MESH3D",
          };
          if (event.shiftKey) {
            dispatch(toggleItemSelection(item));
          } else {
            dispatch(setSelectedItem(item));
            dispatch(setSelectedNode(null));
          }
          dispatch(clearSubSelection());
          return;
        }
      }

      // Scene hits: the subtraction / business-object picks keep the full
      // surface of hatched fills, like every tool.
      const isSubtractionPick = Boolean(
        subtractSourceAnnotationIdRef.current ||
        subtractTargetAnnotationIdRef.current
      );
      const {
        linkingBusinessObjectId: linkingId,
        linkingMode,
        linkingByTemplate,
      } = store.getState().businessObjects;
      const isPickMode =
        isSubtractionPick ||
        Boolean(sweepProfileAnnotationIdRef.current) ||
        Boolean(linkingId) ||
        hideMode ||
        copyStyleMode;
      const intersects = raycastScene(event, rect, {
        hatchGaps: !isPickMode,
      });

      // Selection click: remember every annotation crossed by the ray, so
      // Tab can walk the selection through the ones behind the nearest
      // (useCycleSelectionHotkeyInThreedEditor). Recorded before the
      // sub-element branches below, which return early when the click lands
      // on the already-selected annotation. An empty ray clears the stack.
      if (!isPickMode && !event.shiftKey) {
        setPickStack({
          viewer: THREED_PICK_STACK_VIEWER,
          items: collectAnnotationItemsAlongRay(intersects),
          position: { x: event.clientX, y: event.clientY },
        });
      }

      // « Masquer l'annotation »: the nearest annotation along the ray is
      // hidden (base map images and GLB decor are skipped, like the selection
      // below); a click on nothing does nothing. The mode stays armed —
      // Escape exits it (useHideAnnotationHotkeysInThreedEditor).
      if (hideMode || copyStyleMode) {
        for (const intersect of intersects) {
          let object = intersect.object;
          if (object.userData?.isBasemap || object.userData?.isScene3dGlb) {
            continue;
          }
          while (object && !object.userData?.nodeId) object = object.parent;
          const { nodeId, nodeType } = object?.userData ?? {};
          if (nodeType !== "ANNOTATION" || isForeignFootprintId(nodeId)) {
            continue;
          }
          if (copyStyleMode) {
            copyStyleClickRef.current?.(nodeId);
            break;
          }
          clearFaceStipple();
          dispatch(hideAnnotations([nodeId]));
          break;
        }
        return;
      }

      // Reference point (« Point de repère » command) clicked: its mark is
      // drawn over everything, so it wins over whatever lies behind. It
      // becomes the selection (PopperReferencePoint shows its name and its
      // coordinates). Out of the scene raycast: screen-space pick.
      if (!isPickMode && !event.shiftKey && !isRightClick) {
        const referenceHit = pickReferencePointAtEvent(
          sceneManager,
          event,
          rect
        );
        if (referenceHit) {
          clearFaceStipple();
          dispatch(setSelectedBaseMapId(null));
          dispatch(setSelectedNode(null));
          dispatch(
            setSelectedItem(buildReferencePointSelectionItem(referenceHit.id))
          );
          dispatch(setShowAnnotationsProperties(false));
          dispatch(clearSubSelection());
          dispatch(setAnnotationToolbarPosition(null));
          dispatch(setAnnotationsToolbarPosition(null));
          return;
        }
      }

      // Scale figure (« Personnage » command) clicked — on the character
      // itself, and in front of everything else under the cursor: it becomes
      // the selection (PopperScaleFigure shows its name; the « Déplacer »
      // tool then carries it). The figure is out of the scene raycast
      // (ScaleFigureManager), hence this dedicated test — the raycaster is
      // still set from the cursor by raycastScene.
      if (!isPickMode && !event.shiftKey && !isRightClick) {
        const figureHit = sceneManager.scaleFigureManager?.intersectRay(
          raycasterRef.current,
          { opaqueOnly: true }
        );
        if (
          figureHit &&
          figureHit.distance <= (intersects[0]?.distance ?? Infinity)
        ) {
          clearFaceStipple();
          dispatch(setSelectedBaseMapId(null));
          dispatch(setSelectedNode(null));
          dispatch(setSelectedItem(SCALE_FIGURE_SELECTION_ITEM));
          dispatch(setShowAnnotationsProperties(false));
          dispatch(clearSubSelection());
          dispatch(setAnnotationToolbarPosition(null));
          dispatch(setAnnotationsToolbarPosition(null));
          return;
        }
      }

      // Painted part (« Pinceau », db.meshPaints) clicked: the PART is
      // selected, as a sub-selection of its host (meshPaintPartId) — own
      // toolbar + properties panel, 3D stipple / line highlight. Tab then
      // toggles to the host annotation (the pick stack is re-recorded with
      // the part first, the host second). Shift / right click are plain
      // clicks here.
      const paintHit = isPickMode
        ? null
        : pickPaintUnderCursor(event, rect, intersects);
      if (paintHit) {
        const hostId = paintHit.hostAnnotationId;
        const annotationsManager = sceneManager.annotationsManager;
        const hostObject = annotationsManager?.annotationsObjectsMap?.[hostId];
        const hostSource = annotationsManager?.getAnnotationSource?.(hostId);
        const hostData = hostObject?.userData ?? {};
        const annotationType = hostData.annotationType ?? hostSource?.type;
        const listingId = hostData.listingId ?? hostSource?.listingId;
        const annotationTemplateId =
          hostData.annotationTemplateId ?? hostSource?.annotationTemplateId;
        const position = { x: event.clientX, y: event.clientY };
        clearFaceStipple();
        dispatch(
          setSelectedNode({
            id: hostId,
            nodeId: hostId,
            nodeType: "ANNOTATION",
            annotationType,
            listingId,
          })
        );
        const hostItem = {
          id: hostId,
          nodeId: hostId,
          type: "NODE",
          nodeType: "ANNOTATION",
          annotationType,
          listingId,
          annotationTemplateId,
        };
        const paintItem = buildMeshPaintSelectionItem(
          hostItem,
          paintHit.paintId
        );
        setPickStack({
          viewer: THREED_PICK_STACK_VIEWER,
          items: [
            paintItem,
            hostItem,
            ...collectAnnotationItemsAlongRay(intersects).filter(
              (item) => item.id !== hostId
            ),
          ],
          position,
        });
        dispatch(setSelectedItem(paintItem));
        dispatch(setShowAnnotationsProperties(true));
        dispatch(clearSubSelection());
        dispatch(setHighlightedMeshPaintId(paintHit.paintId));
        // Back / Tab to the host lands on its « Parties peintes » tab.
        dispatch(setAnnotationPropertiesTab("PAINTED_PARTS"));
        dispatch(setAnnotationToolbarPosition(position));
        dispatch(setAnnotationsToolbarPosition(position));
        return;
      }
      // Any other click drops the paint highlight set by a previous one.
      if (store.getState().meshPaint?.highlightedPaintId) {
        dispatch(setHighlightedMeshPaintId(null));
      }

      // A flat line of ANOTHER annotation drawn on the selected one (a
      // painted edge turned into a 2D annotation…) wins over the selected
      // annotation's own edge / segment under the cursor.
      const soloId = getSoloSelectedAnnotationId();
      const lineOfOtherWins =
        isLineObject(intersects[0]?.object) &&
        getAnnotationNodeId(intersects[0].object) !== soloId;

      // Sub-element click on the currently-selected annotation: vertex/edge
      // sub-selection takes precedence over the regular face click.
      if (soloId && !lineOfOtherWins) {
        const annoObject =
          sceneManager?.annotationsManager?.annotationsObjectsMap?.[soloId];
        // Mesh annotation: an edge under the cursor becomes a selection PART
        // of the annotation (its faces are handled by the raycast below).
        // Shift toggles it in the multi selection.
        // (not a hidden facet seam of a curved surface: the click then
        // selects that surface, like the hover shows it.)
        // The pieces of a continuous edge (the rim of a curved surface) are
        // selected together — the chain the hover highlighted.
        if (annoObject?.userData?.isAnnotationMesh3d) {
          const surfaces = getMesh3dObjectSurfaces(
            annoObject,
            store.getState().threedEditor.faceSelectionAngleDeg ??
              DEFAULT_FACE_ANGLE_DEG
          );
          const edge = pickMesh3dEdge(
            annoObject,
            { x: event.clientX, y: event.clientY },
            camera,
            rect,
            8,
            clippingPlane,
            surfaces?.isEdgeInsideSurface
          );
          if (edge) {
            selectMesh3dEdgeChain({
              dispatch,
              getState: store.getState,
              annotationId: soloId,
              edge: [edge.a, edge.b],
              edges: surfaces?.getEdgeChain(edge.a, edge.b)?.edges,
              additive: event.shiftKey,
            });
            return;
          }
        }
        // Shift+click while faces / edges of a REGULAR annotation are
        // selected (the block of a double-click…): an edge under the cursor
        // is toggled as a selection part, read on the displayed conversion —
        // the vertex / segment sub-selection below would drop the parts.
        const { selectedItems: currentItems, selectedPartIds: currentPartIds } =
          store.getState().selection;
        const togglesParts =
          event.shiftKey &&
          getSelectedMesh3dParts(currentItems[0], currentPartIds).length > 0;
        if (togglesParts) {
          const displayed = getDisplayedMesh3d(threedEditor, soloId, {
            allowObject3d: true,
          });
          const edge = displayed
            ? pickDisplayedMesh3dEdge(
                displayed,
                { x: event.clientX, y: event.clientY },
                camera,
                rect,
                8,
                clippingPlane
              )
            : null;
          if (edge) {
            selectMesh3dPart({
              dispatch,
              getState: store.getState,
              partId: getMesh3dEdgePartId(soloId, edge.a, edge.b),
              additive: true,
            });
            dispatch(clearSubSelection());
            return;
          }
        }
        if (!togglesParts && annoObject?.userData?.vertexRefs?.length) {
          const cursor = { x: event.clientX, y: event.clientY };
          const vertexHit = findClosestVertexToCursor(
            annoObject,
            cursor,
            camera,
            rect,
            12,
            clippingPlane
          );
          const edgeHit = vertexHit
            ? null
            : findClosestEdgeToCursor(
                annoObject,
                cursor,
                camera,
                rect,
                8,
                clippingPlane
              );
          // A vertex / edge replaces a face selected on this annotation.
          if (vertexHit || edgeHit) dispatch(clearItemPartSelection(soloId));
          // Shift+click adds / removes the element (multi sub-selection).
          const selectSub = event.shiftKey
            ? toggleSubSelectionItem
            : setSubSelection;
          if (vertexHit) {
            const ref = annoObject.userData.vertexRefs[vertexHit.index];
            dispatch(
              selectSub({
                annotationId: soloId,
                kind: "VERTEX",
                pointIds: ref?.pointId ? [ref.pointId] : [],
                vertexIndex: vertexHit.index,
              })
            );
            return;
          }
          if (edgeHit) {
            const refA = annoObject.userData.vertexRefs[edgeHit.indexA];
            const refB = annoObject.userData.vertexRefs[edgeHit.indexB];
            dispatch(
              selectSub({
                annotationId: soloId,
                kind: "EDGE",
                pointIds: [refA?.pointId, refB?.pointId].filter(Boolean),
                innerLineId: edgeHit.innerLineId ?? null,
                vertexIndex: edgeHit.indexA,
                vertexIndexB: edgeHit.indexB,
              })
            );
            return;
          }
        }
      }

      // Find the first annotation object (check userData). Basemap image hits
      // are remembered but only acted on if NO annotation is hit along the
      // whole ray: flat annotations can be exactly coplanar with the basemap
      // plane, making the distance sort unstable between the two.
      let baseMapHitId = null;
      for (const intersect of intersects) {
        let object = intersect.object;

        if (object.userData?.isBasemap) {
          if (!baseMapHitId) {
            // The image mesh only carries `isBasemap` — the owning group
            // (mesh → meshWrap → group) carries the baseMapId.
            let ancestor = object;
            while (ancestor && !ancestor.userData?.baseMapId)
              ancestor = ancestor.parent;
            baseMapHitId = ancestor?.userData?.baseMapId ?? null;
          }
          continue; // no nodeId in a basemap mesh's ancestor chain
        }
        // Face of a GLB scene: its base map, like the image plane (an
        // annotation painted on that face is coplanar — keep looking).
        if (object.userData?.isScene3dGlb) {
          if (!baseMapHitId) baseMapHitId = object.userData.baseMapId ?? null;
          continue;
        }

        // Traverse up the object hierarchy to find the parent Group with userData
        // This handles cases where child meshes (walls, caps, edges) are clicked
        while (object) {
          // Maille (3D mesh cell) face — selected like a cote, as a MESH3D
          // node. Shift+click toggles for multi-selection (merge, batch color).
          if (object.userData?.mesh3dId) {
            const item = {
              id: object.userData.mesh3dId,
              nodeId: object.userData.mesh3dId,
              type: "NODE",
              nodeType: "MESH3D",
            };
            if (event.shiftKey) {
              dispatch(toggleItemSelection(item));
            } else {
              dispatch(setSelectedItem(item));
              dispatch(setSelectedNode(null));
            }
            dispatch(clearSubSelection());
            return;
          }
          if (object.userData?.nodeId) {
            const {
              nodeId,
              nodeType,
              annotationType,
              listingId,
              annotationTemplateId,
            } = object.userData;

            // Label / arrow sprite of a section mark: a plain click opens
            // the base map the mark leads to (the vertical base map of a
            // mark on its plan, the plan of a located one) — the line
            // selects the mark, as do the sprites of a mark leading nowhere.
            if (
              intersect.object.userData?.isSectionMarkNav &&
              !isPickMode &&
              !isRightClick &&
              !event.shiftKey
            ) {
              const navTargetId = getBaseMapLinkNavTargetId(
                sceneManager.annotationsManager?.getAnnotationSource?.(nodeId)
              );
              if (navTargetId) {
                dispatch(setSelectedMainBaseMapId(navTargetId));
                return;
              }
            }

            // « Extruder le long d'une ligne » pick mode: the nearest
            // annotation along the ray is the guide; the swept annotation is
            // created, selected, and the mode exits (one shot). A wrong
            // target keeps the mode armed (toaster).
            const sweepProfileId = sweepProfileAnnotationIdRef.current;
            if (sweepProfileId && nodeType === "ANNOTATION") {
              if (isForeignFootprintId(nodeId)) return;
              createSweepAlongLineService({
                profileAnnotationId: sweepProfileId,
                guideAnnotationId: nodeId,
                targetBaseMapId: sweepTargetBaseMapIdRef.current,
                // Helper switch « Créer une nouvelle annotation pour
                // l'extrusion » off (default): the extrusion replaces the
                // drawn profile.
                replaceProfile:
                  !store.getState().mapEditor.sweepCreateNewAnnotation,
                dispatch,
              }).then(async (result) => {
                if (result?.error) {
                  dispatch(
                    setToaster({
                      message:
                        SWEEP_ERROR_MESSAGES[result.error] ??
                        "Extrusion impossible",
                      severity: "warning",
                    })
                  );
                  return;
                }
                dispatch(setSweepProfileAnnotationId(null));
                const created = await db.annotations.get(result.annotationId);
                const item = buildAnnotationSelectionItem(created);
                if (item) {
                  dispatch(setSelectedItem(item));
                  dispatch(setShowAnnotationsProperties(true));
                }
                dispatch(
                  setToaster({
                    message: result.profileApplied
                      ? "Annotation extrudée le long du guide"
                      : "Annotation créée, mais le profil n'a pas pu être appliqué",
                    severity: result.profileApplied ? "success" : "warning",
                  })
                );
              });
              return;
            }

            // Subtraction pick mode: the click creates a relation instead of
            // selecting. One annotation per click — the nearest along the ray,
            // since in 3D the ray would otherwise cross the whole building.
            // Cross-basemap is allowed: the carve and the mesh-area quantity
            // both resolve in world space.
            const pickSourceId = subtractSourceAnnotationIdRef.current;
            const pickTargetId = subtractTargetAnnotationIdRef.current;
            if ((pickSourceId || pickTargetId) && nodeType === "ANNOTATION") {
              const pivotId = pickSourceId || pickTargetId;
              if (nodeId === pivotId) {
                dispatch(
                  setToaster({
                    message:
                      "Une annotation ne peut pas se soustraire elle-même",
                    severity: "warning",
                  })
                );
                return;
              }
              // « Soustraire définitivement »: baked right away from the
              // resolved annotations the scene objects were built from, no
              // relation is created.
              if (store.getState().mapEditor.subtractPermanently) {
                const sceneManager = threedEditorRef.current?.sceneManager;
                const annotationsManager = sceneManager?.annotationsManager;
                bakeSubtractionPickService({
                  pivot: annotationsManager?.getAnnotationSource(pivotId),
                  picked: [annotationsManager?.getAnnotationSource(nodeId)],
                  isReverse: !pickSourceId,
                  baseMapsById: sceneManager?.imagesManager?.baseMapsMap,
                  buildOptions: annotationsManager?.getBuildOptions(),
                  dispatch,
                });
                return;
              }
              const projectId = store.getState().projects.selectedProjectId;
              addAnnotationSubtraction({
                projectId,
                sourceAnnotationId: pickSourceId ? pickSourceId : nodeId,
                targetAnnotationId: pickSourceId ? nodeId : pickTargetId,
              }).then((relId) => {
                dispatch(
                  setToaster(
                    relId
                      ? {
                          message: pickSourceId
                            ? "Annotation ajoutée à la soustraction"
                            : "Annotation creusée par cette annotation",
                          severity: "success",
                        }
                      : {
                          message: "Annotation déjà soustraite",
                          severity: "info",
                        }
                  )
                );
              });
              // Stay in the mode; only Escape exits it.
              return;
            }

            // Business-object picking mode (Quantités modules): the click
            // links / unlinks the annotation to the armed object (or toggles
            // its exclusion) instead of selecting — same service as the 2D
            // InteractionLayer. A footprint is a projection, not linkable.
            if (linkingId && nodeType === "ANNOTATION") {
              if (!isForeignFootprintId(nodeId)) {
                pickAnnotationForBusinessObjectLinkService({
                  annotationId: nodeId,
                  linkingBusinessObjectId: linkingId,
                  linkingMode,
                  linkingByTemplate,
                  dispatch,
                });
              }
              // Stay in the mode; only Escape exits it.
              return;
            }

            // Annotation first, face second: a click on an annotation that is
            // not the selected one selects the whole annotation (below). On
            // the already selected annotation, it selects the face (or the
            // mesh edge) under the cursor as a PART of it; shift toggles the
            // part in the multi selection. (The whole annotation is reached
            // again with the back arrow of the part panel.)
            // - mesh annotation: the face mesh carries its index;
            // - regular annotation: the face is located on the in-memory
            //   conversion of the displayed object (getDisplayedMesh3d);
            // - mesh annotation carved live by a subtraction: its face meshes
            //   were collapsed into one solid, read like a regular one;
            // - imported model (OBJECT_3D): its planar facets, read the same
            //   way (display-only, see getDisplayedObject3dMesh).
            // A right click never picks a part: it opens the shortcuts menu
            // for the whole annotation (below).
            if (nodeId === soloId && !isRightClick) {
              let meshPartId = null;
              if (
                object.userData.isAnnotationMesh3d &&
                !hasCarvedSolid(object)
              ) {
                const faceIndex = intersect.object.userData?.mesh3dFaceIndex;
                if (faceIndex !== undefined) {
                  // The facets of a curved sheet are ONE surface (« Sélection
                  // de face » angle): its hidden seams are not edges, and the
                  // click selects all its faces — what the hover stippled.
                  const surfaces = getMesh3dObjectSurfaces(
                    object,
                    store.getState().threedEditor.faceSelectionAngleDeg ??
                      DEFAULT_FACE_ANGLE_DEG
                  );
                  const edge = pickMesh3dEdge(
                    object,
                    { x: event.clientX, y: event.clientY },
                    camera,
                    rect,
                    8,
                    clippingPlane,
                    surfaces?.isEdgeInsideSurface
                  );
                  const chain = edge
                    ? surfaces?.getEdgeChain(edge.a, edge.b)
                    : null;
                  if (chain?.edges.length > 1) {
                    clearFaceStipple();
                    selectMesh3dEdgeChain({
                      dispatch,
                      getState: store.getState,
                      annotationId: nodeId,
                      edge: [edge.a, edge.b],
                      edges: chain.edges,
                      additive: event.shiftKey,
                    });
                    dispatch(clearSubSelection());
                    return;
                  }
                  const surface = edge ? null : surfaces?.getSurface(faceIndex);
                  if (surface?.faceIndices.length > 1) {
                    clearFaceStipple();
                    selectMesh3dSurface({
                      dispatch,
                      getState: store.getState,
                      annotationId: nodeId,
                      faceIndex,
                      faceIndices: surface.faceIndices,
                      additive: event.shiftKey,
                    });
                    dispatch(clearSubSelection());
                    return;
                  }
                  meshPartId = edge
                    ? getMesh3dEdgePartId(nodeId, edge.a, edge.b)
                    : getMesh3dFacePartId(nodeId, faceIndex);
                }
              } else if (
                Number.isInteger(intersect.object.userData?.surfaceCutPiece)
              ) {
                // Face of a surface host (applySurfaceCuts tags the pieces):
                // the hit mesh carries its piece index, the face is the
                // hover's region around the hit triangle (same angle).
                const face = getSurfaceFaceAtTriangle(
                  intersect.object,
                  intersect.faceIndex,
                  store.getState().threedEditor.faceSelectionAngleDeg
                );
                meshPartId = getSurfacePiecePartId(
                  nodeId,
                  intersect.object.userData.surfaceCutPiece,
                  face?.seedTri
                );
              } else {
                const displayed = getDisplayedMesh3d(threedEditor, nodeId, {
                  allowObject3d: true,
                });
                const faceIndex = displayed
                  ? locateHitFaceOnMesh3d(displayed, intersect, camera)
                  : -1;
                if (faceIndex >= 0) {
                  meshPartId = getMesh3dFacePartId(nodeId, faceIndex);
                } else if (
                  !displayed &&
                  isDisplayedObject3dTooDense(threedEditor, nodeId)
                ) {
                  dispatch(
                    setToaster({
                      message:
                        "Objet 3D trop dense : ses facettes ne sont pas sélectionnables",
                      severity: "info",
                    })
                  );
                }
              }
              if (meshPartId) {
                // The clicked face becomes (or stops being) a selected part:
                // drop its blue hover stipple now — the next hover tick
                // rebuilds it only when the face is not selected.
                clearFaceStipple();
                selectMesh3dPart({
                  dispatch,
                  getState: store.getState,
                  partId: meshPartId,
                  additive: event.shiftKey,
                });
                dispatch(clearSubSelection());
                return;
              }
            }

            const item = {
              id: nodeId,
              nodeId,
              type: "NODE",
              nodeType,
              annotationType,
              listingId,
              annotationTemplateId,
            };
            const position = { x: event.clientX, y: event.clientY };

            // Right click on an annotation already in the selection: keep it
            // (the shortcuts act on the whole multi-selection).
            const alreadySelected =
              isRightClick &&
              selectSelectedItems(store.getState()).some(
                (i) => i.nodeId === nodeId
              );

            if (event.shiftKey && !isRightClick) {
              // Shift+click: toggle this annotation in the selection. Don't
              // touch setSelectedNode (single-slot legacy state) so existing
              // single-selection consumers stay sane.
              dispatch(toggleItemSelection(item));
            } else if (!alreadySelected) {
              dispatch(
                setSelectedNode({
                  id: nodeId,
                  nodeId,
                  nodeType,
                  annotationType,
                  listingId,
                })
              );
              // Replace the selection — PopperEditAnnotation (singular) reads
              // `selection.selectedItems` via useSelectedNodes.
              dispatch(setSelectedItem(item));
              // Mirror the 2D InteractionLayer: the flag drives the properties
              // panel back chain (annotation → annotationTemplate → listing).
              dispatch(setShowAnnotationsProperties(true));
            }
            // Selection of a face clears any prior vertex/edge sub-selection.
            dispatch(clearSubSelection());

            // Anchor both toolbars at the click — the singular renders when
            // exactly one item is selected, the plural when 2+ are selected.
            dispatch(setAnnotationToolbarPosition(position));
            dispatch(setAnnotationsToolbarPosition(position));

            // Right click: select (above), then open the shortcuts menu at
            // the cursor — same menu as the 2D editor (MenuCommandShortcuts,
            // rendered by the commands toolbar).
            if (isRightClick) {
              dispatch(setClickedNode(null));
              dispatch(setAnchorPosition(position));
            }

            return; // Stop after finding the first annotation
          }
          object = object.parent;
        }
      }

      // No annotation hit. Business-object picking mode: empty-space clicks do
      // nothing (2D parity — the selection is kept, only Escape exits).
      if (linkingId) return;

      // A plain click on a basemap image selects it as a
      // BASE_MAP selection item so PanelSelectionProperties routes to the
      // baseMap properties panel — shift stays reserved for the annotation
      // multi-selection / lasso. The MAIN basemap (mapEditor slice) is left
      // untouched on purpose: changing it reloads the 3D scene (displayed
      // annotations + visible basemaps reset). `baseMaps.selectedBaseMapId`
      // only drives the properties panels (useSelectedBaseMap).
      if (baseMapHitId && !event.shiftKey && !isRightClick) {
        dispatch(setSelectedBaseMapId(baseMapHitId));
        dispatch(setSelectedNode(null));
        dispatch(setSelectedItem({ id: baseMapHitId, type: "BASE_MAP" }));
        dispatch(setShowAnnotationsProperties(false));
        dispatch(clearSubSelection());
        dispatch(setAnnotationToolbarPosition(null));
        dispatch(setAnnotationsToolbarPosition(null));
        return;
      }

      // Right click on empty (or on a base map): the selection is kept, the
      // shortcuts menu opens on it.
      if (isRightClick) {
        dispatch(setClickedNode(null));
        dispatch(setAnchorPosition({ x: event.clientX, y: event.clientY }));
        return;
      }

      // Shift+click on empty preserves the selection (mirrors the 2D editor
      // behavior); plain click deselects.
      if (!event.shiftKey) {
        dispatch(setSelectedNode(null));
        dispatch(setSelectedItem(null));
        dispatch(setSelectedBaseMapId(null));
        dispatch(clearSubSelection());
        dispatch(setAnnotationToolbarPosition(null));
        dispatch(setAnnotationsToolbarPosition(null));
      }
    },
    [
      dispatch,
      rendererIsReady,
      isThreedViewer,
      getSoloSelectedAnnotationId,
      store,
      clearFaceStipple,
      raycastScene,
      pickPaintUnderCursor,
    ]
  );

  // Double-click on a plan: promote it as the MAIN basemap (what the top chips
  // band does) and fly the camera face-on to frame the whole image. Unlike the
  // single click, a hit on an annotation lying on the plan counts — a SOL
  // polygon covering the floor must not block the gesture. The two preceding
  // `pointerup -> handleClick` passes still run (they select the annotation /
  // basemap in the properties panel); both paths are idempotent.
  const handleDoubleClick = useCallback(
    (event) => {
      if (!threedEditorRef.current || !rendererIsReady || !isThreedViewer)
        return;
      // Same modes as handleClick: they own the pointer.
      if (editorModeRef.current === "BASEMAP_POSITION") return;
      if (drawingActiveRef.current) return;
      if (meshingActiveRef.current) return;
      if (extrudeActiveRef.current) return;
      if (isolateFaceActiveRef.current) return;
      if (mergeFacesActiveRef.current) return;
      if (intersectActiveRef.current) return;
      if (vertexOffsetActiveRef.current) return;
      if (walkActiveRef.current) return;
      if (placementActiveRef.current) return;
      if (moveBaseMapActiveRef.current) return;
      if (sectionBaseMapPlacementActiveRef.current) return;
      if (rotateBaseMapActiveRef.current) return;
      if (axesPlacementActiveRef.current) return;
      if (moveAnnotationActiveRef.current) return;
      if (rotateAnnotationActiveRef.current) return;
      if (baseMapsGridActiveRef.current) return;
      // Shift stays reserved for the multi-selection / lasso.
      if (event.shiftKey) return;

      const threedEditor = threedEditorRef.current;
      const sceneManager = threedEditor.sceneManager;
      const renderer = sceneManager.renderer;
      const camera = sceneManager.camera;
      const scene = sceneManager.scene;
      if (!renderer || !camera || !scene) return;

      const rendererElement = renderer.domElement;
      if (!rendererElement.contains(event.target)) return;
      const rect = rendererElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const intersects = raycastScene(event, rect);

      // Double-click on a face of an annotation: adds the edges bounding that
      // face to the selection — the face AND its own edges, not its
      // neighbors (no camera move; shift+click then removes / adds parts).
      // The two clicks already selected the annotation, then that face — or
      // the facets of its smooth surface, kept together with their rim
      // (getMesh3dFacesBorderParts). A mesh annotation reads the
      // face from the hit mesh, a surface host (lathe, shell: applySurfaceCuts
      // tags its pieces) its piece from the hit mesh — a piece has no edges
      // to select with it —, a regular one from the conversion of its
      // displayed object (flat sheets have none: they keep the plan gesture)
      // — a mesh annotation carved live by a subtraction included.
      //
      // The annotation is the first one along the ray, like the click: the
      // base map image (or the GLB scene face) it lies on is coplanar and
      // may come first in the distance sort. A maille stops the search.
      let firstHit = null;
      let owner = null;
      for (const intersect of intersects) {
        const hitData = intersect.object.userData;
        if (hitData?.isBasemap || hitData?.isScene3dGlb) continue;
        let ancestor = intersect.object;
        while (
          ancestor &&
          !ancestor.userData?.nodeId &&
          !ancestor.userData?.mesh3dId
        )
          ancestor = ancestor.parent;
        if (!ancestor) continue;
        if (ancestor.userData.nodeId) {
          firstHit = intersect;
          owner = ancestor;
        }
        break;
      }
      // The annotation was the selected one BEFORE the two clicks of this
      // double-click: the gesture addresses it, never the plan under it.
      const [firstClick, secondClick] = clickSoloHistoryRef.current;
      const wasSelected =
        Boolean(owner) &&
        Boolean(secondClick) &&
        performance.now() - firstClick.time < 1500 &&
        firstClick.soloId === owner.userData.nodeId;
      if (owner) {
        const { nodeId, nodeType, annotationType, listingId } = owner.userData;
        let faceIndex = -1;
        let facesEdges = null;
        let pieceId = null;
        if (owner.userData.isAnnotationMesh3d && !hasCarvedSolid(owner)) {
          // The face mesh under the cursor: an outline of the annotation
          // (fat line) may be hit just before it.
          const faceHit = intersects.find((intersect) => {
            if (!Number.isInteger(intersect.object.userData?.mesh3dFaceIndex))
              return false;
            let ancestor = intersect.object;
            while (ancestor && ancestor !== owner) ancestor = ancestor.parent;
            return Boolean(ancestor);
          });
          faceIndex = faceHit?.object.userData.mesh3dFaceIndex ?? -1;
          // The displayed faces only: one hidden with « Masquer » neither
          // joins the block nor links its neighbors.
          facesEdges = [];
          owner.traverse((child) => {
            const index = child.userData?.mesh3dFaceIndex;
            if (!child.isMesh || !Number.isInteger(index)) return;
            if (child.userData.mesh3dFaceHidden) return;
            facesEdges.push({
              faceIndex: index,
              edges: child.userData.mesh3dFaceEdges ?? [],
            });
          });
        } else if (
          Number.isInteger(firstHit.object.userData?.surfaceCutPiece)
        ) {
          const face = getSurfaceFaceAtTriangle(
            firstHit.object,
            firstHit.faceIndex,
            store.getState().threedEditor.faceSelectionAngleDeg
          );
          pieceId = getSurfacePiecePartId(
            nodeId,
            firstHit.object.userData.surfaceCutPiece,
            face?.seedTri
          );
        } else {
          // A flat one-face sheet keeps the plan gesture below (a SOL polygon
          // covering the floor must not block it) unless it was selected
          // before the double-click: its face is then selected with its
          // edges, like any other face.
          const displayed = getDisplayedMesh3d(threedEditor, nodeId, {
            allowSingleFace: wasSelected,
            allowObject3d: true,
          });
          if (displayed) {
            faceIndex = locateHitFaceOnMesh3d(displayed, firstHit, camera);
            facesEdges = getMesh3dFacesEdges(displayed.mesh);
          }
        }
        if (faceIndex >= 0 || pieceId) {
          const { selectedItems: selected, selectedPartIds } =
            store.getState().selection;
          // Read before the selection below: the faces the clicks selected.
          const selectedFaceIndices =
            selected.length === 1 && selected[0].id === nodeId
              ? getSelectedMesh3dParts(selected[0], selectedPartIds)
                  .filter((part) => part.partType === MESH3D_FACE_PART)
                  .map((part) => part.faceIndex)
              : [];
          if (selected.length !== 1 || selected[0].id !== nodeId) {
            dispatch(
              setSelectedItem({
                id: nodeId,
                nodeId,
                type: "NODE",
                nodeType,
                annotationType,
                listingId,
                annotationTemplateId: owner.userData.annotationTemplateId,
              })
            );
            dispatch(setShowAnnotationsProperties(true));
          }
          clearFaceStipple();
          if (pieceId) {
            selectMesh3dPart({
              dispatch,
              getState: store.getState,
              partId: pieceId,
            });
          } else {
            selectMesh3dComponent({
              dispatch,
              annotationId: nodeId,
              faceIndex,
              ...getMesh3dFacesBorderParts(
                facesEdges,
                faceIndex,
                selectedFaceIndices
              ),
            });
          }
          dispatch(clearSubSelection());
          return;
        }
        // No face found on the annotation the gesture addresses: nothing to
        // add, and no camera move.
        if (wasSelected) return;
      }

      // The owning basemap of the closest hit, image mesh or annotation alike:
      // both hang under the basemap group, which carries the id. A hit
      // belonging to no basemap (maille, scene-root object3D) resolves to null
      // and the double-click does nothing.
      let baseMapId = null;
      for (const intersect of intersects) {
        let ancestor = intersect.object;
        while (ancestor && !ancestor.userData?.baseMapId)
          ancestor = ancestor.parent;
        if (ancestor?.userData?.baseMapId) {
          baseMapId = ancestor.userData.baseMapId;
          break;
        }
      }
      if (!baseMapId) return;

      // Frame BEFORE the dispatch: changing the main basemap makes
      // useAutoLoadMapsInThreedEditor rebuild the scene (the groups are
      // recreated). The world-space box stays valid across that rebuild —
      // the placement doesn't change.
      const group = sceneManager.imagesManager?.getGroup(baseMapId);
      const frame = getBaseMapPlaneFrame(group);

      selectMainBaseMap(baseMapId);
      if (frame) threedEditor.fitToBox3Facing(frame.box, frame.normal);
    },
    [
      rendererIsReady,
      isThreedViewer,
      selectMainBaseMap,
      dispatch,
      store,
      clearFaceStipple,
      raycastScene,
    ]
  );

  // Helper to check if an event target is within a MUI Popper or portal
  const isWithinPopper = useCallback((event) => {
    if (!event || !event.target) return false;

    // Use composedPath to get all elements in the event path (including portals)
    const path = event.composedPath ? event.composedPath() : [];

    // Check all elements in the path
    for (const element of path) {
      if (!element || typeof element.classList === "undefined") continue;

      // Check for MUI Popper classes
      const classList = element.classList;
      if (classList) {
        for (const className of classList) {
          if (
            className.includes("MuiPopper") ||
            className.includes("MuiPaper") ||
            className.includes("MuiBox")
          ) {
            // Additional check: make sure it's actually a popper, not just any MUI component
            if (
              className.includes("MuiPopper") ||
              element.closest?.(".MuiPopper-root")
            ) {
              return true;
            }
          }
        }
      }
    }

    // Fallback: check the target and its parents
    let current = event.target;
    while (current && current !== document.body) {
      const classList = current.classList;
      if (classList) {
        for (const className of classList) {
          if (className.includes("MuiPopper")) {
            return true;
          }
        }
      }
      if (current.closest && current.closest(".MuiPopper-root")) {
        return true;
      }
      current = current.parentElement;
    }

    return false;
  }, []);

  // Lasso helpers ---------------------------------------------------------

  // Lasso hit-test of an annotation / maille 3D object against the client
  // rect (`rect.mode` = WINDOW | CROSSING, see box3HitsLassoRect). Returns
  // false if the object has no renderable geometry (e.g. an OBJECT_3D
  // placeholder whose GLB hasn't loaded yet).
  const objectHitsLassoRect = useCallback(
    (object3D, camera, canvasRect, rect, plane = null) => {
      // Imported vectors of a base map are read-only (attachVectorPackToBaseMapGroup).
      if (object3D?.userData?.isReadOnlyVector) return false;
      const box = new Box3();
      box.makeEmpty();
      box.setFromObject(object3D);
      if (box.isEmpty() || !isFinite(box.min.x)) return false;
      // Center-based heuristic: drop the annotation when its bbox center is
      // hidden by the clipping plane (an annotation whose center is clipped
      // but whose edges peek through is excluded).
      if (plane) {
        const center = new Vector3();
        box.getCenter(center);
        if (!isWorldPointVisible(plane, center)) return false;
      }
      return box3HitsLassoRect({ box, camera, canvasRect, rect });
    },
    []
  );

  // COTE / RULER groups (ThreedCoteAnnotations / ThreedRulerAnnotations) are
  // not in annotationsObjectsMap; they publish `userData.lassoPoints`
  // (parent-local: measured points, dimension-line ends, value cards).
  // CROSSING: the group is hit when ANY of them projects inside the rect — a
  // bbox center would miss a long ruler whose cards alone are lassoed.
  // WINDOW: every visible lasso point must project inside the rect.
  const dimensionGroupHitsRect = useCallback(
    (group, camera, canvasRect, rect, plane = null) => {
      const points = group?.userData?.lassoPoints;
      const parent = group?.parent;
      if (!points?.length || !parent) return false;
      const isWindow = rect.mode !== LASSO_MODE_CROSSING;
      const inRect = makeInRect(rect);
      const world = new Vector3();
      let seen = false;
      for (const p of points) {
        world.copy(p).applyMatrix4(parent.matrixWorld);
        if (plane && !isWorldPointVisible(plane, world)) continue;
        const client = projectWorldToClient(world, camera, canvasRect);
        const inside = Boolean(client) && inRect(client);
        if (!isWindow && inside) return true;
        if (isWindow && !inside) return false;
        seen = true;
      }
      return isWindow && seen;
    },
    []
  );

  // Collect the dimension groups (visible, with a nodeId) hit by `rect`,
  // keyed by annotation id.
  const collectDimensionGroupsInRect = useCallback(
    (camera, canvasRect, rect, plane) => {
      const hits = new Map();
      for (const group of getDimensionGroups()) {
        if (!group || group.visible === false) continue;
        const nodeId = group.userData?.nodeId;
        if (!nodeId || hits.has(nodeId)) continue;
        if (dimensionGroupHitsRect(group, camera, canvasRect, rect, plane)) {
          hits.set(nodeId, group);
        }
      }
      return hits;
    },
    [dimensionGroupHitsRect]
  );

  // Restore the lasso preview of every dimension group (thin lines again).
  // Returns true when something was restored (the caller re-renders).
  const clearDimensionLassoPreview = useCallback(() => {
    if (lassoLiveDimensionIdsRef.current.size === 0) return false;
    for (const group of getDimensionGroups()) {
      if (lassoLiveDimensionIdsRef.current.has(group?.userData?.nodeId)) {
        setDimensionGroupLassoHover(group, false);
      }
    }
    lassoLiveDimensionIdsRef.current = new Set();
    return true;
  }, []);

  // Imperatively diff the set of annotations whose center is inside the
  // current lasso rect against the previously-shown set, and toggle their
  // material between HOVER (inside) and their normal non-hover state
  // (outside). No React state is touched — re-rendering MainThreedEditor on
  // every pointermove during the drag would re-fire
  // useAutoLoadAnnotationsInThreedEditor and destroy + recreate every 3D
  // object.
  const runLassoLivePreview = useCallback(() => {
    lassoPreviewRafRef.current = null;
    const rect = lassoRectRef.current;
    if (!rect) return;

    const editor = threedEditorRef.current;
    const camera = editor?.sceneManager?.camera;
    const renderer = editor?.sceneManager?.renderer;
    const map = editor?.sceneManager?.annotationsManager?.annotationsObjectsMap;
    if (!camera || !renderer || !map) return;

    const canvasRect = renderer.domElement.getBoundingClientRect();
    const plane = getActiveClippingPlane(editor?.sceneManager);

    // Mailles hit by the rect (MESHES viewer only — empty elsewhere).
    const mesh3dGroups = collectMesh3dGroups();
    const newMesh3dSet = new Set();
    mesh3dGroups.forEach((group, mesh3dId) => {
      if (group.visible === false) return;
      if (objectHitsLassoRect(group, camera, canvasRect, rect, plane)) {
        newMesh3dSet.add(mesh3dId);
      }
    });

    // Annotations hit by the rect. Mirrors the commit rule (mailles win over
    // annotations): when mailles are hit, no annotation previews as green.
    const newSet = new Set();
    if (newMesh3dSet.size === 0) {
      for (const id in map) {
        const object = map[id];
        if (!object || object.visible === false) continue;
        // scan base maps are a backdrop: never lasso-selected in 3D.
        if (object.userData?.isDecor) continue;
        if (objectHitsLassoRect(object, camera, canvasRect, rect, plane)) {
          newSet.add(id);
        }
      }
    }

    let changed = false;
    const prev = lassoLiveIdsRef.current;
    // Newly entered → green
    for (const id of newSet) {
      if (!prev.has(id)) {
        applyAnnotationMaterialState(map[id], STATE_HOVER);
        changed = true;
      }
    }
    // Newly left → restore non-hover state (DIM if a selection exists and id
    // not in it, else NONE). Note the "current" selection is the one BEFORE
    // the lasso commits; that's exactly the state we want during preview.
    for (const id of prev) {
      if (!newSet.has(id)) {
        applyAnnotationMaterialState(map[id], getStateForId(id, false));
        changed = true;
      }
    }
    lassoLiveIdsRef.current = newSet;

    const prevMesh3d = lassoLiveMesh3dIdsRef.current;
    for (const id of newMesh3dSet) {
      if (!prevMesh3d.has(id)) {
        const group = mesh3dGroups.get(id);
        if (group) setMesh3dGroupLassoHover(group, true);
        changed = true;
      }
    }
    for (const id of prevMesh3d) {
      if (!newMesh3dSet.has(id)) {
        const group = mesh3dGroups.get(id);
        if (group) setMesh3dGroupLassoHover(group, false);
        changed = true;
      }
    }
    lassoLiveMesh3dIdsRef.current = newMesh3dSet;

    // COTE / RULER groups (same "mailles win" rule): bold line while inside.
    const dimensionHits =
      newMesh3dSet.size === 0
        ? collectDimensionGroupsInRect(camera, canvasRect, rect, plane)
        : new Map();
    const prevDimension = lassoLiveDimensionIdsRef.current;
    const newDimensionSet = new Set(dimensionHits.keys());
    dimensionHits.forEach((group, id) => {
      if (!prevDimension.has(id)) {
        setDimensionGroupLassoHover(group, true);
        changed = true;
      }
    });
    if ([...prevDimension].some((id) => !newDimensionSet.has(id))) {
      for (const group of getDimensionGroups()) {
        const id = group?.userData?.nodeId;
        if (prevDimension.has(id) && !newDimensionSet.has(id)) {
          setDimensionGroupLassoHover(group, false);
          changed = true;
        }
      }
    }
    lassoLiveDimensionIdsRef.current = newDimensionSet;

    if (changed) editor.renderScene?.();
  }, [getStateForId, objectHitsLassoRect, collectDimensionGroupsInRect]);

  const finalizeLasso = useCallback(() => {
    const startCoords = lassoStartRef.current;
    const rect = lassoRectRef.current;

    // Always re-enable orbit controls and clear visual state.
    const controls =
      threedEditorRef.current?.sceneManager?.controlsManager?.orbitControls;
    if (controls) controls.enabled = orbitWasEnabledRef.current;
    lassoStartRef.current = null;
    lassoRectRef.current = null;
    lassoOverlayRef.current?.clear();

    // Cancel any pending preview tick and restore items currently shown as
    // green. The dimmer effect will re-apply correct state right after the
    // selection dispatch below; this restoration just avoids a 1-frame flash
    // for items that were green during the drag.
    if (lassoPreviewRafRef.current != null) {
      cancelAnimationFrame(lassoPreviewRafRef.current);
      lassoPreviewRafRef.current = null;
    }
    if (lassoLiveIdsRef.current.size > 0) {
      const map =
        threedEditorRef.current?.sceneManager?.annotationsManager
          ?.annotationsObjectsMap || {};
      for (const id of lassoLiveIdsRef.current) {
        const obj = map[id];
        if (obj) applyAnnotationMaterialState(obj, getStateForId(id, false));
      }
      lassoLiveIdsRef.current = new Set();
      threedEditorRef.current?.renderScene?.();
    }
    if (lassoLiveMesh3dIdsRef.current.size > 0) {
      const groups = collectMesh3dGroups();
      for (const id of lassoLiveMesh3dIdsRef.current) {
        const group = groups.get(id);
        if (group) setMesh3dGroupLassoHover(group, false);
      }
      lassoLiveMesh3dIdsRef.current = new Set();
      threedEditorRef.current?.renderScene?.();
    }
    if (clearDimensionLassoPreview()) {
      threedEditorRef.current?.renderScene?.();
    }

    if (!startCoords || !rect) return;
    // Treat tiny rectangles as a click (not a lasso) — handlePointerUp will
    // forward to handleClick which already handles shift+click.
    if (rect.width < 5 && rect.height < 5) return;

    const editor = threedEditorRef.current;
    const camera = editor?.sceneManager?.camera;
    const renderer = editor?.sceneManager?.renderer;
    const manager = editor?.sceneManager?.annotationsManager;
    if (!camera || !renderer || !manager) return;

    const canvasRect = renderer.domElement.getBoundingClientRect();
    const map = manager.annotationsObjectsMap || {};
    const plane = getActiveClippingPlane(editor?.sceneManager);

    const annotationItems = [];
    Object.values(map).forEach((object) => {
      if (!object || object.visible === false) return;
      if (object.userData?.isDecor) return; // scan base maps (backdrop)
      if (!objectHitsLassoRect(object, camera, canvasRect, rect, plane)) return;
      const {
        nodeId,
        nodeType,
        annotationType,
        listingId,
        annotationTemplateId,
      } = object.userData || {};
      if (!nodeId) return;
      annotationItems.push({
        id: nodeId,
        nodeId,
        type: "NODE",
        nodeType,
        annotationType,
        listingId,
        annotationTemplateId,
      });
    });

    // COTE / RULER groups live outside annotationsObjectsMap: same item
    // shape, hit by any of their lasso points.
    collectDimensionGroupsInRect(camera, canvasRect, rect, plane).forEach(
      (group, nodeId) => {
        const { nodeType, annotationType, listingId, annotationTemplateId } =
          group.userData || {};
        annotationItems.push({
          id: nodeId,
          nodeId,
          type: "NODE",
          nodeType,
          annotationType,
          listingId,
          annotationTemplateId,
        });
      }
    );

    // Mailles are lasso candidates whenever they are in the scene (MESHES
    // viewer — collectMesh3dGroups is empty elsewhere). Maille groups are the
    // parents of the published face meshes; their bbox follows the annotation
    // rule.
    const mesh3dItems = [];
    collectMesh3dGroups().forEach((group, mesh3dId) => {
      if (group.visible === false) return;
      if (!objectHitsLassoRect(group, camera, canvasRect, rect, plane)) return;
      mesh3dItems.push({
        id: mesh3dId,
        nodeId: mesh3dId,
        type: "NODE",
        nodeType: "MESH3D",
      });
    });

    // Annotations AND mailles: a mixed lasso keeps both. The multi-selection
    // popper then shows one section per kind (PopperEditAnnotations +
    // its « Mailles » section, see ThreedPopperEditAnnotations).
    const newItems = [...annotationItems, ...mesh3dItems];

    // Lasso replaces the selection (matches the 2D editor).
    dispatch(setSelectedItems(newItems));
    dispatch(setSelectedNode(null));
    if (newItems.length > 0) {
      const anchor = { x: startCoords.x, y: startCoords.y };
      dispatch(setAnnotationToolbarPosition(anchor));
      dispatch(setAnnotationsToolbarPosition(anchor));
    } else {
      dispatch(setAnnotationToolbarPosition(null));
      dispatch(setAnnotationsToolbarPosition(null));
    }
  }, [
    dispatch,
    objectHitsLassoRect,
    getStateForId,
    collectDimensionGroupsInRect,
    clearDimensionLassoPreview,
  ]);

  // Handle pointer down to detect drags
  const handlePointerDown = useCallback(
    (event) => {
      // Don't start drag tracking if clicking on popper
      if (isWithinPopper(event)) {
        return;
      }
      // Drawing mode owns the pointer (it re-anchors the orbit point itself —
      // see useDrawingPointerHandlers.onPointerDown).
      if (drawingActiveRef.current) {
        return;
      }
      // Move / rotate base-map modes own the pointer (their own drag
      // tracking). Same for the annotation move / rotate modes.
      if (
        moveBaseMapActiveRef.current ||
        sectionBaseMapPlacementActiveRef.current ||
        rotateBaseMapActiveRef.current ||
        axesPlacementActiveRef.current
      ) {
        return;
      }
      if (
        moveAnnotationActiveRef.current ||
        rotateAnnotationActiveRef.current
      ) {
        return;
      }
      isDraggingRef.current = false;
      dragStartRef.current = { x: event.clientX, y: event.clientY };

      // Orbit or pan gesture (any button the navigation preset maps to
      // ROTATE / TRUCK — see ControlsManager.isPivotGesture): set the orbit
      // point to the point under the cursor so the camera rotates around it
      // (not the screen center) and a pan keeps the grabbed point under the
      // cursor, then hands it back as the orbit point. camera-controls'
      // setOrbitPoint preserves the current view, so there is no jump —
      // harmless for a plain selection click too. Skipped for the shift+lasso
      // branch below.
      // Shift+press on a sub-selected vertex / edge is a height drag
      // (useVertexDragPointerHandlers), not a lasso.
      const isLasso =
        event.shiftKey &&
        event.button === 0 &&
        editorModeRef.current !== "BASEMAP_POSITION" &&
        !wouldVertexDragGrab(event);
      const controlsManager =
        threedEditorRef.current?.sceneManager?.controlsManager;
      if (!isLasso && controlsManager?.isPivotGesture(event)) {
        controlsManager.updateRotationPivotFromEvent(event);
      }

      // Base maps grid: no lasso over the table (the orbit point above still
      // follows the cursor).
      if (baseMapsGridActiveRef.current) return;

      // Shift+left button starts a lasso. Disable OrbitControls during the drag
      // so the camera doesn't rotate, and remember its previous state so we can
      // restore it on release. Skipped in BASEMAP_POSITION (gizmo owns the
      // pointer).
      if (isLasso) {
        lassoStartRef.current = { x: event.clientX, y: event.clientY };
        lassoRectRef.current = {
          x: event.clientX,
          y: event.clientY,
          width: 0,
          height: 0,
        };
        lassoOverlayRef.current?.setRect(lassoRectRef.current);
        const controls =
          threedEditorRef.current?.sceneManager?.controlsManager?.orbitControls;
        if (controls) {
          orbitWasEnabledRef.current = controls.enabled;
          controls.enabled = false;
        }
        // Drop any pre-existing hover state so it doesn't stay stuck green
        // while the lasso preview is in charge.
        if (prevHoveredObjectRef.current) {
          const prevId = prevHoveredObjectRef.current.userData?.nodeId;
          applyAnnotationMaterialState(
            prevHoveredObjectRef.current,
            getStateForId(prevId, false)
          );
          prevHoveredObjectRef.current = null;
        }
        lastHoveredIdRef.current = null;
        tooltipApiRef.current?.clear();
        clearFaceHoverOverlay();
      }
    },
    [isWithinPopper, getStateForId, clearFaceHoverOverlay]
  );

  // Handle pointer move to detect if user is dragging
  const handlePointerMove = useCallback(
    (event) => {
      // Don't track drag if pointer is over popper
      if (isWithinPopper(event)) {
        return;
      }
      if (dragStartRef.current.x !== 0 || dragStartRef.current.y !== 0) {
        const dx = Math.abs(event.clientX - dragStartRef.current.x);
        const dy = Math.abs(event.clientY - dragStartRef.current.y);
        if (dx > 5 || dy > 5) {
          isDraggingRef.current = true;
        }
      }
      // Update lasso rectangle during shift+drag.
      if (lassoStartRef.current) {
        const startX = lassoStartRef.current.x;
        const startY = lassoStartRef.current.y;
        const x = Math.min(startX, event.clientX);
        const y = Math.min(startY, event.clientY);
        const width = Math.abs(event.clientX - startX);
        const height = Math.abs(event.clientY - startY);
        // AutoCAD-like: left → right = WINDOW, right → left = CROSSING (see
        // lassoMode). Carried by the rect so the overlay style, the live
        // preview and the commit all follow the same mode.
        const mode = getLassoMode(startX, event.clientX);
        lassoRectRef.current = { x, y, width, height, mode };
        lassoOverlayRef.current?.setRect(lassoRectRef.current);
        // Coalesce live-preview passes into a single rAF tick so we don't
        // re-project every annotation on every pixel of pointermove.
        if (lassoPreviewRafRef.current == null) {
          lassoPreviewRafRef.current =
            requestAnimationFrame(runLassoLivePreview);
        }
      }
    },
    [isWithinPopper, runLassoLivePreview]
  );

  // Hover raycast — runs inside requestAnimationFrame to coalesce moves.
  // Important: we MUST NOT trigger a React state change on MainThreedEditor
  // here. Doing so re-runs `useAutoLoadAnnotationsInThreedEditor`, which
  // calls `loadAnnotations` and destroys + recreates every annotation 3D
  // object. The GLB then re-loads asynchronously, leaving the placeholder
  // empty at the moment we try to apply the highlight. Tooltip state lives
  // inside ThreedHoverTooltip (imperative API via tooltipApiRef).
  const runHoverRaycast = useCallback(() => {
    hoverRafRef.current = null;
    const event = lastPointerEventRef.current;
    if (!event) return;

    // While a lasso drag is in progress the live preview owns the green
    // state — let it manage which objects are highlighted. Running the hover
    // un-hover path here would overwrite the lasso preview when the cursor
    // moves off an object that's still inside the rect.
    if (lassoStartRef.current) return;
    // A vertex height drag owns the pointer (useVertexDragPointerHandlers).
    if (isVertexDragGestureActive()) return;
    // Hover highlight is always on — except in BASEMAP_POSITION (pointer
    // reserved for the transform gizmo), in meshing and extrude modes and
    // with the « Pinceau » armed, which run their own hover (stipple / line +
    // cursor helper) in their pointer-handler hooks, and in walk mode
    // (pointer locked: client coords are frozen, the camera moves). The
    // brush is read from the store: no re-render of this component.
    if (
      editorModeRef.current === "BASEMAP_POSITION" ||
      meshingActiveRef.current ||
      extrudeActiveRef.current ||
      isolateFaceActiveRef.current ||
      mergeFacesActiveRef.current ||
      intersectActiveRef.current ||
      vertexOffsetActiveRef.current ||
      walkActiveRef.current ||
      placementActiveRef.current ||
      moveBaseMapActiveRef.current ||
      sectionBaseMapPlacementActiveRef.current ||
      rotateBaseMapActiveRef.current ||
      axesPlacementActiveRef.current ||
      moveAnnotationActiveRef.current ||
      rotateAnnotationActiveRef.current ||
      baseMapsGridActiveRef.current ||
      selectIsMeshBrushActive(store.getState()) ||
      selectIsSurfaceLayoutActive(store.getState())
    ) {
      if (prevHoveredObjectRef.current) {
        const prevId = prevHoveredObjectRef.current.userData?.nodeId;
        applyAnnotationMaterialState(
          prevHoveredObjectRef.current,
          getStateForId(prevId, false)
        );
        prevHoveredObjectRef.current = null;
        threedEditorRef.current?.renderScene?.();
      }
      lastHoveredIdRef.current = null;
      if (sectionMarkCursorRef.current) {
        sectionMarkCursorRef.current = false;
        const dom = threedEditorRef.current?.sceneManager?.renderer?.domElement;
        if (dom) dom.style.cursor = "";
      }
      // While meshing, useMeshingPointerHandlers owns the tooltip (the
      // hovered face piece and its surface).
      if (!meshingActiveRef.current) tooltipApiRef.current?.clear();
      clearSubHoverHelper();
      clearFaceHoverOverlay();
      return;
    }

    const threedEditor = threedEditorRef.current;
    if (!threedEditor || !rendererIsReady || !isThreedViewer) return;
    const sceneManager = threedEditor.sceneManager;
    const renderer = sceneManager?.renderer;
    const camera = sceneManager?.camera;
    const scene = sceneManager?.scene;
    if (!renderer || !camera || !scene) return;

    const domElement = renderer.domElement;
    const rect = domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    // Active clipping plane (null when clipping is off) — used by every picking
    // path below to ignore geometry hidden by the cut.
    const clippingPlane = getActiveClippingPlane(sceneManager);

    // Scene hits. Hatched fills: the hover goes through the gaps between the
    // lines, but only when nothing is being drawn / picked (this hover keeps
    // running while a drawing is in progress, where the full surface is the
    // support).
    const isPlainHover =
      !drawingActiveRef.current &&
      !subtractSourceAnnotationIdRef.current &&
      !subtractTargetAnnotationIdRef.current &&
      !sweepProfileAnnotationIdRef.current;
    const intersects = raycastScene(event, rect, { hatchGaps: isPlainHover });

    // Reference point under the cursor (« Point de repère » command): its
    // own tooltip, no annotation hover behind it.
    const referenceHit = isPlainHover
      ? pickReferencePointAtEvent(sceneManager, event, rect)
      : null;
    if (referenceHit) {
      if (prevHoveredObjectRef.current) {
        const prevId = prevHoveredObjectRef.current.userData?.nodeId;
        applyAnnotationMaterialState(
          prevHoveredObjectRef.current,
          getStateForId(prevId, false)
        );
        prevHoveredObjectRef.current = null;
        threedEditor.renderScene?.();
      }
      lastHoveredIdRef.current = null;
      lastHoveredPartKeyRef.current = null;
      clearSubHoverHelper();
      clearFaceStipple();
      clearMeshEdgeHover();
      clearPaintHover();
      domElement.style.cursor = "pointer";
      referencePointCursorRef.current = true;
      const containerRect = containerRef.current?.getBoundingClientRect();
      if (containerRect) {
        tooltipApiRef.current?.setText(
          getReferencePointTooltip(referenceHit.point),
          event.clientX - containerRect.left + 15,
          event.clientY - containerRect.top + 15
        );
      }
      return;
    }
    if (referencePointCursorRef.current) {
      referencePointCursorRef.current = false;
      domElement.style.cursor = "";
      tooltipApiRef.current?.clear();
    }

    // Painted part under the cursor: its own helper + tooltip (painting
    // template, « Arête · 3,20 ml »), no host hover / sub-element hover.
    const paintHit = isPlainHover
      ? pickPaintUnderCursor(event, rect, intersects)
      : null;
    if (paintHit) {
      if (prevHoveredObjectRef.current) {
        const prevId = prevHoveredObjectRef.current.userData?.nodeId;
        applyAnnotationMaterialState(
          prevHoveredObjectRef.current,
          getStateForId(prevId, false)
        );
        prevHoveredObjectRef.current = null;
        threedEditor.renderScene?.();
      }
      lastHoveredIdRef.current = null;
      lastHoveredPartKeyRef.current = null;
      clearSubHoverHelper();
      clearFaceStipple();
      clearMeshEdgeHover();
      const paintKey = `${paintHit.paintId}:${paintHit.object.userData.clip ? JSON.stringify(paintHit.object.userData.clip) : ""}`;
      if (paintKey !== paintHoverRef.current.key) {
        clearPaintHover();
        const helper = buildMeshPaintHoverHelper(paintHit.object, {
          domElement,
        });
        if (helper) {
          helper.attach(scene);
          paintHoverRef.current = { helper, key: paintKey };
          threedEditor.renderScene?.();
        }
      }
      const containerRect = containerRef.current?.getBoundingClientRect();
      if (containerRect) {
        const { qties, partType, annotationTemplateId, hostAnnotationId } =
          paintHit.object.userData;
        paintTooltipShownRef.current = true;
        tooltipApiRef.current?.setPaint(
          {
            paintId: paintHit.paintId,
            partType,
            annotationTemplateId,
            hostAnnotationId,
            qties: qties ?? null,
          },
          event.clientX - containerRect.left + 15,
          event.clientY - containerRect.top + 15
        );
      }
      return;
    }
    clearPaintHover();
    // Leaving a painted part: its tooltip goes with it. The paint hover
    // resets lastHoveredIdRef to null, so leaving towards the empty space
    // (hit id null as well) would never reach the tooltip clear below.
    if (paintTooltipShownRef.current) {
      paintTooltipShownRef.current = false;
      tooltipApiRef.current?.clear();
    }

    // A flat line of ANOTHER annotation drawn on the selected one wins over
    // the selected annotation's own edge / segment under the cursor.
    const soloId = getSoloSelectedAnnotationId();
    const lineOfOtherWins =
      isLineObject(intersects[0]?.object) &&
      getAnnotationNodeId(intersects[0].object) !== soloId;

    // Sub-element hover (vertex / edge of the currently-selected annotation).
    // Runs before the regular face hover so the user gets fluo-green vertex /
    // edge feedback immediately after selecting a face.
    if (soloId && !lineOfOtherWins) {
      const annoObject =
        sceneManager?.annotationsManager?.annotationsObjectsMap?.[soloId];
      if (annoObject?.userData?.vertexRefs?.length) {
        const cursor = { x: event.clientX, y: event.clientY };
        const vertexHit = findClosestVertexToCursor(
          annoObject,
          cursor,
          camera,
          rect,
          12,
          clippingPlane
        );
        const edgeHit = vertexHit
          ? null
          : findClosestEdgeToCursor(
              annoObject,
              cursor,
              camera,
              rect,
              8,
              clippingPlane
            );
        // An element that is already sub-selected keeps its yellow helper:
        // the green hover over it would hide that it is selected (and so
        // draggable) — hovered or not, only the selected ones move.
        const refs = annoObject.userData.vertexRefs;
        const hoveredPointIds = vertexHit
          ? [refs[vertexHit.index]?.pointId]
          : edgeHit
            ? [refs[edgeHit.indexA]?.pointId, refs[edgeHit.indexB]?.pointId]
            : [];
        const hoveredKind = vertexHit ? "VERTEX" : "EDGE";
        const subSelection = store.getState().threedEditor.subSelection;
        const hoverIsSelected =
          hoveredPointIds.length > 0 &&
          subSelection.annotationId === soloId &&
          (subSelection.items || []).some(
            (item) =>
              item.kind === hoveredKind &&
              item.pointIds.length === hoveredPointIds.length &&
              hoveredPointIds.every((id) => item.pointIds.includes(id))
          );
        const nextKey = vertexHit
          ? `V:${vertexHit.index}:${hoverIsSelected}`
          : edgeHit
            ? `E:${edgeHit.indexA}-${edgeHit.indexB}:${hoverIsSelected}`
            : null;
        if (nextKey !== subHoverKeyRef.current) {
          if (subHoverHelperRef.current) {
            disposeSubSelectionHelper(subHoverHelperRef.current);
            subHoverHelperRef.current = null;
          }
          if (hoverIsSelected) {
            // No green helper: the yellow one stays visible.
          } else if (vertexHit) {
            const helper = buildVertexHelper(annoObject, vertexHit.index);
            if (helper) scene.add(helper);
            subHoverHelperRef.current = helper;
          } else if (edgeHit) {
            const helper = buildEdgeHelper(
              annoObject,
              edgeHit.indexA,
              edgeHit.indexB
            );
            if (helper) scene.add(helper);
            subHoverHelperRef.current = helper;
          }
          subHoverKeyRef.current = nextKey;
          threedEditor.renderScene?.();
        }
        if (vertexHit || edgeHit) {
          // Vertex/edge hover takes precedence — clear face hover state and
          // tooltip, return early.
          if (prevHoveredObjectRef.current) {
            const prevId = prevHoveredObjectRef.current.userData?.nodeId;
            applyAnnotationMaterialState(
              prevHoveredObjectRef.current,
              getStateForId(prevId, false)
            );
            prevHoveredObjectRef.current = null;
            threedEditor.renderScene?.();
          }
          lastHoveredIdRef.current = null;
          tooltipApiRef.current?.clear();
          clearFaceHoverOverlay();
          return;
        }
      }
    }
    // No sub-element hover this tick — make sure any leftover hover helper
    // is cleared.
    if (subHoverHelperRef.current) {
      disposeSubSelectionHelper(subHoverHelperRef.current);
      subHoverHelperRef.current = null;
      subHoverKeyRef.current = null;
      threedEditor.renderScene?.();
    }

    let hit = null;
    let hitIntersect = null;
    let mesh3dIntersect = null;
    // Face of a GLB scene (scan base map kept as a model, see
    // attachScene3dGlbToBaseMapGroup): like a maille, no recolor / tooltip
    // but the face-level stipple highlight. An annotation lying ON that face
    // (painted with the « Pinceau ») is coplanar with it — the distance sort
    // is unstable between the two, so the annotation still wins within 1 cm
    // behind the scene hit.
    let sceneIntersect = null;
    for (const intersect of intersects) {
      if (sceneIntersect && intersect.distance > sceneIntersect.distance + 0.01)
        break;
      let object = intersect.object;
      if (object?.userData?.isScene3dGlb) {
        if (!sceneIntersect) sceneIntersect = intersect;
        continue;
      }
      while (object) {
        // Maille (3D mesh cell) face: no annotation recolor/tooltip, but it
        // gets the same face-level stipple highlight (see overlay block).
        if (object.userData?.isMesh3d && object.userData?.mesh3dId) {
          mesh3dIntersect = intersect;
          break;
        }
        if (object.userData?.nodeId) {
          hit = object;
          hitIntersect = intersect;
          break;
        }
        object = object.parent;
      }
      if (hit || mesh3dIntersect) break;
    }
    if (!hit && !mesh3dIntersect && sceneIntersect) {
      mesh3dIntersect = sceneIntersect;
    }

    const hitId = hit?.userData?.nodeId ?? null;

    // Section mark under the cursor: pointer cursor (line or decorations).
    const overSectionMark = hit?.userData?.annotationType === "BASE_MAP_LINK";
    if (overSectionMark !== sectionMarkCursorRef.current) {
      sectionMarkCursorRef.current = overSectionMark;
      domElement.style.cursor = overSectionMark ? "pointer" : "";
    }

    // Read from the store (not useSelector): MainThreedEditor must not
    // re-render on a settings change.
    const faceAngleDeg =
      store.getState().threedEditor.faceSelectionAngleDeg ??
      DEFAULT_FACE_ANGLE_DEG;

    // Mesh annotation: the hover addresses ONE face or edge of it — the
    // tooltip shows that part's own measures and a click selects it.
    // The facets of a curved sheet (folds up to the « Sélection de face »
    // angle) are one face: the whole surface, like the region of a regular
    // annotation and the part the « Pinceau » paints — its hidden facet
    // seams are not edges (getMesh3dObjectSurfaces).
    let meshPart = null; // { key, qties, edge?, faceIndex?, faceMeshes? }
    if (hit?.userData?.isAnnotationMesh3d && hitIntersect) {
      const surfaces = getMesh3dObjectSurfaces(hit, faceAngleDeg);
      const edge = pickMesh3dEdge(
        hit,
        { x: event.clientX, y: event.clientY },
        camera,
        rect,
        8,
        clippingPlane,
        surfaces?.isEdgeInsideSurface
      );
      const faceIndex = hitIntersect.object.userData?.mesh3dFaceIndex;
      if (edge) {
        // The continuous edge the piece belongs to (the rim of a curved
        // surface is cut into one piece per facet): highlighted and
        // measured whole.
        const chain = surfaces?.getEdgeChain(edge.a, edge.b);
        meshPart =
          chain?.edges.length > 1
            ? {
                key: `C${chain.id}x${chain.edges.length}@${faceAngleDeg}`,
                qties: { length: chain.length },
                edge,
                edgePositions: chain.worldPositions,
              }
            : {
                key: `E${edge.a}_${edge.b}`,
                qties: { length: edge.length },
                edge,
              };
      } else if (faceIndex !== undefined) {
        const surface = surfaces?.getSurface(faceIndex);
        meshPart =
          surface?.faceMeshes.length > 1
            ? {
                key: `S${surface.id}@${faceAngleDeg}`,
                faceIndex,
                qties: surface.qties,
                faceMeshes: surface.faceMeshes,
              }
            : {
                key: `F${faceIndex}`,
                faceIndex,
                qties: hitIntersect.object.userData.mesh3dFaceInfo ?? null,
              };
      }
    }
    const edgeHoverKey = meshPart?.edge ? `${hitId}:${meshPart.key}` : null;
    if (edgeHoverKey !== meshEdgeHoverRef.current.key) {
      clearMeshEdgeHover();
      if (meshPart?.edge) {
        const { pa, pb } = meshPart.edge;
        const helper = buildMesh3dEdgeLines(
          meshPart.edgePositions ?? [pa.x, pa.y, pa.z, pb.x, pb.y, pb.z],
          {
            color: MESH3D_PART_HOVER_COLOR,
            linewidth: MESH3D_EDGE_HOVER_WIDTH_PX,
            domElement,
          }
        );
        scene.add(helper);
        meshEdgeHoverRef.current = { helper, key: edgeHoverKey };
        threedEditor.renderScene?.();
      }
    }

    // Fat-line hits (Line2/LineSegments2, e.g. the POINT height trait) have no
    // faces to stipple — they keep the whole-object green recolor fallback.
    const isLineHit = !!(
      hitIntersect?.object?.isLine2 ||
      hitIntersect?.object?.isLineSegments2 ||
      hitIntersect?.object?.userData?.isAnnotationPointSprite ||
      hitIntersect?.object?.userData?.isSectionMarkSprite
    );
    const containerRect = containerRef.current?.getBoundingClientRect();

    // Regular annotation with several faces: the tooltip adds the measures of
    // the face under the cursor — the very region the hover stipples — below
    // the annotation totals. A single-face annotation gets none (they would
    // repeat the totals).
    let facePart = null; // { key, qties: { surface, perimeter } }
    if (hit && hitIntersect?.object?.isMesh && !meshPart && !isLineHit) {
      const faceMesh = hitIntersect.object;
      // A surface cut by its inner lines: the face is the ZONE under the
      // cursor (the ring around a loop, the loop), not the whole surface.
      const region = getInnerZoneFaceRegion(
        faceMesh,
        getFaceRegion(faceMesh.geometry, hitIntersect.faceIndex, {
          plane: !!faceMesh.userData?.hasSubtraction,
          angleDeg: faceAngleDeg,
        }),
        getInnerZoneHit({
          intersect: hitIntersect,
          sceneManager: threedEditor.sceneManager,
        })
      );
      if (region) {
        const key = `${faceMesh.uuid}:${faceAngleDeg}:${region.regionId}`;
        if (hoveredFaceQtiesRef.current.key !== key) {
          hoveredFaceQtiesRef.current = {
            key,
            qties:
              region.tris.length < countDisplayedTriangles(hit)
                ? getFaceRegionQties(faceMesh, region.tris, hit)
                : null,
          };
        }
        const { qties } = hoveredFaceQtiesRef.current;
        if (qties) facePart = { key, qties };
      }
    }
    // Label / arrow sprite of a section mark: its own tooltip (the base map
    // a click opens, MapTooltip `linkNav`).
    const linkNav = hitIntersect?.object?.userData?.isSectionMarkNav
      ? "1"
      : undefined;
    // Child of a component: same node id as its siblings (the component),
    // its own id refreshes the tooltip from one child to the next.
    const elementAnnotationId = hit?.userData?.elementAnnotationId;
    const partKey =
      meshPart?.key ??
      facePart?.key ??
      (linkNav ? "LINK_NAV" : (elementAnnotationId ?? null));

    if (hitId !== lastHoveredIdRef.current) {
      // Restore previous (no longer hovered). Selected → original; otherwise
      // dim if a selection exists, else original.
      if (prevHoveredObjectRef.current) {
        const prevId = prevHoveredObjectRef.current.userData?.nodeId;
        applyAnnotationMaterialState(
          prevHoveredObjectRef.current,
          getStateForId(prevId, false)
        );
        prevHoveredObjectRef.current = null;
      }
      if (hit) {
        // Selection wins over hover — selected annotations stay in their
        // original material even while hovered.
        applyAnnotationMaterialState(
          hit,
          getStateForId(hitId, true, isLineHit)
        );
        prevHoveredObjectRef.current = hit;
      }
      threedEditor.renderScene?.();

      lastHoveredIdRef.current = hitId;

      // Update tooltip via the child component's imperative API — no parent
      // re-render. ThreedHoverTooltip owns its own annotations subscription.
      if (hit && containerRect) {
        const { nodeId, nodeType, annotationType, listingId } = hit.userData;
        tooltipApiRef.current?.set(
          {
            nodeId,
            nodeType,
            annotationType,
            listingId,
            elementAnnotationId,
            partQties: meshPart?.qties ?? null,
            partType: meshPart ? (meshPart.edge ? "EDGE" : "FACE") : null,
            faceQties: facePart?.qties ?? null,
            linkNav,
          },
          event.clientX - containerRect.left + 15,
          event.clientY - containerRect.top + 15
        );
      } else {
        tooltipApiRef.current?.clear();
      }
    } else if (
      hit &&
      containerRect &&
      partKey !== lastHoveredPartKeyRef.current
    ) {
      // Same annotation, another face / edge: refresh the tooltip.
      const { nodeId, nodeType, annotationType, listingId } = hit.userData;
      tooltipApiRef.current?.set(
        {
          nodeId,
          nodeType,
          annotationType,
          listingId,
          elementAnnotationId,
          partQties: meshPart?.qties ?? null,
          partType: meshPart ? (meshPart.edge ? "EDGE" : "FACE") : null,
          faceQties: facePart?.qties ?? null,
          linkNav,
        },
        event.clientX - containerRect.left + 15,
        event.clientY - containerRect.top + 15
      );
    }
    lastHoveredPartKeyRef.current = partKey;

    // Face hover overlay maintenance — runs every tick, NOT only on hitId
    // change: moving to another face of the SAME annotation must rebuild the
    // overlay. Staying on the same face is a cheap key match (the region is
    // stamped in the adjacency cache), so nothing is rebuilt. Maille faces get
    // the same stipple as annotation faces.
    // A hovered mesh edge replaces the face stipple.
    // Selection wins over hover (as for the annotation recolor): a selected
    // face keeps its fluo-green dots (useMesh3dPartsHighlight) — the blue ones
    // would cover them, e.g. while drawing over it with the 3D Dessin tool.
    // Read from the store: no re-render on selection changes.
    const selectionState = store.getState();
    const selectedItem = selectSelectedItem(selectionState);
    const selectedPartIds = selectSelectedPartIds(selectionState);
    // Face under the cursor: carried by the hit mesh on a mesh annotation,
    // located on the displayed conversion for a regular one (or a mesh one
    // carved live: no face mesh left) — only looked up when that annotation
    // has selected faces.
    let hoveredFaceIndex = meshPart?.faceIndex;
    if (
      hoveredFaceIndex === undefined &&
      hit &&
      hitIntersect &&
      (!hit.userData?.isAnnotationMesh3d || hasCarvedSolid(hit)) &&
      selectedItem?.nodeId === hitId &&
      getSelectedMesh3dParts(selectedItem, selectedPartIds).some(
        (part) => part.partType === MESH3D_FACE_PART
      )
    ) {
      const displayed = getDisplayedMesh3d(threedEditor, hitId, {
        allowObject3d: true,
      });
      const located = displayed
        ? locateHitFaceOnMesh3d(displayed, hitIntersect, camera)
        : -1;
      if (located >= 0) hoveredFaceIndex = located;
    }
    // Face of a surface host under the cursor: the hover's region (same
    // angle as the selection), compared with the selected faces by region
    // id — a selected face is not stippled blue on top of its green.
    const hoveredPiece = hitIntersect?.object?.userData?.surfaceCutPiece;
    const isSelectedSurfaceFace =
      Number.isInteger(hoveredPiece) &&
      selectedItem?.nodeId === hitId &&
      (() => {
        const parts = getSelectedSurfacePieces(
          selectedItem,
          selectedPartIds
        ).filter((part) => part.pieceIndex === hoveredPiece);
        if (!parts.length) return false;
        if (parts.some((part) => part.seedTri === null)) return true;
        const hovered = getSurfaceFaceAtTriangle(
          hitIntersect.object,
          hitIntersect.faceIndex,
          faceAngleDeg
        );
        return (
          !!hovered &&
          parts.some(
            (part) =>
              getSurfaceFaceAtTriangle(
                hitIntersect.object,
                part.seedTri,
                faceAngleDeg
              )?.regionId === hovered.regionId
          )
        );
      })();
    const isSelectedMeshFace =
      (hoveredFaceIndex !== undefined &&
        isMesh3dFaceSelected(
          selectedItem,
          selectedPartIds,
          hitId,
          hoveredFaceIndex
        )) ||
      isSelectedSurfaceFace;
    const overlayIntersect =
      mesh3dIntersect ||
      (hit && !isLineHit && !meshPart?.edge && !isSelectedMeshFace
        ? hitIntersect
        : null);
    if (!overlayIntersect) {
      clearFaceStipple();
    } else if (
      meshPart?.faceMeshes &&
      overlayIntersect === hitIntersect &&
      !mesh3dIntersect
    ) {
      // Smooth surface of a mesh annotation: one stipple over all its
      // facets (sibling face meshes, one local frame), hung on the hit one.
      const hitObject = overlayIntersect.object;
      const key = `${hit.uuid}:${meshPart.key}`;
      if (key !== faceHoverKeyRef.current) {
        disposeFaceHoverOverlay(faceHoverOverlayRef.current);
        faceHoverOverlayRef.current = null;
        const overlay = buildMeshesHoverOverlay(meshPart.faceMeshes);
        if (overlay) {
          hitObject.add(overlay);
          faceHoverOverlayRef.current = overlay;
        }
        faceHoverKeyRef.current = key;
        threedEditor.renderScene?.();
      }
    } else {
      const hitObject = overlayIntersect.object;
      // Plane mode on CSG-carved meshes: highlight the whole coplanar surface
      // (T-junctions break the edge-adjacency walk).
      // Read from the store (not useSelector): MainThreedEditor must not
      // re-render on a settings change, and the next hover tick picks the new
      // angle up on its own — the overlay key carries it.
      const angleDeg = faceAngleDeg;
      // A GLB scene highlights the planar face — the one the « Pinceau »
      // paints (meshBrushPick).
      // Narrowed to the inner zone under the cursor on a surface cut by
      // its inner lines (same region as the « Face » measures above).
      const region = getInnerZoneFaceRegion(
        hitObject,
        getFaceRegion(hitObject.geometry, overlayIntersect.faceIndex, {
          plane:
            !!hitObject.userData?.hasSubtraction ||
            !!hitObject.userData?.isScene3dGlb,
          angleDeg,
        }),
        getInnerZoneHit({
          intersect: overlayIntersect,
          sceneManager: threedEditor.sceneManager,
        })
      );
      const key = region
        ? `${hitObject.uuid}:${angleDeg}:${region.regionId}`
        : null;
      if (key !== faceHoverKeyRef.current) {
        disposeFaceHoverOverlay(faceHoverOverlayRef.current);
        faceHoverOverlayRef.current = null;
        if (region) {
          const overlay = buildFaceHoverOverlay(hitObject, region.tris);
          if (overlay) {
            hitObject.add(overlay);
            faceHoverOverlayRef.current = overlay;
          }
        }
        faceHoverKeyRef.current = key;
        threedEditor.renderScene?.();
      }
    }
  }, [
    rendererIsReady,
    isThreedViewer,
    store,
    getStateForId,
    getSoloSelectedAnnotationId,
    clearSubHoverHelper,
    clearFaceHoverOverlay,
    clearFaceStipple,
    clearMeshEdgeHover,
    clearPaintHover,
    raycastScene,
    pickPaintUnderCursor,
  ]);

  // Handle pointer move (drag tracking + schedule hover raycast)
  const handleHoverPointerMove = useCallback(
    (event) => {
      lastPointerEventRef.current = event;
      if (hoverRafRef.current == null) {
        hoverRafRef.current = requestAnimationFrame(runHoverRaycast);
      }
    },
    [runHoverRaycast]
  );

  // Reset hover when the pointer leaves the canvas. Also clears the
  // ephemeral sub-selection (vertex/edge) hover helper.
  const handlePointerLeave = useCallback(() => {
    lastPointerEventRef.current = null;
    if (hoverRafRef.current != null) {
      cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
    if (prevHoveredObjectRef.current) {
      const prevId = prevHoveredObjectRef.current.userData?.nodeId;
      applyAnnotationMaterialState(
        prevHoveredObjectRef.current,
        getStateForId(prevId, false)
      );
      prevHoveredObjectRef.current = null;
      threedEditorRef.current?.renderScene?.();
    }
    lastHoveredIdRef.current = null;
    tooltipApiRef.current?.clear();
    clearSubHoverHelper();
    clearFaceHoverOverlay();

    // Cancel any in-flight lasso so the rectangle doesn't stay stuck on
    // screen and OrbitControls is restored.
    if (lassoStartRef.current) {
      const controls =
        threedEditorRef.current?.sceneManager?.controlsManager?.orbitControls;
      if (controls) controls.enabled = orbitWasEnabledRef.current;
      lassoStartRef.current = null;
      lassoRectRef.current = null;
      lassoOverlayRef.current?.clear();

      if (lassoPreviewRafRef.current != null) {
        cancelAnimationFrame(lassoPreviewRafRef.current);
        lassoPreviewRafRef.current = null;
      }
      if (lassoLiveIdsRef.current.size > 0) {
        const map =
          threedEditorRef.current?.sceneManager?.annotationsManager
            ?.annotationsObjectsMap || {};
        for (const id of lassoLiveIdsRef.current) {
          const obj = map[id];
          if (obj) applyAnnotationMaterialState(obj, getStateForId(id, false));
        }
        lassoLiveIdsRef.current = new Set();
        threedEditorRef.current?.renderScene?.();
      }
      if (clearDimensionLassoPreview()) {
        threedEditorRef.current?.renderScene?.();
      }
    }
  }, [
    getStateForId,
    clearSubHoverHelper,
    clearFaceHoverOverlay,
    clearDimensionLassoPreview,
  ]);

  // Handle pointer up - if not dragging, treat as click
  const handlePointerUp = useCallback(
    (event) => {
      // A maille label card owns this gesture (select + in-plane drag, see
      // useMesh3dLabelDragHandlers): the sprite is invisible to the `.isMesh`
      // pick below, which would act on the geometry behind the card.
      if (isMesh3dLabelGestureActive() || isVertexDragGestureActive()) {
        if (lassoStartRef.current) finalizeLasso();
        isDraggingRef.current = false;
        dragStartRef.current = { x: 0, y: 0 };
        return;
      }

      // Check if the click target is within a MUI Popper
      // This prevents clicks on PopperEditAnnotation from triggering the raycaster
      if (isWithinPopper(event)) {
        isDraggingRef.current = false;
        dragStartRef.current = { x: 0, y: 0 };
        return;
      }

      // If a lasso was started on shift+down: finalize it (runs hit-test if
      // the drag was significant) and skip the click path.
      if (lassoStartRef.current) {
        const rect = lassoRectRef.current;
        const wasRealDrag = rect && (rect.width >= 5 || rect.height >= 5);
        finalizeLasso();
        if (wasRealDrag) {
          isDraggingRef.current = false;
          dragStartRef.current = { x: 0, y: 0 };
          return;
        }
        // Tiny shift+drag — fall through so handleClick handles it as a
        // shift+click toggle.
      }

      // The middle button only navigates (dolly / orbit): a middle click that
      // did not move must not select / deselect.
      if (!isDraggingRef.current && event.button !== 1) {
        // Check if the click target is within the renderer's DOM element
        // This prevents clicks on portals (like PopperEditAnnotation) from triggering the raycaster
        if (!threedEditorRef.current) {
          isDraggingRef.current = false;
          dragStartRef.current = { x: 0, y: 0 };
          return;
        }

        const renderer = threedEditorRef.current.sceneManager?.renderer;
        if (!renderer || !renderer.domElement) {
          isDraggingRef.current = false;
          dragStartRef.current = { x: 0, y: 0 };
          return;
        }

        const rendererElement = renderer.domElement;
        const clickTarget = event.target;

        // If the click is not on the renderer element or its children, ignore it
        // This handles cases where the click is on a portal (like MUI Popper)
        if (rendererElement.contains(clickTarget)) {
          // Treat as click only if it's on the renderer element
          handleClick(event);
        }
      }
      isDraggingRef.current = false;
      dragStartRef.current = { x: 0, y: 0 };
    },
    [handleClick, finalizeLasso]
  );

  // Add event listeners to renderer DOM element (only when THREED viewer is active)
  useEffect(() => {
    if (!rendererIsReady || !threedEditorRef.current || !isThreedViewer) return;

    const renderer = threedEditorRef.current.sceneManager?.renderer;
    if (!renderer || !renderer.domElement) return;

    const domElement = renderer.domElement;
    // The app menu (MenuCommandShortcuts) replaces the native context menu.
    // camera-controls only cancels it while its controls are enabled (not
    // during a lasso, walk mode, a camera transition…).
    const handleContextMenu = (event) => event.preventDefault();
    domElement.addEventListener("contextmenu", handleContextMenu);
    domElement.addEventListener("pointerdown", handlePointerDown);
    domElement.addEventListener("pointermove", handlePointerMove);
    domElement.addEventListener("pointermove", handleHoverPointerMove);
    domElement.addEventListener("pointerleave", handlePointerLeave);
    domElement.addEventListener("pointerup", handlePointerUp);
    domElement.addEventListener("dblclick", handleDoubleClick);

    return () => {
      domElement.removeEventListener("contextmenu", handleContextMenu);
      domElement.removeEventListener("pointerdown", handlePointerDown);
      domElement.removeEventListener("pointermove", handlePointerMove);
      domElement.removeEventListener("pointermove", handleHoverPointerMove);
      domElement.removeEventListener("pointerleave", handlePointerLeave);
      domElement.removeEventListener("pointerup", handlePointerUp);
      domElement.removeEventListener("dblclick", handleDoubleClick);
      if (hoverRafRef.current != null) {
        cancelAnimationFrame(hoverRafRef.current);
        hoverRafRef.current = null;
      }
      clearFaceHoverOverlay();
    };
  }, [
    rendererIsReady,
    handlePointerDown,
    handlePointerMove,
    handleHoverPointerMove,
    handlePointerLeave,
    handlePointerUp,
    handleDoubleClick,
    isThreedViewer,
    clearFaceHoverOverlay,
  ]);

  // Sub-selection persistent helper: rebuild whenever the subSelection key
  // changes. Reads the full sub-selection state at apply time to access the
  // pointIds / vertexIndex fields. The helper is added to the scene so it
  // overlays the annotation regardless of the basemap group transform.
  useEffect(() => {
    if (!rendererIsReady || !threedEditorRef.current) return;
    // Dispose any prior persistent helper.
    if (subSelectedHelperRef.current) {
      disposeSubSelectionHelper(subSelectedHelperRef.current);
      subSelectedHelperRef.current = null;
    }
    if (!subSelectionKey) {
      threedEditorRef.current.renderScene?.();
      return;
    }
    const sub = store.getState().threedEditor.subSelection;
    if (!sub?.annotationId) return;
    const annoObject =
      threedEditorRef.current.sceneManager?.annotationsManager
        ?.annotationsObjectsMap?.[sub.annotationId];
    if (!annoObject) return;
    // One helper per sub-selected element, addressed by point ids.
    const helper = buildSubSelectionHelpers(annoObject, sub.items);
    if (helper) {
      threedEditorRef.current.sceneManager.scene.add(helper);
      subSelectedHelperRef.current = helper;
    }
    threedEditorRef.current.renderScene?.();
  }, [subSelectionKey, subSelectionReadyTick, rendererIsReady, store]);

  // The sub-selected annotation was rebuilt: re-place its helpers.
  useEffect(() => {
    if (!rendererIsReady) return;
    const manager = threedEditorRef.current?.sceneManager?.annotationsManager;
    return manager?.subscribeAnnotationReady?.((ids) => {
      const id = store.getState().threedEditor.subSelection.annotationId;
      if (id && [...(ids || [])].includes(id)) {
        setSubSelectionReadyTick((tick) => tick + 1);
      }
    });
  }, [rendererIsReady, store]);

  // Cleanup the persistent helper on unmount / viewer switch.
  useEffect(() => {
    if (!isThreedViewer && subSelectedHelperRef.current) {
      disposeSubSelectionHelper(subSelectedHelperRef.current);
      subSelectedHelperRef.current = null;
      threedEditorRef.current?.renderScene?.();
    }
  }, [isThreedViewer]);

  // Reset hover when leaving the 3D viewer.
  useEffect(() => {
    if (!isThreedViewer && prevHoveredObjectRef.current) {
      const prevId = prevHoveredObjectRef.current.userData?.nodeId;
      applyAnnotationMaterialState(
        prevHoveredObjectRef.current,
        getStateForId(prevId, false)
      );
      prevHoveredObjectRef.current = null;
      lastHoveredIdRef.current = null;
      tooltipApiRef.current?.clear();
      threedEditorRef.current?.renderScene?.();
    }
  }, [isThreedViewer, getStateForId]);

  return (
    <Box
      data-image-capture-host="THREED"
      sx={{
        width: 1,
        height: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
      }}
    >
      <Box sx={{ width: 1, height: 1 }} ref={containerRef} />
      {webglUnavailable && isThreedViewer && <PanelWebglUnavailable />}
      {/* Mounted in 2D too: the editor stays alive off-screen and so does
          a loaded scan (inactive = no inspection, projection or overlay). */}
      {rendererIsReady && (
        <LocalScansGate
          editor={threedEditorRef.current}
          hidden={walkActive || captureFramingActive}
          inactive={!isThreedViewer}
        />
      )}
      {/* Fonds de plan module with its docked panel: the listings popper
          (which hosts the drawing helper) is not mounted, so the helper of a
          section mark tool (3D draw, « + fond de plan ») shows on its own. */}
      {isThreedViewer &&
        isBaseMapsModule &&
        leftPanelDocked &&
        !captureFramingActive &&
        (sectionLineThreedHelperActive ||
          offsetZoneMoveActive ||
          referencePointPlacementActive ||
          blockLocalFramePlacementActive ||
          blankBaseMapPlacementActive ||
          revolveActive ||
          rectOpeningActive) && (
          <PortalEditorFloatingPanels hidden={walkActive}>
            <PopperDrawingHelper />
          </PortalEditorFloatingPanels>
        )}
      {/* The helper REPLACES the listings panel while the mode is armed, same
          as the 2D chain in PopperMapListings (which is 2D-only). */}
      {isThreedViewer &&
        (!isBaseMapsModule || !leftPanelDocked) &&
        !dessinPanelDocked &&
        !dessinGridOpen &&
        !viewerPanelDocked &&
        !captureFramingActive &&
        !subtractPickActive &&
        !sweepPickActive && (
          /* Rendered in the layout-level host (over the top bar, under the
             editors' panels). Hidden (not unmounted) in walk mode, so the
             poppers keep their state. */
          <PortalEditorFloatingPanels hidden={walkActive || compactLayout}>
            <PopperMapListings />
            {/* Base maps list detached from the popper above. */}
            <PopperBaseMapsList />
            {/* Photos of the scene (right side). */}
            <PopperImages
              images={imageAnnotations}
              indexById={imageDisplayIndexById}
              anchorProjector={anchorProjector3d}
              anchorClickSelects
            />
          </PortalEditorFloatingPanels>
        )}
      {/* Photos in "print zones" mode: tiles along the 4 edges of the editor
          (not tied to the listings panel gates above). */}
      {isThreedViewer && !captureFramingActive && (
        <PortalEditorFloatingPanels hidden={walkActive}>
          <ImagesPrintZonesOverlay
            images={imageAnnotations}
            indexById={imageDisplayIndexById}
            anchorProjector={anchorProjector3d}
            anchorClickSelects
          />
        </PortalEditorFloatingPanels>
      )}
      {isThreedViewer && subtractPickActive && <PopperSubtractHelper />}
      {isThreedViewer && sweepPickActive && (
        <PopperSweepAlongLineHelper targetBaseMapId={sweepTargetBaseMapId} />
      )}
      {/* Edit toolbars: in the layout-level host (like the listings popper),
          so they can be dragged over the top bar and the commands toolbar. */}
      {isThreedViewer && (
        <PortalEditorFloatingPanels>
          <PopperEditAnnotation viewerKey="THREED" />
          <PopperScaleFigure />
          <PopperReferencePoint viewerKey="THREED" />
          <PopperEditBaseMap viewerKey="THREED" />
          <ThreedPopperEditAnnotations />
          <PopperEditMesh3d viewerKey="THREED" />
          <PopperEditMeshes3d viewerKey="THREED" />
        </PortalEditorFloatingPanels>
      )}
      {/* Quick-action row above the selected annotation (Dupliquer / Evider /
          Plus d'outils), like the 2D editor */}
      {/* Right click on an annotation: "change template" menu */}
      {/* "Evider" dialog requested from the toolbar above (the 2D editors
          host their own outlet while they are the active viewer) */}
      {isThreedViewer && (
        <DialogHollowOutAnnotationOutlet
          threedAnnotations={annotations ?? []}
        />
      )}
      {isThreedViewer && <ThreedImageModeOverlay annotations={annotations} />}
      {/* Scope without any base map: message + file drop → create a base map */}
      {isThreedViewer && <ThreedBaseMapFileDrop containerRef={containerRef} />}
      {isThreedViewer && <ThreedHoverTooltip ref={tooltipApiRef} />}
      {/* Altimetry under the cursor (same preference / badge as the 2D
          editor); hidden in walk mode (pointer locked) and under a capture
          framing. */}
      {isThreedViewer && (
        <CursorAltitudeThreed
          threedEditorRef={threedEditorRef}
          containerRef={containerRef}
          rendererIsReady={rendererIsReady}
          hidden={walkActive || captureFramingActive}
        />
      )}
      {isThreedViewer && <ThreedLassoOverlay ref={lassoOverlayRef} />}
      {isThreedViewer && (
        <ThreedSelectionDimmer
          threedEditorRef={threedEditorRef}
          hoveredIdRef={lastHoveredIdRef}
        />
      )}
      {isThreedViewer && (
        <ThreedAnnotationsVisibility threedEditorRef={threedEditorRef} />
      )}
      {isThreedViewer && (
        <ThreedInitialFitOnLanding
          threedEditorRef={threedEditorRef}
          rendererIsReady={rendererIsReady}
        />
      )}
      {isThreedViewer && (
        <ThreedLandingCamera
          threedEditorRef={threedEditorRef}
          rendererIsReady={rendererIsReady}
        />
      )}
      {isThreedViewer && rendererIsReady && (
        <BaseMapsGrid3dController
          tooltipApiRef={tooltipApiRef}
          countByBaseMapId={annotationsCountByBaseMapId}
        />
      )}
      {/* No top-right row any more: the base map image mode, the base maps
          grid button and the « Séparer les surfaces en contact » toggle live
          in the bottom bar (SectionBaseMapsBottomBarControls), the zoom out
          next to the 2D/3D toggle below. */}
      {/* Orientation gizmo in the top-right corner (3D view settings
          "Gizmo d'orientation"), flush with the top since the former
          top-right row moved to the bottom bar. Hidden under a capture
          framing, in walk mode (HUD) and in the POV viewer. */}
      {isThreedViewer &&
        rendererIsReady &&
        axesSettings.showGizmo &&
        !captureFramingActive &&
        !walkActive &&
        !isPovViewer && (
          <AxesGizmoThreed
            threedEditorRef={threedEditorRef}
            sx={{
              position: "absolute",
              right: rightPanelOpen
                ? `${rightPanelWidth + 24}px`
                : isPhoneLayout
                  ? "8px"
                  : "24px",
              // phone: under the solo bar of the templates while it shows
              top: `calc(var(${SOLO_BAR_BOTTOM_CSS_VAR}, 8px) + 4px)`,
              zIndex: 10,
              transition: "right 0.2s ease, top 0.2s ease",
            }}
          />
        )}
      {/* No 3D toolbars in the POV viewer nor under the capture tool — their
          save bars sit there — nor in walk mode (its HUD sits there). */}
      {isThreedViewer &&
        !isPovViewer &&
        !captureToolActive &&
        !walkActive &&
        (clippingEditing ? (
          <ClippingToolbarThreed />
        ) : dessinToolHelperShown ? null : extrudeActive ? (
          <ExtrudeToolbarThreed />
        ) : coteDrawActive ||
          cutLineDrawActive ||
          rulerDrawActive ? null : moveBaseMapActive ? (
          <MoveBaseMapToolbarThreed />
        ) : rotateBaseMapActive ? (
          <RotateBaseMapToolbarThreed />
        ) : axesPlacementToolbarShown ? (
          <AxesPlacementToolbarThreed />
        ) : null)}
      {/* Bottom-left stack, mirror of the 2D editors' (UILayerDesktop):
          altimetry under the cursor — the same device preference as in 2D —
          and the quick « Cote » (template-less two-click cote).
          Hidden in walk mode (its HUD owns the screen, pointer locked), in
          the POV viewer and under a capture framing. */}
      {isThreedViewer &&
        !captureFramingActive &&
        !isPovViewer &&
        !walkActive &&
        !isPhoneLayout && (
          <Box
            data-capture-hide
            sx={{
              position: "absolute",
              left: "16px",
              bottom: `${16 + planningBottomInset}px`,
              zIndex: 10,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 1,
            }}
          >
            <ButtonToggleCursorAltitude />
            <ButtonQuickCoteThreed />
          </Box>
        )}
      {/* Bottom-right group (walk toggle stacked above the 3D side of the
          2D/3D toggle) sits outside the swap of bottom toolbars so it stays
          available in every module (Maillage included). Hidden while a
          capture/POV framing owns the screen. The zoom out sits left of the
          2D/3D toggle (same row as in the 2D editor). The column gap leaves
          room for the "T" badge of the toggle when it sits on the right
          side. */}
      {isThreedViewer && !captureFramingActive && (
        <Box
          data-print-zones-avoid
          sx={{
            position: "absolute",
            right: rightPanelOpen ? `${rightPanelWidth + 16}px` : "16px",
            bottom: `${16 + planningBottomInset + phoneDockInset}px`,
            zIndex: 10,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 2,
            transition: "right 0.2s ease",
          }}
        >
          {/* walk mode is driven with the keyboard and a locked pointer */}
          {!isPhoneLayout && <ButtonToggleWalkMode />}
          <Box sx={{ display: "flex", alignItems: "center", gap: 2.5 }}>
            <ButtonZoomOutThreed shortcutPlacement="top" />
            {!isPhoneLayout && <ButtonToggleThreedViewer />}
          </Box>
        </Box>
      )}
      {/* Phone: the 2D/3D toggle floats at the top centre, dense — the same
          place as in the 2D editor (UILayerMobile), so it does not jump when
          toggling. */}
      {isThreedViewer && !captureFramingActive && isPhoneLayout && (
        <Box
          sx={{
            position: "absolute",
            top: 8,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 10,
          }}
        >
          <ButtonToggleThreedViewer dense />
        </Box>
      )}
      {isThreedViewer && !captureFramingActive && !walkActive && (
        <BannerBlockEdition
          // lifted above the bottom toolbar of an armed 3D tool
          bottomInset={
            planningBottomInset +
            (clippingEditing ||
            extrudeActive ||
            moveBaseMapActive ||
            rotateBaseMapActive ||
            axesPlacementToolbarShown
              ? 44
              : 0)
          }
        />
      )}
      <ThreedBlockLocalFrames enabled={isThreedViewer && rendererIsReady} />
      {isThreedViewer && <DrawingOverlayThreed />}
      {isThreedViewer && <FaceCutAxisOverlayThreed />}
      {isThreedViewer && <CutLineAxisOverlayThreed />}
      {isThreedViewer && <CutPlaneOverlayThreed />}
      <Mesh3dPartsHighlightThreed enabled={isThreedViewer && rendererIsReady} />
      <BaseMapSelectionOutlineThreed
        enabled={isThreedViewer && rendererIsReady}
      />
      <ThreedBaseMapClipBoxes enabled={isThreedViewer && rendererIsReady} />
      <SurfacePiecesHighlightThreed
        enabled={isThreedViewer && rendererIsReady}
      />
      {isThreedViewer && rendererIsReady && (
        <ThreedCoteAnnotations annotations={annotations} />
      )}
      {isThreedViewer && rendererIsReady && (
        <ThreedRulerAnnotations annotations={annotations} />
      )}
      {isThreedViewer && rendererIsReady && (
        <ThreedCutLineAnnotations annotations={annotations} />
      )}
      {isThreedViewer && rendererIsReady && (
        <ThreedAnnotationLabels annotations={annotations} />
      )}
      {isThreedViewer && rendererIsReady && (
        <>
          <ThreedRevolutionAxisHandles annotations={annotations} />
          <ThreedRevolutionAxisHorizontalCuts annotations={annotations} />
        </>
      )}
      {isThreedViewer && <MoveBaseMapOverlayThreed />}
      {/* « Déplacer » on an offset zone: along the base map normal. */}
      {isThreedViewer && <MoveOffsetZoneOverlayThreed />}
      {isThreedViewer && <RotateBaseMapOverlayThreed />}
      {isThreedViewer && <AxesPlacementOverlayThreed />}
      {isThreedViewer && <ReferencePointPlacementOverlayThreed />}
      {isThreedViewer && <ThreedBlockInstancePlacementSnapOverlay />}
      {isThreedViewer && <BaseMapPointHeightOverlayThreed />}
      {isThreedViewer && <BlankBaseMapPlacementOverlayThreed />}
      {isThreedViewer && <RevolveOverlayThreed />}
      {isThreedViewer && <RectOpeningOverlayThreed />}
      {isThreedViewer && <OffsetOverlayThreed />}
      {isThreedViewer && <MoveAnnotationOverlayThreed />}
      {isThreedViewer && <RotateAnnotationOverlayThreed />}
      {isThreedViewer && rendererIsReady && <ThreedMeshes />}
      {/* Painted parts (« Pinceau »): layer, re-sync on host changes, brush
          pointer + cursor helper (mounted only while armed). */}
      {isThreedViewer && rendererIsReady && <ThreedMeshPaints />}
      {isThreedViewer && rendererIsReady && <MeshPaintsResyncThreed />}
      {isThreedViewer && rendererIsReady && <MeshBrushThreed />}
      {/* Business objects « Lien par partie »: linked faces / edges layer,
          link brush pointer + cursor helper (mounted only while armed). */}
      {isThreedViewer && rendererIsReady && <ThreedBusinessObjectPartLinks />}
      {isThreedViewer && rendererIsReady && <BusinessObjectLinkBrushThreed />}
      {/* « Calepinage surface » (RECTANGLE template): pointer + cursor
          helper, mounted only while armed. */}
      {isThreedViewer && rendererIsReady && <SurfaceLayoutThreed />}
      {isThreedViewer && <MeshingOverlayThreed />}
      {isThreedViewer && <ExtrudeOverlayThreed />}
      {isThreedViewer && <RevolutionAxisCutOverlayThreed />}
      <SliderBaseMapClipLevelsThreed
        enabled={isThreedViewer && rendererIsReady}
      />
      {isThreedViewer && <VertexOffsetOverlayThreed />}
      {isThreedViewer && <VertexDragOverlayThreed />}
      {isThreedViewer && <ShootLanceOverlayThreed />}
    </Box>
  );
}
