import {
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useCallback,
} from "react";
import { useSelector, useDispatch, useStore } from "react-redux";

import { nanoid } from "@reduxjs/toolkit";

import {
  setAnchorPositionScale,
  setScaleInPx,
  setAngleInRad,
  setImageScaleDraft,
} from "../mapEditorSlice";
import { setEnabledDrawingMode, setChatRepairZone } from "../mapEditorSlice";
import {
  clearRectDims,
  setRectPlacementQuarterTurned,
} from "../mapEditorSlice";
import {
  setTempAnnotations,
  triggerAnnotationsUpdate,
} from "Features/annotations/annotationsSlice";
import { setBaseMapPoseInBg, setLegendFormat } from "../mapEditorSlice";
import {
  selectSelectedItems,
  setSelectedItem,
  setSelectedPointIds,
  clearSelection,
} from "Features/selection/selectionSlice";
import {
  setPropertiesRequestedView,
  setPrintZoneFocusedBaseMapId,
  triggerBaseMapsUpdate,
} from "Features/baseMaps/baseMapsSlice";
import { resetVersionCompare } from "Features/baseMapEditor/baseMapEditorSlice";
import { setLocalizingPhotoId } from "Features/photos/photosSlice";
import { setToaster } from "Features/layout/layoutSlice";
import { DEFAULT_FOV_DEG } from "Features/photos/constants/photoNode";

import useMeasure from "react-use-measure";

import theme from "Styles/theme";

import {
  setActiveMapEditor,
  clearActiveMapEditor,
  notifyMapEditorCameraChange,
} from "../services/mapEditorRegistry";

import useBgImageInMapEditor from "Features/mapEditor/hooks/useBgImageInMapEditor";
import { PxSizingContext } from "Features/mapEditorGeneric/hooks/usePxSizing";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import useBaseMapPose from "Features/mapEditor/hooks/useBaseMapPose";
import applyDeltaPosToAnnotation from "Features/mapEditorGeneric/utils/applyDeltaPosToAnnotation";
import resyncRevolutionAxisPlacementsService from "Features/elevation/services/resyncRevolutionAxisPlacementsService";
import syncRevolutionAxesFromVerticalBaseMapService from "Features/revolutionAxes/services/syncRevolutionAxesFromVerticalBaseMapService";
import useImageModeLabelsLayout from "Features/mapEditor/hooks/useImageModeLabelsLayout";

import useAutoSelectMainBaseMap from "../hooks/useAutoSelectMainBaseMap";
import useAutoShowBgImage from "Features/bgImage/hooks/useAutoShowBgImage";
import useHandleCommitDrawing from "../hooks/useHandleCommitDrawing";
import useHandleCommitGuideLine from "../hooks/useHandleCommitGuideLine";
import useHandleCommitIsoHeightLine from "../hooks/useHandleCommitIsoHeightLine";
import useHandleCommitInnerLine from "../hooks/useHandleCommitInnerLine";
import useHandleCommitProfileLine from "../hooks/useHandleCommitProfileLine";
import useHandleCommitLayoutLine from "../hooks/useHandleCommitLayoutLine";
import useHandleCommitRamp from "../hooks/useHandleCommitRamp";
import useDeleteGuideLine from "Features/annotations/hooks/useDeleteGuideLine";
import useDeleteIsoHeightLine from "Features/annotations/hooks/useDeleteIsoHeightLine";
import useDeleteProfileLine from "Features/annotations/hooks/useDeleteProfileLine";
import useDeleteLayoutLine from "Features/annotations/hooks/useDeleteLayoutLine";
import useHandleSplitCommit from "../hooks/useHandleSplitCommit";
import useHandleSurfaceCutCommit from "Features/surfaceCut/hooks/useHandleSurfaceCutCommit";
import { SURFACE_CUT_TOOL_TYPE } from "Features/surfaceCut/utils/surfaceCutTools";
import useHandleCompleteAnnotation from "../hooks/useHandleCompleteAnnotation";
import useAnnotationsV2 from "Features/annotations/hooks/useAnnotationsV2";
import { SOLO_DIM_STYLE } from "Features/annotations/constants/soloDimStyle";
import useMeshCellRelations from "Features/annotations/hooks/useMeshCellRelations";
import useUserHiddenAnnotations from "Features/hiddenAnnotations/hooks/useUserHiddenAnnotations";
import filterUserHiddenAnnotations from "Features/hiddenAnnotations/utils/filterUserHiddenAnnotations";
import { selectShowNomenclatures } from "Features/annotationNomenclatures/annotationNomenclaturesSlice";
import applyNomenclatureDisplay from "Features/annotationNomenclatures/utils/applyNomenclatureDisplay";
import filterForeignFootprintsByBaseMapDisplay from "Features/annotations/utils/filterForeignFootprintsByBaseMapDisplay";
import usePhaseHiddenAnnotationIdSet from "Features/phasing/hooks/usePhaseHiddenAnnotationIdSet";
import filterPhaseHiddenAnnotations from "Features/phasing/utils/filterPhaseHiddenAnnotations";
import usePhaseNewAnnotationIdSet from "Features/phasing/hooks/usePhaseNewAnnotationIdSet";
import dimPhaseOldAnnotations from "Features/phasing/utils/dimPhaseOldAnnotations";
import useBusinessObjectLegendIndex from "Features/businessObjects/hooks/useBusinessObjectLegendIndex";
import applyBusinessObjectLegend from "Features/businessObjects/utils/applyBusinessObjectLegend";
import buildBusinessObjectLegendItems from "Features/businessObjects/utils/buildBusinessObjectLegendItems";
import filterHiddenLegendItems from "Features/legend/utils/filterHiddenLegendItems";
import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";
import applyLayerStackingToAnnotations from "Features/annotations/utils/applyLayerStackingToAnnotations";
import applyOpeningOnPolygon from "Features/annotations/utils/applyOpeningOnPolygon";
import reflowOpeningsForHost from "Features/mapEditor/services/reflowOpeningsForHostService";
import moveOpeningAlongHostService from "Features/annotations/services/moveOpeningAlongHostService";
import isOpeningAnnotation from "Features/annotations/utils/isOpeningAnnotation";
import applyPointsMovesService from "Features/annotations/services/applyPointsMovesService";
import refitLayoutLinesService from "Features/annotations/services/refitLayoutLinesService";
import {
  fitLayoutLineToAnnotation,
  fitLayoutLinePointMove,
} from "Features/annotations/utils/fitLayoutLineToContour";
import shadeMeshCellColor from "Features/mesh/utils/meshCellColor";
import useAnnotationSpriteImage from "Features/annotations/hooks/useAnnotationSpriteImage";
import useLegendItems from "Features/legend/hooks/useLegendItems";
import useLegendItemsByBaseMapId from "Features/legend/hooks/useLegendItemsByBaseMapId";
import {
  selectActive2dEditorKey,
  selectEffectiveViewerKey,
  selectPovFramingActive,
} from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import useAnnotationTemplateQtiesByIdForBaseMap from "Features/annotations/hooks/useAnnotationTemplateQtiesByIdForBaseMap";

import { Box } from "@mui/material";

import InteractionLayer from "./InteractionLayer";
import MapNoBaseMapHint from "./MapNoBaseMapHint";
import PrintableMap from "./PrintableMap";

import UILayer from "./UILayer";
import PhotoPlanMaskLayer from "Features/photoPlans/components/PhotoPlanMaskLayer";
import LayerAiDetectionScan from "Features/aiSessions/components/LayerAiDetectionScan";
import LayerScaleFigure2d from "Features/scaleFigure/components/LayerScaleFigure2d";
import LayerReferencePoints2d from "Features/referencePoints/components/LayerReferencePoints2d";
import LayerAnnotationLocalFrames2d from "Features/plugins/components/LayerAnnotationLocalFrames2d";
import LayerValueMaps2d from "Features/valueMaps/components/LayerValueMaps2d";
import PopperReferencePoint from "Features/referencePoints/components/PopperReferencePoint";
import PopperEditBaseMap from "Features/baseMaps/components/PopperEditBaseMap";
import useReferencePointsOnBaseMap from "Features/referencePoints/hooks/useReferencePointsOnBaseMap";
import getReferencePointPxOnBaseMap from "Features/referencePoints/utils/getReferencePointPxOnBaseMap";
import useCommitReferencePoint2d from "Features/referencePoints/hooks/useCommitReferencePoint2d";
import { REFERENCE_POINT_DRAWING_MODE } from "Features/referencePoints/constants/referencePoints";
import LayerAnchorNetworks2d from "Features/anchorNetworks/components/LayerAnchorNetworks2d";
import useAnchorNetworksOnBaseMap from "Features/anchorNetworks/hooks/useAnchorNetworksOnBaseMap";
import useCommitAnchorNetwork2d from "Features/anchorNetworks/hooks/useCommitAnchorNetwork2d";
import { selectShowConnectedAnnotationsOnly } from "Features/anchorNetworks/anchorNetworksSlice";
import { isAnchorNetworkDraft } from "Features/anchorNetworks/utils/anchorNetworkDraw";
import { getConnectedAnnotationIds } from "Features/anchorNetworks/utils/getAnchorNetworkConnections";
import useCommitBaseMapPointHeight2d from "Features/baseMapPointHeight/hooks/useCommitBaseMapPointHeight2d";
import { BASE_MAP_POINT_HEIGHT_DRAWING_MODE } from "Features/baseMapPointHeight/constants/baseMapPointHeight";
import PhotoPlanGuideLinesLayer from "Features/photoPlans/components/PhotoPlanGuideLinesLayer";
import PhotoPlanReprojectedAnnotationsLayer from "Features/photoPlans/components/PhotoPlanReprojectedAnnotationsLayer";
import TopPhotoPlanChips from "Features/photoPlans/components/TopPhotoPlanChips";
import WarningBaseMapFileMissing from "./WarningBaseMapFileMissing";
import LayerTools from "./LayerTools";
import StaticMapContent from "./StaticMapContent";
import EditedObjectLayer from "./EditedObjectLayer";
import EditedBaseMapLayer from "./EditedBaseMapLayer";
import PrintZoneLayer from "./PrintZoneLayer";
import OverlayBaseMapsTransformLayer from "Features/baseMapOverlays/components/OverlayBaseMapsTransformLayer";
import OverlayAnnotationsTooltip from "Features/baseMapOverlays/components/OverlayAnnotationsTooltip";
import useBaseMapOverlays from "Features/baseMapOverlays/hooks/useBaseMapOverlays";
import useSectionFootprintAnnotations from "Features/baseMapOverlays/hooks/useSectionFootprintAnnotations";
import getOverlayFootprintAnnotations from "Features/baseMapOverlays/utils/getOverlayFootprintAnnotations";
import { setOverlayFootprints } from "Features/baseMapOverlays/services/overlayFootprintsStore";
import useHiddenForeignFootprintBaseMapIdSet from "Features/baseMapOverlays/hooks/useHiddenForeignFootprintBaseMapIdSet";
import CompareBaseMapsSlider from "Features/baseMapsCompare/components/CompareBaseMapsSlider";
import { setDisplayedBaseMapOverlaysCount } from "Features/baseMapsCompare/services/displayedBaseMapOverlaysStore";
import useBaseMapTraces from "Features/baseMapTraces/hooks/useBaseMapTraces";
import useBaseMapTracePreviewEntries from "Features/baseMapTraces/hooks/useBaseMapTracePreviewEntries";
import getBaseMapTraceAnnotations from "Features/baseMapTraces/utils/getBaseMapTraceAnnotations";
import LayerBaseMapTraces2d from "Features/baseMapTraces/components/LayerBaseMapTraces2d";
import PopperBaseMapTraceSegment from "Features/baseMapTraces/components/PopperBaseMapTraceSegment";
import PopperBaseMapTracePreview from "Features/baseMapTraces/components/PopperBaseMapTracePreview";
import PopperScaleFigureSectionView from "Features/scaleFigure/components/PopperScaleFigureSectionView";
import useReadOnlyScope from "Features/scopes/hooks/useReadOnlyScope";
import LayerBaseMapsGrid from "Features/baseMapsGrid/components/LayerBaseMapsGrid";
import BaseMapsGridPinnedController from "Features/baseMapsGrid/components/BaseMapsGridPinnedController";
import { selectBaseMapsGridMounted } from "Features/baseMapsGrid/baseMapsGridSlice";
import { selectBaseMapsGridDessinOpen } from "Features/baseMapsGrid/utils/selectBaseMapsGridDessin";
import useUpdateBaseMapPrintZone from "Features/baseMaps/hooks/useUpdateBaseMapPrintZone";
import { getPrintZonePxPerPt } from "Features/baseMaps/utils/printZone";
import resolveBaseMapImageDisplay from "Features/baseMaps/utils/resolveBaseMapImageDisplay";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import { selectIsDessinModule } from "Features/viewers/utils/selectOtherBaseMapsGreyed";
import EditedVersionLayer from "./EditedVersionLayer";
import EditedLegendLayer from "./EditedLegendLayer";

import CompareVersionSlider from "./CompareVersionSlider";
import DialogHollowOutAnnotationOutlet from "Features/annotations/components/DialogHollowOutAnnotationOutlet";
import PopperEditAnnotation from "./PopperEditAnnotation";
import PopperEditAnnotations from "./PopperEditAnnotations";
import PopperEditScale from "./PopperEditScale";
import PopperImageScale from "./PopperImageScale";
import DialogChangeAnnotationImage from "Features/imageAnnotations/components/DialogChangeAnnotationImage";
import { isBaseMapLinkDraft } from "Features/baseMapLinks/utils/startBaseMapLinkTools";
import PopperDrawingHelper from "./PopperDrawingHelper";
import { resyncBaseMapLinksForAnnotationIds } from "Features/baseMapLinks/services/resyncBaseMapLinkPlacementsService";
import requestSubtractOnContactSync from "Features/annotations/services/requestSubtractOnContactSync";
import useCreateAnnotationsFromDetectedStrips from "Features/smartDetect/hooks/useCreateAnnotationsFromDetectedStrips";
import useCreateAnnotationsFromDetectedFeatures from "Features/smartDetect/hooks/useCreateAnnotationsFromDetectedFeatures";
import useCommitLocalizedRepair from "Features/localizedRepair/hooks/useCommitLocalizedRepair";
import useTemplateBrushClick from "Features/meshPaint/hooks/useTemplateBrushClick";
import useApplyCopiedAnnotationStyle from "Features/annotations/hooks/useApplyCopiedAnnotationStyle";
import useHostPartBrushClick from "Features/hostParts/hooks/useHostPartBrushClick";
import useBaseMapVectorBrushClick from "Features/vectorImport/hooks/useBaseMapVectorBrushClick";
import useBaseMapVectorPicker from "Features/vectorImport/hooks/useBaseMapVectorPicker";
import useAutoLineDetection from "Features/vectorImport/hooks/useAutoLineDetection";
import useAutoLineHover from "Features/vectorImport/hooks/useAutoLineHover";
import useAutoOutlineDetection from "Features/vectorImport/hooks/useAutoOutlineDetection";
import { getBaseMapVectorPackFileName } from "Features/vectorImport/utils/vectorImportSource";
import isHostPartAnnotation from "Features/hostParts/utils/isHostPartAnnotation";
import useCreateAnnotationFromSurfaceDrop from "Features/smartDetect/hooks/useCreateAnnotationFromSurfaceDrop";
import useCreateAnnotationsFromColorZones from "Features/smartDetect/hooks/useCreateAnnotationsFromColorZones";
import PopperBaseMapsList from "Features/popperMapListings/components/PopperBaseMapsList";
import PortalEditorFloatingPanels from "Features/layout/components/PortalEditorFloatingPanels";
import PopperMapListings from "./PopperMapListings";
import PopperImages from "Features/popperImages/components/PopperImages";
import ImagesPrintZonesOverlay from "Features/popperImages/components/ImagesPrintZonesOverlay";
import { setImagesCount } from "Features/popperImages/popperImagesSlice";
import getImageAnnotationsDisplayIndex from "Features/popperImages/utils/getImageAnnotationsDisplayIndex";
import useMapEditor2dAnchorProjector from "Features/popperImages/hooks/useMapEditor2dAnchorProjector";
import FloatingHelpersDessin from "Features/panelDrawing/components/FloatingHelpersDessin";
import PopperLinkWorkPackageHelper from "Features/businessObjects/components/PopperLinkWorkPackageHelper";
import PanelDrawingHelperPortal from "Features/panelDrawing/components/PanelDrawingHelperPortal";
import ImageModeOverlay from "./ImageModeOverlay";
import ButtonCloseImageMode from "./ButtonCloseImageMode";

import { InteractionProvider } from "../context/InteractionContext";
import { SmartZoomProvider } from "App/contexts/SmartZoomContext";
import { DrawingMetricsProvider } from "App/contexts/DrawingMetricsContext";

import db from "App/db/db";
import { withUndoGroup } from "App/db/undoManager";

import moveMeshPaintsWithBboxHostService from "Features/meshPaint/services/moveMeshPaintsWithBboxHostService";
import {
  bboxCenterPx,
  bboxHostMoveAffine,
  bboxHostRotationAffine,
} from "Features/meshPaint/utils/buildBboxHostAffine";
import cleanSegments from "Features/annotations/utils/cleanSegments";
import editor from "App/editor";
import getPolylinePointsFromRectangle from "Features/geometry/utils/getPolylinePointsFromRectangle";
import getPolylinePointsFromCircle, {
  getCircleFrom3Points,
} from "Features/geometry/utils/getPolylinePointsFromCircle";
import getPolylinePointsFromCircleCenterRadius from "Features/geometry/utils/getPolylinePointsFromCircleCenterRadius";
import getPolylinePointsFromArc from "Features/geometry/utils/getPolylinePointsFromArc";
import splitArcOnInsert from "Features/geometry/utils/splitArcOnInsert";
import getDefaultCameraMatrix from "../utils/getDefaultCameraMatrix";
import getDefaultBaseMapPoseInBg from "../utils/getDefaultBaseMapPoseInBg";
import getAnnotationLabelDeltaFromDeltaPos from "Features/annotations/utils/getAnnotationLabelDeltaFromDeltaPos";
import deletePointAsync from "../services/deletePointAsync";
import useDeletePoints from "Features/annotations/hooks/useDeletePoints";
import duplicateAndMovePoint from "../services/duplicateAndMovePoint";
import replacePointBySnap from "../services/replacePointBySnap";
import toggleAnnotationPointType from "../services/toggleAnnotationPointType";
import unsharePointsFromMesh3d from "../services/unsharePointsFromMesh3d";
import commitWrapperTransform from "../services/commitWrapperTransform";
import moveProfileLineService from "Features/elevation/services/moveProfileLineService";
import computeWrapperBbox from "../utils/computeWrapperBbox";
import applyWrapperTransformToPoints from "../utils/applyWrapperTransformToPoints";
import removeCutAsync from "../services/removeCutAsync";
import {
  clipInnerLinesAfterCutChangeService,
  snapshotInnerLinesService,
} from "Features/innerLines/services/syncInnerLinesWithCutsService";
import useHandleCutSegment from "../hooks/useHandleCutSegment";
import useHandleIsolateSegment from "Features/isolateSegment/hooks/useHandleIsolateSegment";
import useHandleTechnicalReturn from "../hooks/useHandleTechnicalReturn";
import useHandleSplitPolyline from "../hooks/useHandleSplitPolyline";
import useHandleSplitPolylineClick from "../hooks/useHandleSplitPolylineClick";
import useHandleJoinAnnotationsRect from "../hooks/useHandleJoinAnnotationsRect";
import getSegmentAngle from "Features/geometry/utils/getSegmentAngle";
import { buildSegmentFlagChanges } from "Features/annotations/utils/segmentFlags";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import fitBoundsToViewport from "../utils/fitBoundsToViewport";
import getAnnotationBounds from "../utils/getAnnotationBounds";
import getRectangleSizeInPx from "Features/rectangles/utils/getRectangleSizeInPx";
import getRectangleSizeLocks from "Features/rectangles/utils/getRectangleSizeLocks";
import resizeRectangleBbox from "Features/rectangles/utils/resizeRectangleBbox";
import {
  RECTANGLE_FILL_ZONE_MODE,
  getRectangleFillLayout,
  getRectangleFromTwoPoints,
  getRectanglePlacementRotation,
  getRectangleRawPoints,
  getRectangleOneClickSizePx,
  getRectangleFromOneClick,
} from "Features/rectangles/utils/rectanglePlacement";
import parseRectBuffer from "Features/mapEditor/utils/parseRectBuffer";
import useCommitBlockInstance from "Features/blocks/hooks/useCommitBlockInstance";
import BlockDefinitionsDefs from "Features/blocks/components/BlockDefinitionsDefs";
import getObject3DAnnotationRectanglePointsFromOnePoint from "Features/object3D/utils/getObject3DAnnotationRectanglePointsFromOnePoint";
import getObject3DDropDraftFromFile from "Features/object3D/utils/getObject3DDropDraftFromFile";
import usePrepareScene3dHeightMaps from "Features/scene3d/hooks/usePrepareScene3dHeightMaps";
import imageUrlToPng from "Features/images/utils/imageUrlToPng";
import getImageDropDraftFromFile from "Features/imageAnnotations/utils/getImageDropDraftFromFile";
import getImageFileGpsPositionOnBaseMapService from "Features/geolocation/services/getImageFileGpsPositionOnBaseMapService";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import useUserEmail from "Features/auth/hooks/useUserEmail";
import useDeferredDrawingCommit from "../hooks/useDeferredDrawingCommit";
import useHandlePencilCommit from "Features/pencil/hooks/useHandlePencilCommit";
import { isPencilDraft } from "Features/pencil/constants/pencilTools";
import useDeleteAnnotations from "Features/annotations/hooks/useDeleteAnnotations";
import DeferredCommitDialogOutlet from "./DeferredCommitDialogOutlet";
import ProcedureAutoLaunchDialogOutlet from "Features/annotationsAuto/components/ProcedureAutoLaunchDialogOutlet";
import useSelectedNodes from "../hooks/useSelectedNodes";
import useDrawingToolHotkeys from "../hooks/useDrawingToolHotkeys";
import useResetInteractionMode from "../hooks/useResetInteractionMode";
import useSyncBusinessObjectDrawDraft from "Features/businessObjects/hooks/useSyncBusinessObjectDrawDraft";
import useAnnotationTransformTool from "Features/annotationTransform/hooks/useAnnotationTransformTool";
import applySystemDisplay from "Features/systems/utils/applySystemDisplay";
import applyComponentDisplay from "Features/annotationComponents/utils/applyComponentDisplay";
import { SYSTEM_DISPLAY_EDITOR_2D } from "Features/systems/constants/systemConstants";

const contextDimmedStyle = {
  //filter: "grayscale(100%) brightness(1.4) opacity(0.8)", // Rend gris, clair et semi-transparent
  filter: "grayscale(90%) opacity(0.8)",
  transition: "filter 0.3s ease, opacity 0.3s ease", // Transition douce
  pointerEvents: "none", // (Optionnel) Empêche de cliquer sur le fond pendant l'édition
};

const contextNormalStyle = {
  filter: "none",
  opacity: 1,
  transition: "filter 0.3s ease, opacity 0.3s ease",
};

// Render tracker — logs which values changed between renders. Prev values
// are keyed per instance (label prefixed with forViewerKey): several
// MainMapEditorV3 instances are mounted at once and would otherwise log a
// fake ping-pong (A → B, B → A) whenever they disagree.
const _prevValues = {};
function _track(label, value) {
  const prev = _prevValues[label];
  const serialized =
    typeof value === "object"
      ? JSON.stringify(value)?.slice(0, 80)
      : String(value);
  const prevSerialized =
    typeof prev === "object"
      ? JSON.stringify(prev)?.slice(0, 80)
      : String(prev);
  if (prevSerialized !== serialized) {
    console.log(
      `[debug_perf] ⚡ CHANGED: ${label}`,
      prevSerialized?.slice(0, 40),
      "→",
      serialized?.slice(0, 40)
    );
    _prevValues[label] = value;
  }
  return value;
}

const EMPTY_ANNOTATIONS = [];

export default function MainMapEditorV3({ forViewerKey = "MAP" }) {
  const dispatch = useDispatch();
  const store = useStore();
  const track = (label, value) => _track(`${forViewerKey}:${label}`, value);

  // hotkeys — switch drawing tool via keyboard (Tab / R / L / C / G)
  useDrawingToolHotkeys();
  // reset a residual interaction mode (set by ZONES / POV flows) to the default
  useResetInteractionMode();
  // business-objects modules — a draw linking to the ACTIVE object follows
  // it (disarmed when no object is active any more)
  useSyncBusinessObjectDrawDraft();
  // The plain-letter tool hotkeys (D O X C S F J A M R…) are driven by the
  // unified commands toolbar (Features/commandsToolbar — useCommandsHotkeys).

  // const

  const activeContext = "BASE_MAP";

  // ref

  const [containerRef, bounds] = useMeasure();
  const interactionLayerRef = useRef(null);
  const printableMapRef = useRef(null);

  // init ref
  useEffect(() => {
    if (printableMapRef?.current) {
      editor.printableMapSvgElement = printableMapRef.current;
    }
  }, [printableMapRef?.current]);

  // Register the camera handle of the instance that is the selected module's
  // 2D editor (the BASE_MAPS instance in the BaseMap module, the MAP instance
  // everywhere else) so the 2D/3D viewer switch syncs the right camera.
  const registersCamera = useSelector(selectActive2dEditorKey) === forViewerKey;
  // Pose of the main base map in the SVG world, for the camera handle.
  const basePoseRef = useRef(null);
  // Main base map, for the camera handle.
  const mainBaseMapRef = useRef(null);
  useEffect(() => {
    if (!registersCamera) return;
    const handle = {
      getCameraMatrix: () => interactionLayerRef.current?.getCameraMatrix?.(),
      setCameraMatrix: (m) => interactionLayerRef.current?.setCameraMatrix?.(m),
      getViewportSize: () => interactionLayerRef.current?.getViewportSize?.(),
      getViewportRect: () => interactionLayerRef.current?.getViewportRect?.(),
      // Stored px of the main base map → client px (null while not laid out).
      imagePxToClient: (point) => {
        const layer = interactionLayerRef.current;
        const cam = layer?.getCameraMatrix?.();
        const rect = layer?.getViewportRect?.();
        const pose = basePoseRef.current;
        if (!cam || !rect || !pose || !point) return null;
        const k = cam.k || 1;
        return {
          x: rect.left + cam.x + k * ((pose.x ?? 0) + (pose.k ?? 1) * point.x),
          y: rect.top + cam.y + k * ((pose.y ?? 0) + (pose.k ?? 1) * point.y),
        };
      },
      // Pans the view so that a stored px of the main base map sits at the
      // centre of the viewport; the zoom is left as it is.
      centerOnImagePx: (point) => {
        const layer = interactionLayerRef.current;
        const cam = layer?.getCameraMatrix?.();
        const size = layer?.getViewportSize?.();
        const pose = basePoseRef.current;
        if (!cam || !pose || !point || !(size?.width > 0 && size?.height > 0))
          return false;
        const k = cam.k || 1;
        const x =
          size.width / 2 - k * ((pose.x ?? 0) + (pose.k ?? 1) * point.x);
        const y =
          size.height / 2 - k * ((pose.y ?? 0) + (pose.k ?? 1) * point.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        layer.setCameraMatrix({ ...cam, x, y });
        return true;
      },
      // Same, for a world point ({ x, y, z }, metres): centred on its
      // orthogonal projection on the main base map.
      centerOnWorldPoint: (point) => {
        const px = getReferencePointPxOnBaseMap(point, mainBaseMapRef.current);
        return px ? handle.centerOnImagePx(px) : false;
      },
    };
    setActiveMapEditor(handle);
    return () => clearActiveMapEditor(handle);
  }, [forViewerKey, registersCamera]);

  // data

  const projectId = useSelector((state) => state.projects.selectedProjectId);
  const listingId = useSelector((state) => state.listings.selectedListingId);
  const spriteImage = useAnnotationSpriteImage();
  track("spriteImage", spriteImage?.src);
  const enabledDrawingMode = useSelector(
    (state) => state.mapEditor.enabledDrawingMode
  );
  const imageScaleDraft = useSelector(
    (state) => state.mapEditor.imageScaleDraft
  );
  track("enabledDrawingMode", enabledDrawingMode);
  const orthoSnapAngleOffset = useSelector(
    (state) => state.mapEditor.orthoSnapAngleOffset
  );

  // Selection from new Redux slice
  const { nodes: selectedNodes, node: selectedNode } = useSelectedNodes();
  track("selectedNodes", selectedNodes);
  track("selectedNode", selectedNode?.nodeId);
  const selectedItems = useSelector(selectSelectedItems);
  track("selectedItems", selectedItems);

  const hiddenListingsIds = useSelector((s) => s.listings.hiddenListingsIds);
  const grayLevelThreshold = useSelector(
    (s) => s.baseMapEditor.grayLevelThreshold
  );
  const viewerKey = useSelector(selectEffectiveViewerKey);
  const isActiveViewer = viewerKey === forViewerKey;
  // Base maps grid ("table of plans") covering this editor.
  const baseMapsGridMounted =
    useSelector(selectBaseMapsGridMounted) && isActiveViewer;
  // Dessin module with its grid displayed: direct display of the table — no
  // listings popper nor Dessin helpers over it (the docked panel leaves too,
  // see SectionViewer).
  const dessinGridOpen = useSelector(selectBaseMapsGridDessinOpen);
  // Selected chip / top-bar eye: hide the baseMap image entirely
  // (annotations only). Every 2D map editor honors the flag except the
  // BaseMaps module, whose editor IS the image.
  const hideBaseMapImageInViewer = useSelector(
    (s) => forViewerKey !== "BASE_MAPS" && s.viewers.hideBaseMapImageInViewer
  );
  // Global display of the base map images (hidden / light grey / as is),
  // layered over the eye above and the editor opacity / gray scale. Every
  // 2D map editor honors it, the BaseMaps module included (its own panel
  // hosts the setting).
  const baseMapsImageMode = useSelector((s) => s.viewers.baseMapsImageMode);
  // Count badge of the same controls: hide the annotations entirely
  // (display AND interaction — nothing to snap on or select).
  const hideAnnotations = useSelector(
    (s) => forViewerKey !== "BASE_MAPS" && s.viewers.hideAnnotationsInViewer
  );
  // Viewer module (key THREED): read-only consultation. The left panel
  // (PanelViewerAnnotations) owns the legend when VISIBLE; otherwise the
  // popper shows it (SELECT-only) — same visibility pattern as Dessin below.
  const isViewerModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "THREED"
  );
  // Dessin module (key MAP): the left panel (PanelDrawing) takes over the
  // listings popper (#310) whenever it is docked (pinned open from the top
  // bar) — the popper then UNMOUNTS (stable state, avoids a permanent
  // duplicate annotations subscription).
  const isDessinModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "MAP"
  );
  // Photos module (key PHOTOS): the Photos panel owns the left side and the
  // module has no use for the annotation listings popper — never mounted.
  const isPhotosModule = useSelector(
    (s) => s.viewers.selectedViewerKey === "PHOTOS"
  );
  // Photo being localized by the PHOTO_POSE two-click tool.
  const localizingPhotoId = useSelector((s) => s.photos.localizingPhotoId);
  // Viewer module popper: photos render on the map only while the header
  // toggle sits on its "Photos" tab.
  const viewerPhotosTabActive = useSelector(
    (s) => s.popperMapListings.viewerContentMode === "PHOTOS"
  );
  const leftPanelDocked = useSelector((s) => s.leftPanel.leftPanelDocked);
  // Narrow window: editor only, the floating panels are hidden.
  const compactLayout = useSelector((s) => s.layout.compactLayout);
  // Phone layout: compact too, but the annotations panel stays reachable (the
  // dock of CommandsToolbarPhone toggles it).
  const isPhoneLayout = useSelector((s) => s.layout.deviceType === "MOBILE");
  const dessinPanelDocked = isDessinModule && leftPanelDocked;
  const viewerPanelDocked = isViewerModule && leftPanelDocked;
  // BaseMaps module: with the left panel (PanelBaseMaps) hidden, the popper
  // shows as a read-only legend + base maps list (see
  // selectIsBaseMapsLegendPopper).
  const hiddenVersionIds = useSelector((s) => s.baseMapEditor.hiddenVersionIds);
  const selectedVersionId = useSelector(
    (s) => s.baseMapEditor.selectedVersionId
  );
  const versionTransformOverride = useSelector(
    (s) => s.baseMapEditor.versionTransformOverride
  );
  const versionCompareEnabled = useSelector(
    (s) => s.baseMapEditor.versionCompareEnabled
  );
  const versionCompareId = useSelector((s) => s.baseMapEditor.versionCompareId);
  const compareSliderRef = useRef(null);

  // reset compare when leaving BASE_MAPS viewer
  useEffect(() => {
    if (viewerKey !== "BASE_MAPS" && versionCompareEnabled) {
      dispatch(resetVersionCompare());
    }
  }, [viewerKey]);

  // viewport

  const viewport = {
    w: bounds.width,
    h: bounds.height,
  };

  // bgImage

  useAutoShowBgImage();
  const bgImage = useBgImageInMapEditor();
  track("bgImage", bgImage?.url);
  const showBgImage = useSelector((s) => s.bgImage.showBgImageInMapEditor);
  const showBgImageRef = useRef(showBgImage);
  useEffect(() => {
    showBgImageRef.current = showBgImage;
  }, [showBgImage]);

  // baseMaps

  // Every base map of the project, folders hidden in the scope included
  // (render tracking only; the "no base map" hint is MapNoBaseMapHint).
  const { value: baseMaps } = useBaseMaps({ includeDisabledListings: true });
  const isThreedEditorDisplayed = useSelector(
    (s) =>
      !s.appConfig.disable3D &&
      isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
  track("baseMaps.length", baseMaps?.length);
  // Overlay candidates: the base maps of the blocks context (the family of
  // the main base map — never a blocks base map over a plan, nor a plan over
  // a blocks base map).
  const { value: overlayBaseMaps } = useBaseMaps({
    includeDisabledListings: true,
    filterByBlocksContext: true,
  });

  // baseMap
  const baseMap = useMainBaseMap();
  mainBaseMapRef.current = baseMap;
  // Last toolbar edits of the "Dessin" IMAGE draft, reused by image file drops.
  const templatelessImageDraftProps = useSelector(
    (s) =>
      s.mapEditor.draftPropsByTemplateId?.[getTemplatelessDraftKey("IMAGE")]
  );
  track("baseMap", baseMap?.id);

  const editorBaseMapOpacity = useSelector((s) => s.mapEditor.baseMapOpacity);
  const editorBaseMapGrayScale = useSelector(
    (s) => s.mapEditor.baseMapGrayScale
  );
  const {
    hideImage: hideBaseMapImage,
    opacity: baseMapOpacity,
    grayScale: baseMapGrayScale,
  } = resolveBaseMapImageDisplay({
    imageMode: baseMapsImageMode,
    hideImage: hideBaseMapImageInViewer,
    opacity: editorBaseMapOpacity,
    grayScale: editorBaseMapGrayScale,
  });
  const showPrintableMap = useSelector((s) => s.mapEditor.showPrintableMap);

  // Whether to run the CLEAN-SEGMENTS PASS on strip-detection commit.
  // Default true. Toggleable via setCleanOnCommit (smartDetectSlice).
  const cleanOnCommit = useSelector((s) => s.smartDetect.cleanOnCommit);

  // baseMapPoseInBg is a SINGLE global value while several MainMapEditorV3
  // instances can be mounted at once (the shared MAP instance + the
  // BASE_MAPS one, see SectionViewer). Only the module's 2D editor
  // (registersCamera, same ownership rule as the camera registry) mirrors
  // its pose there: each instance resolves its own baseMap through its own
  // live query, so right after a base map switch the two instances can
  // hold different baseMaps and would otherwise overwrite each other's
  // pose synchronously until React aborts (maximum update depth).
  useEffect(() => {
    if (!registersCamera) return;
    if (baseMap && bgImage && showBgImage) {
      const defaultBaseMapPoseInBg = getDefaultBaseMapPoseInBg({
        baseMap,
        bgImage,
      });
      console.log("=> defaultBaseMapPoseInBg", defaultBaseMapPoseInBg);
      dispatch(setBaseMapPoseInBg(defaultBaseMapPoseInBg));
    }
  }, [registersCamera, baseMap?.id, bgImage?.url, showBgImage]);

  useAutoSelectMainBaseMap();
  //useAutoResetBaseMapPose();
  const basePoseInBgStored = useSelector((s) => s.mapEditor.baseMapPoseInBg);

  // Print zone (« Zone d'impression ») = the WORLD reference frame outside
  // the background-page mode: the sheet CENTRE sits at the world origin and
  // the image is posed INSIDE it (pose = -centre in image px, k = 1).
  // - Live drags (PrintZoneLayer) never re-render React: the layer sets an
  //   imperative transform on printZoneWorldRef (the group holding the
  //   image + annotations), the sheet stays still; the ONE db write on
  //   pointerup re-emits the record and the layout effect below clears the
  //   transform in the same commit as the new pose (no flash). Any change
  //   of the sheet's world size (drag resize, panel edits) gets the camera
  //   k compensated there too (about the origin = sheet centre): the sheet
  //   stays put on screen, the image rescales.
  // - the pose is mirrored into redux (baseMapPoseInBg) for the consumers
  //   converting image px <-> world there (POV snapshot / restore, 2D <->
  //   3D switch, entity click).
  const resolvedPrintZone = baseMap?.getPrintZone?.() ?? null;
  const zonePoseInBg = useMemo(() => {
    if (showBgImage || !resolvedPrintZone) return null;
    const { x, y, width, height } = resolvedPrintZone;
    return { x: -(x + width / 2), y: -(y + height / 2), k: 1, r: 0 };
  }, [
    showBgImage,
    resolvedPrintZone?.x,
    resolvedPrintZone?.y,
    resolvedPrintZone?.width,
    resolvedPrintZone?.height,
  ]);
  const basePoseInBg = zonePoseInBg ?? basePoseInBgStored;
  // Single writer (see the bg-image effect above): the non-owner instance
  // still poses itself locally with its own zone (basePoseInBg) but never
  // writes it into redux.
  useEffect(() => {
    if (!registersCamera || !zonePoseInBg) return;
    const s = basePoseInBgStored;
    if (
      s?.x === zonePoseInBg.x &&
      s?.y === zonePoseInBg.y &&
      s?.k === zonePoseInBg.k
    )
      return;
    dispatch(setBaseMapPoseInBg(zonePoseInBg));
  }, [registersCamera, zonePoseInBg, basePoseInBgStored]);
  const printZoneWorldRef = useRef(null);
  // The sheet is the FIXED thing on screen: whatever changes its size in
  // image px (drag resize commit, format / orientation / scale / fit from
  // the panel), the camera k is compensated by the long-side ratio about
  // the origin (= sheet centre) in the same commit — the image is what
  // visibly rescales. Long side (not width) so an orientation swap turns
  // the sheet in place.
  const printZoneLongSideRef = useRef(null); // { baseMapId, longSide }
  useLayoutEffect(() => {
    const g = printZoneWorldRef.current;
    if (g?.getAttribute("transform")) g.removeAttribute("transform");
    if (!resolvedPrintZone?.width || !resolvedPrintZone?.height) return;
    const longSide = Math.max(
      resolvedPrintZone.width,
      resolvedPrintZone.height
    );
    const prev = printZoneLongSideRef.current;
    printZoneLongSideRef.current = { baseMapId: baseMap?.id, longSide };
    if (!prev || prev.baseMapId !== baseMap?.id) return;
    const ratio = prev.longSide / longSide;
    if (!(ratio > 0) || Math.abs(ratio - 1) < 1e-9) return;
    const m = interactionLayerRef.current?.getCameraMatrix?.();
    if (m)
      interactionLayerRef.current?.setCameraMatrix?.({ ...m, k: m.k * ratio });
  }, [
    baseMap?.id,
    resolvedPrintZone?.x,
    resolvedPrintZone?.y,
    resolvedPrintZone?.width,
    resolvedPrintZone?.height,
  ]);

  const { pose: basePose } = useBaseMapPose({
    baseMap,
    viewport,
    basePoseInBg,
  });
  basePoseRef.current = basePose;

  // handlers
  const handleBaseMapPoseChange = (newPose) => {
    // newPose = { x, y, k, r }
    dispatch(setBaseMapPoseInBg(newPose));
  };
  const isBaseMapSelected =
    showBgImage && selectedNode?.nodeType === "BASE_MAP";

  // annotation

  let newAnnotation = useSelector((s) => s.annotations.newAnnotation);
  const type = newAnnotation?.type;

  // RECTANGLE placement: rotation typed with the arrow keys while a rectangle
  // is being placed (degrees, clockwise, on top of the drawing frame). Kept
  // between two placements of the same template, reset when it changes.
  const rectanglePlacementRotationRef = useRef(0);
  const rectangleTemplateId =
    type === "RECTANGLE" ? newAnnotation?.annotationTemplateId : null;
  useEffect(() => {
    rectanglePlacementRotationRef.current = 0;
    // 1-click tool: typed X / Y and quarter turn belong to the template too
    // (the anchor held by the cursor is kept).
    dispatch(setRectPlacementQuarterTurned(false));
    dispatch(clearRectDims());
  }, [rectangleTemplateId, dispatch]);

  // annotations

  const openedPanel = useSelector((s) => s.listings.openedPanel);
  const hideBaseMapAnnotations = openedPanel !== "BASE_MAP_DETAIL";
  const showAnnotationsInBaseMaps = useSelector(
    (s) => s.baseMapEditor.showAnnotations
  );
  // Fonds de plan editor with the switch off: section marks only.
  const baseMapLinksOnly =
    forViewerKey === "BASE_MAPS" && !showAnnotationsInBaseMaps;

  track("newAnnotation", newAnnotation?.id);
  // Look of the annotations left out of a solo (bottom bar ButtonSoloDimStyle):
  // hidden = filtered out by useAnnotationsV2 as before; otherwise kept,
  // tagged `_soloDimmed`, and drawn as ghosts by StaticMapContent only
  // (interaction, snapping, legend and quantities never see them).
  const soloDimStyle = useSelector((s) => s.viewers.soloDimStyle);
  const keepSoloDimmed = soloDimStyle !== SOLO_DIM_STYLE.HIDDEN;
  const loadedAnnotations = useAnnotationsV2({
    caller: "MainMapEditorV3",
    enabled: isActiveViewer,
    // Section marks (BASE_MAP_LINK): shown in the Fonds de plan and Dessin
    // modules (the hook drops them elsewhere and while the "Traits de coupe"
    // switch is off). BaseMaps module: the "Afficher les annotations" switch
    // of the Fond de plan panel loads the scope annotations on top of them
    // (OFF = base map + section marks).
    includeBaseMapLinks: true,
    onlyBaseMapLinks: baseMapLinksOnly,
    excludeListingsIds: hiddenListingsIds,
    hideBaseMapAnnotations,
    filterByMainBaseMap: true,
    filterBySelectedScope: true,
    sortByOrderIndex: true,
    // Read-only outlines of subtraction targets hosted by another base map
    // (clickable, so the toolbar can offer "Voir l'annotation d'origine").
    withForeignFootprints: !baseMapLinksOnly,
    // Read-only plan footprints (disc / annulus / sector) of the
    // annotations revolved around a REVOLUTION_AXIS drawn on this plan.
    withRevolutionFootprints: !baseMapLinksOnly,
    // Photo camera poses (point + view cone) — Photos module, and the
    // Viewer module's 2D editor while the popper's Photos tab is active
    // (read-only consultation, hover preview + click-select in the grid).
    withPhotos: isPhotosModule || (isViewerModule && viewerPhotosTabActive),
    keepSoloDimmed,
  });
  // « Masquer l'annotation » (commands toolbar, Features/hiddenAnnotations):
  // the annotations hidden for the session leave everything below — display,
  // ghosts, print, hover / click, lasso and snapping. Display only: the
  // quantities and the listings read their own useAnnotationsV2.
  const { hiddenIdSet: userHiddenIdSet } = useUserHiddenAnnotations();
  const showNomenclatures = useSelector(selectShowNomenclatures);
  // Phases strip (Features/phasing): the annotations present in none of the
  // displayed phases leave the same way. Display only too.
  const phaseHiddenIdSet = usePhaseHiddenAnnotationIdSet();
  // ...and, with the strip's "highlight the new annotations" toggle, the
  // ones that are not new in the displayed phases get a lighter tint.
  const phaseNewIdSet = usePhaseNewAnnotationIdSet();
  // Legend of the editors (bottom bar SelectorLegendMode): the annotations
  // take the styles of the business objects they feed. The unlinked ones are
  // restyled in place (soloDimStyle values) rather than tagged
  // `_soloDimmed`: they must stay interactive for the link tools.
  const legendIndex = useBusinessObjectLegendIndex({
    enabled: isActiveViewer,
  });
  // System instances (Features/systems): each one shows either its source
  // annotation or its generated detail (per instance, 2D mode).
  // Components (Features/annotationComponents): the children stand for the
  // component; once it is selected, only its own line is shown. Keyed on the
  // selected ids so a selection change that holds the same ids keeps the list.
  const selectedIdsKey = (selectedItems ?? [])
    .map((item) => item?.nodeId ?? item?.id)
    .filter(Boolean)
    .join("|");
  // Footprints of the subtraction targets hosted by another base map
  // ("foreign::"): drawn only while the annotations badge of that base map is
  // on in the base maps list. Display only — the holes and the quantities of
  // the hosts do not read these rows. The dropped ones are kept for the
  // elevation view popper, which projects them whatever the badge says.
  const hiddenFootprintBaseMapIdSet = useHiddenForeignFootprintBaseMapIdSet({
    baseMap,
    baseMaps: overlayBaseMaps,
  });
  const { kept: footprintFilteredAnnotations, dropped: hiddenFootprints } =
    useMemo(
      () =>
        filterForeignFootprintsByBaseMapDisplay(
          loadedAnnotations,
          hiddenFootprintBaseMapIdSet
        ),
      [loadedAnnotations, hiddenFootprintBaseMapIdSet]
    );
  const rawAnnotations = useMemo(
    () =>
      applyComponentDisplay(
        applySystemDisplay(
          applyBusinessObjectLegend(
            dimPhaseOldAnnotations(
              filterPhaseHiddenAnnotations(
                filterUserHiddenAnnotations(
                  // nomenclatures: show / hide + the live number of the items
                  applyNomenclatureDisplay(footprintFilteredAnnotations, {
                    show: showNomenclatures,
                  }),
                  userHiddenIdSet
                ),
                phaseHiddenIdSet
              ),
              phaseNewIdSet
            ),
            legendIndex,
            { unlinkedStyle: soloDimStyle, keepPartHosts: true }
          ),
          SYSTEM_DISPLAY_EDITOR_2D
        ),
        {
          selectedIds: selectedIdsKey ? selectedIdsKey.split("|") : [],
          hiddenSourceIdSet: userHiddenIdSet,
        }
      ),
    [
      footprintFilteredAnnotations,
      showNomenclatures,
      userHiddenIdSet,
      phaseHiddenIdSet,
      phaseNewIdSet,
      legendIndex,
      soloDimStyle,
      selectedIdsKey,
    ]
  );

  // "Maillage" toggle: ON → replace meshed parents by their mesh cells (keep
  // cells + non-meshed annotations); OFF → hide mesh cells, show parents.
  // Mirrors useAutoLoadAnnotationsInThreedEditor.
  const showMeshCells = useSelector((s) => s.annotations.showMeshCells);
  const { parentIdSet } = useMeshCellRelations();
  const applyMeshCellsDisplay = useCallback(
    (list) => {
      if (!list) return list;
      if (hideAnnotations) return [];
      if (!showMeshCells) return list.filter((a) => !a.isMeshCell);
      // show the cells; shade adjacent ones (by meshCellIndex) so they're
      // distinguishable while staying close to the parent's color.
      return list
        .filter((a) => !parentIdSet.has(a.id))
        .map((a) => {
          if (!a.isMeshCell) return a;
          const base = a.strokeColor || a.fillColor;
          const shaded = shadeMeshCellColor(base, a.label);
          return { ...a, strokeColor: shaded, fillColor: shaded };
        });
    },
    [hideAnnotations, showMeshCells, parentIdSet]
  );
  // Other base maps overlaid on the main one (see the comment further
  // down, where they are drawn and moved).
  const overlaysEnabled =
    forViewerKey === "MAP" || forViewerKey === "BASE_MAPS";
  const baseMapOverlays = useBaseMapOverlays({
    baseMap,
    baseMaps: overlayBaseMaps,
    enabled:
      isActiveViewer &&
      overlaysEnabled &&
      !showBgImage &&
      !versionCompareEnabled,
    forViewerKey,
  });
  // Annotations of the other base maps displayed on the main one (badge of
  // the base maps list), as read-only "overlay::" footprints in the pixels
  // of the main base map — selectable, never editable, and « Dupliquer »
  // copies them onto the main base map:
  //  - parallel base maps (Dessin module): the overlaid annotations
  //    themselves. The overlay layer keeps drawing them
  //    (`renderedByOverlay`: left out of the static content below);
  //  - section base maps (VERTICAL on a HORIZONTAL main one): the generic
  //    plan footprint of each annotation, drawn like any footprint.
  const overlayAnnotationsSelectable = useSelector(
    (s) => forViewerKey === "MAP" && selectIsDessinModule(s)
  );
  // « Comparer les fonds de plan » (COMPARE_BASE_MAPS_* commands, Dessin
  // module): the number of overlaid base maps is published for the commands
  // toolbar (enabled only while several base maps are displayed); the slider
  // itself is resolved further down (`baseMapsCompareAxis`).
  const publishesOverlaysCount =
    isActiveViewer && overlayAnnotationsSelectable;
  useEffect(() => {
    if (!publishesOverlaysCount) return undefined;
    setDisplayedBaseMapOverlaysCount(baseMapOverlays.length);
    return () => setDisplayedBaseMapOverlaysCount(0);
  }, [publishesOverlaysCount, baseMapOverlays.length]);
  const baseMapsCompareAxisSetting = useSelector(
    (s) => s.viewers.baseMapsCompareAxis
  );
  const baseMapsCompareSliderRef = useRef(null);
  const otherBaseMapsS = "Autres fonds de plan";
  const overlaidAnnotationFootprints = useMemo(
    () =>
      overlayAnnotationsSelectable
        ? getOverlayFootprintAnnotations({
            overlays: baseMapOverlays,
            hostBaseMapId: baseMap?.id,
            getSourceAltitude: (source) => {
              const transform = getBaseMapTransform(source);
              return transform.orientation === "HORIZONTAL"
                ? Number(transform.position?.y)
                : NaN;
            },
          })
        : EMPTY_ANNOTATIONS,
    [overlayAnnotationsSelectable, baseMapOverlays, baseMap?.id]
  );
  const sectionAnnotationFootprints = useSectionFootprintAnnotations({
    baseMap,
    baseMaps: overlayBaseMaps,
    enabled:
      isActiveViewer &&
      overlaysEnabled &&
      !showBgImage &&
      !versionCompareEnabled,
    forViewerKey,
  });
  const overlayFootprints = useMemo(() => {
    // A section annotation already shown as the footprint of a subtraction
    // target ("foreign::") is not drawn twice.
    const shownForeignIds = new Set(
      (rawAnnotations ?? [])
        .filter((a) => a?.isForeignFootprint && !a.isRevolutionFootprint)
        .map((a) => a.foreignAnnotationId)
    );
    const sections =
      shownForeignIds.size > 0
        ? sectionAnnotationFootprints.filter(
            (a) => !shownForeignIds.has(a.foreignAnnotationId)
          )
        : sectionAnnotationFootprints;
    return overlaidAnnotationFootprints.length + sections.length > 0
      ? [...overlaidAnnotationFootprints, ...sections]
      : EMPTY_ANNOTATIONS;
  }, [overlaidAnnotationFootprints, sectionAnnotationFootprints, rawAnnotations]);
  // Published for the readers resolving the selection outside the editor
  // (toolbar of the selected annotation, commands toolbar).
  useEffect(() => {
    if (!isActiveViewer) return undefined;
    setOverlayFootprints(overlayFootprints);
    return () => setOverlayFootprints(null);
  }, [isActiveViewer, overlayFootprints]);
  // Anchor networks (Features/anchorNetworks): the chains of anchor points
  // drawn on this base map (drawn over the annotations + snap targets), and
  // the « annotations du réseau » display option (only the annotations with
  // a vertex on an anchored point). Display only, like the filters above.
  const anchorNetworksOnBaseMap = useAnchorNetworksOnBaseMap(baseMap, {
    enabled: isActiveViewer,
  });
  const showConnectedAnnotationsOnly = useSelector(
    selectShowConnectedAnnotationsOnly
  );
  // Everything below (interaction, snapping, edit layers, legend, qties)
  // works on the annotations of the solo only.
  const annotations = useMemo(() => {
    let list = applyMeshCellsDisplay(
      keepSoloDimmed && rawAnnotations
        ? rawAnnotations.filter((a) => !a._soloDimmed)
        : rawAnnotations
    );
    if (showConnectedAnnotationsOnly && list?.length > 0) {
      const connectedIds = getConnectedAnnotationIds({
        networks: anchorNetworksOnBaseMap,
        annotations: list,
      });
      list = list.filter((a) => connectedIds.has(a.id));
    }
    // The overlay footprints have their own toggles (base maps list): they
    // follow neither the annotations eye of the main base map nor the solo.
    return overlayFootprints.length > 0
      ? [...(list ?? []), ...overlayFootprints]
      : list;
  }, [
    rawAnnotations,
    keepSoloDimmed,
    applyMeshCellsDisplay,
    overlayFootprints,
    showConnectedAnnotationsOnly,
    anchorNetworksOnBaseMap,
  ]);
  // Elevation view popper: the footprints hidden above stay projected.
  // The plan footprints of the section annotations are left out: the
  // elevation view shows the section itself.
  const tracePreviewAnnotations = useMemo(() => {
    const isSectionFootprint = (a) =>
      a.isOverlayFootprint && !a.renderedByOverlay;
    const list = annotations?.some(isSectionFootprint)
      ? annotations.filter((a) => !isSectionFootprint(a))
      : annotations;
    return hideAnnotations || hiddenFootprints.length === 0 || !list
      ? list
      : [...list, ...hiddenFootprints];
  }, [annotations, hiddenFootprints, hideAnnotations]);
  // Ghosts of the solo (StaticMapContent + PrintableMap only).
  const soloDimmedAnnotations = useMemo(
    () =>
      keepSoloDimmed && rawAnnotations
        ? applyMeshCellsDisplay(rawAnnotations.filter((a) => a._soloDimmed))
        : EMPTY_ANNOTATIONS,
    [rawAnnotations, keepSoloDimmed, applyMeshCellsDisplay]
  );

  // Photos (IMAGE annotations): display numbering shared by the badges in
  // the map and the tiles of PopperImages, and the anchor projector of the
  // tile → anchor leaders (ex situ + "Ligne").
  const { images: imageAnnotations, indexById: imageDisplayIndexById } =
    useMemo(() => getImageAnnotationsDisplayIndex(annotations), [annotations]);
  const anchorProjector2d = useMapEditor2dAnchorProjector({
    interactionLayerRef,
    basePose,
  });
  // The bottom bar shows the photos controls when the active editor has
  // photos (the Photos module displays its own photos, not these).
  const imagesCount = isPhotosModule ? 0 : imageAnnotations.length;
  useEffect(() => {
    if (isActiveViewer) dispatch(setImagesCount(imagesCount));
  }, [dispatch, isActiveViewer, imagesCount]);

  // Altimetry under the cursor: have the height map of a scan base map
  // ready before the first pointer move (see InteractionLayer).
  const cursorAltitudeEnabled = useSelector(
    (s) => s.mapEditor.cursorAltitudeEnabled
  );
  const scene3dBaseMaps = useMemo(
    () => (baseMap?.scene3d || baseMap?.localScan ? [baseMap] : []),
    [baseMap]
  );
  usePrepareScene3dHeightMaps(cursorAltitudeEnabled, scene3dBaseMaps);

  // Layer STRIPs (isLayer): DISPLAY-ONLY stacked geometry (offset by the
  // accumulated thickness of the layers beneath, 45° ramps at their edges).
  // Fed exclusively to the display consumers (StaticMapContent, PrintableMap,
  // image-mode label layout); interaction, snapping, drags and commit keep
  // the raw `annotations` (support geometry) — including EditedObjectLayer,
  // so a selected layer drops back onto its support line for editing.
  // The overlaid annotations of the parallel base maps (`renderedByOverlay`)
  // are drawn by the overlay layer, in their own frame: left out.
  const drawnAnnotations = useMemo(
    () =>
      annotations?.some((a) => a.renderedByOverlay)
        ? annotations.filter((a) => !a.renderedByOverlay)
        : annotations,
    [annotations]
  );
  const displayAnnotations = useMemo(() => {
    const annotations = drawnAnnotations;
    if (!annotations?.length) return annotations;
    const stackedById = applyLayerStackingToAnnotations(annotations, {
      baseMapId: baseMap?.id,
      meterByPx: baseMap?.getMeterByPx?.(),
    });
    if (!stackedById.size) return annotations;
    return annotations.map((a) =>
      stackedById.has(a.id)
        ? {
            ...a,
            points: stackedById.get(a.id),
            _layerSupportPoints: a.points,
            _layerStacked: true,
          }
        : a
    );
  }, [drawnAnnotations, baseMap]);

  track("annotations.length", annotations?.length);

  // legend

  // Per-template items, or — while a business objects listing is the legend
  // of the editor — one item per object of that listing shown on the plan.
  const templateLegendItems = useLegendItems();
  const legendListingName = useSelector((s) =>
    legendIndex
      ? (s.listings.listingsById?.[s.viewers.legendListingId]?.name ?? null)
      : null
  );
  // (with the objects hidden in the legend, tagged: capture legend editor)
  const businessObjectLegendItems = useMemo(
    () =>
      legendIndex
        ? buildBusinessObjectLegendItems({
            index: legendIndex,
            annotations,
            listingName: legendListingName,
            includeHiddenInLegend: true,
          })
        : null,
    [legendIndex, annotations, legendListingName]
  );
  const legendItems = useMemo(
    () =>
      businessObjectLegendItems
        ? filterHiddenLegendItems(businessObjectLegendItems)
        : templateLegendItems,
    [businessObjectLegendItems, templateLegendItems]
  );
  const legendFormat = useSelector((s) => s.mapEditor.legendFormat);
  const legendQtiesById = useAnnotationTemplateQtiesByIdForBaseMap(baseMap?.id);

  const isLegendSelected = showBgImage && selectedNode?.nodeType === "LEGEND";

  // Print zone (« Zone d'impression », PrintZoneLayer): Fonds de plan
  // module and the Dessin module only (the MAP instance also serves the
  // Viewer / Photos / POV modules). Selected = the BASE_MAP selection item
  // (frame / name click, base map tree); in BASE_MAPS an empty selection
  // already shows the base map panel, so the frame is editable too.
  const updateBaseMapPrintZone = useUpdateBaseMapPrintZone();
  const showPrintZoneSheet = useSelector((s) => s.baseMaps.showPrintZone);
  // Explicit = the base map itself is the selection item: the image
  // becomes draggable on the sheet (a click on it deselects).
  const isPrintZoneExplicitlySelected =
    selectedItems?.[0]?.type === "BASE_MAP" &&
    selectedItems[0].id === baseMap?.id;
  // Focused = the PRINT ZONE is the selection target (sheet frame / sheet
  // label click, or its sub-panel open), not just the base map (name
  // click, base maps list): only then can the image be dragged / resized
  // on the sheet. Same rule in the Dessin and Fonds de plan modules.
  const printZoneFocusedBaseMapId = useSelector(
    (s) => s.baseMaps.printZoneFocusedBaseMapId
  );
  const isPrintZoneFocused =
    isPrintZoneExplicitlySelected && printZoneFocusedBaseMapId === baseMap?.id;
  const isPrintZoneSelected =
    isPrintZoneFocused ||
    (forViewerKey === "BASE_MAPS" && !(selectedItems?.length > 0));
  // The focus never outlives the base map selection.
  useEffect(() => {
    if (!isPrintZoneExplicitlySelected) {
      dispatch(setPrintZoneFocusedBaseMapId(null));
    }
  }, [isPrintZoneExplicitlySelected, dispatch]);
  const printZoneInteractive =
    !enabledDrawingMode && !isBaseMapSelected && !isLegendSelected;
  // Sheet frame / sheet label: the base map becomes the selected item, on
  // its print zone view. The properties panel is NOT opened: a click only
  // selects (same rule as the base map name).
  const handlePrintZoneSelect = () => {
    if (!baseMap?.id) return;
    dispatch(
      setSelectedItem({
        id: baseMap.id,
        type: "BASE_MAP",
        listingId: baseMap.listingId,
      })
    );
    dispatch(setPrintZoneFocusedBaseMapId(baseMap.id));
    dispatch(setPropertiesRequestedView("printZone"));
  };
  // Base map name: the base map itself becomes the selected item, on its
  // main properties view (not the print zone sub-panel). The properties
  // panel is NOT opened: a click on the name only selects.
  const handleBaseMapNameSelect = () => {
    if (!baseMap?.id) return;
    dispatch(
      setSelectedItem({
        id: baseMap.id,
        type: "BASE_MAP",
        listingId: baseMap.listingId,
      })
    );
    dispatch(setPrintZoneFocusedBaseMapId(null));
    dispatch(setPropertiesRequestedView("main"));
  };
  const handlePrintZoneDeselect = () => {
    dispatch(clearSelection());
  };
  // Live drag: imperative transform of the image + annotations group
  // (world units), null to clear (pointercancel).
  const handlePrintZoneLiveTransform = (transform) => {
    const g = printZoneWorldRef.current;
    if (!g) return;
    if (transform) g.setAttribute("transform", transform);
    else g.removeAttribute("transform");
  };
  // Drag end: the live transform stays until the record re-emits (layout
  // effect above), which also compensates the camera on a resize.
  const handlePrintZoneCommit = (printZone) => {
    if (!baseMap?.id) return;
    updateBaseMapPrintZone(baseMap.id, printZone);
  };

  // Other base maps overlaid (greyed) on the main one: the parallel base
  // maps switched on in the base maps list (eye = image, badge =
  // annotations), placed through both 3D poses. MAP instance (Dessin module)
  // and the BaseMaps module's own 2D instance — the other 2D instances show
  // their base map alone. Their name (OverlayBaseMapsTransformLayer) selects
  // one as a BASE_MAP item; the selected one is moved / turned imperatively
  // and its 3D pose written once on release.
  // (`overlaysEnabled` / `baseMapOverlays` are computed above, next to the
  // annotations: the overlaid annotations feed the selection.)
  // VERTICAL base maps switched on in the list, on a HORIZONTAL main one:
  // drawn as their trace (red line), from which the base map is placed and
  // its offset zones are edited (LayerBaseMapTraces2d).
  const baseMapTraces = useBaseMapTraces({
    baseMap,
    baseMaps: overlayBaseMaps,
    enabled:
      isActiveViewer &&
      overlaysEnabled &&
      !showBgImage &&
      !versionCompareEnabled,
  });
  // VERTICAL base maps crossing a displayed plan (the main one, the ones
  // overlaid with their image): what the elevation view popper can show,
  // whatever their own eyes in the base maps list.
  const baseMapTracePreviewEntries = useBaseMapTracePreviewEntries({
    baseMap,
    baseMaps: overlayBaseMaps,
    overlays: baseMapOverlays,
    enabled:
      isActiveViewer &&
      overlaysEnabled &&
      !showBgImage &&
      !versionCompareEnabled,
  });
  // Consultation modules (Viewer, Infos) display the other base maps as
  // content: original colors instead of the greyed drawing context.
  const keepOverlayColors = useSelector(
    (s) =>
      s.viewers.selectedViewerKey === "THREED" ||
      s.viewers.selectedViewerKey === "COMMENTS"
  );
  // ... and their images follow the global image mode (hidden / light grey /
  // as is) like the main one. Not the main base map's own eye nor the
  // editor's opacity / gray scale, which are per base map settings.
  const overlayImageDisplay = useMemo(
    () =>
      keepOverlayColors
        ? resolveBaseMapImageDisplay({ imageMode: baseMapsImageMode })
        : null,
    [keepOverlayColors, baseMapsImageMode]
  );
  // Dessin module: the bottom bar toggle leaves the overlaid base maps as
  // is instead of greyed (colors only — they stay a read-only context).
  const overlaysNotGreyed = useSelector(
    (s) => selectIsDessinModule(s) && !s.viewers.otherBaseMapsGreyed
  );
  const { isReadOnly: isReadOnlyScope } = useReadOnlyScope();
  const selectedOverlayBaseMapId =
    selectedItems?.[0]?.type === "BASE_MAP" &&
    selectedItems[0].id !== baseMap?.id
      ? selectedItems[0].id
      : null;
  // Overlaid base map name: selects only (no properties panel), like the
  // main base map name.
  const handleOverlayBaseMapSelect = (baseMapId) => {
    const overlay = baseMapOverlays.find((o) => o.baseMap.id === baseMapId);
    if (!overlay) return;
    dispatch(
      setSelectedItem({
        id: baseMapId,
        type: "BASE_MAP",
        listingId: overlay.baseMap.listingId,
      })
    );
    dispatch(setPropertiesRequestedView("main"));
  };
  // Same contract as the 3D move / rotate tools: the 3D scene follows
  // through baseMapsUpdatedAt.
  const handleOverlayBaseMapCommit = async (baseMapId, patch) => {
    try {
      await db.baseMaps.update(baseMapId, patch);
      dispatch(triggerBaseMapsUpdate());
      await syncRevolutionAxesFromVerticalBaseMapService({
        baseMapId,
        dispatch,
      });
      return true;
    } catch (err) {
      console.error("[baseMapOverlays] pose persist failed", err);
      return false;
    }
  };

  // image mode — Export rapide is MAP-only; the POV viewer and the global
  // Capture tool (hotkey V) arm the framing on demand, on any 2D instance
  const isMapViewer = forViewerKey === "MAP";
  const imageModeEnabled = useSelector((s) => s.mapEditor.imageModeEnabled);
  const captureToolActive = useSelector((s) => s.mapEditor.captureToolActive);
  const povFramingActive = useSelector(selectPovFramingActive);
  // isActiveViewer scoping: a hidden 2D instance (module displaying another
  // editor) must not run the framing overlay / label layout.
  const imageModeActive =
    (isMapViewer && imageModeEnabled) ||
    ((povFramingActive || captureToolActive) && isActiveViewer);
  // « Comparer les fonds de plan »: slider axis actually applied — Dessin
  // module, at least one overlaid base map, never under capture framing.
  const baseMapsCompareAxis =
    publishesOverlaysCount && baseMapOverlays.length > 0 && !imageModeActive
      ? baseMapsCompareAxisSetting
      : null;
  // Same hook as Portfolio's LegendBlockSvg so the capture legend items
  // (shape, ordering, groupings) match exactly.
  // includeHiddenInLegend: the capture legend editor lists the templates
  // hidden in the legend too (ImageModeOverlay filters them out of the render).
  const imageModeLegendItems = useLegendItemsByBaseMapId(baseMap?.id, {
    includeHiddenInLegend: true,
  });

  // display-only label auto-layout while imageMode is active
  const { labelOverridesById, notifyCameraChange } = useImageModeLabelsLayout({
    enabled: imageModeActive,
    annotations: displayAnnotations,
    basePose,
    getCameraMatrix: () => interactionLayerRef.current?.getCameraMatrix?.(),
    viewportBounds: bounds,
    hostKey: forViewerKey,
    // Ex situ photos zone at the right of the frame: the margin band keeps
    // the labels out of it.
    imagesCount: imageAnnotations.length,
  });

  function handleLegendFormatChange(newFormat) {
    dispatch(setLegendFormat(newFormat));
  }

  // default camera matrix

  const defaultCameraMatrixRef = useRef(null);

  defaultCameraMatrixRef.current = getDefaultCameraMatrix({
    showBgImage,
    bgSize: bgImage?.imageSize,
    baseSize: baseMap?.getImageSize?.(),
    viewport,
    basePose,
  });

  const lastAutoFitKeyRef = useRef(null);

  useEffect(() => {
    // Before the container is measured getDefaultCameraMatrix returns its
    // {x:0,y:0,k:1} guard value: applying it would show the baseMap at 1:1
    // image pixels for one frame, then refit once the width lands.
    if (!viewport?.w || !viewport?.h) return;

    // One auto-fit per displayed content: viewport growth/shrink (docked
    // drawer, window resize, module switch) must not clobber the user's
    // camera. Manual re-fit stays available via "Recentrer le fond de plan".
    // basePose.k only depends on the bg pose, never on the viewport size
    // (useBaseMapPose uses the viewport as a measured-yet guard only), so
    // a resize cannot re-arm the key.
    const fitKey = `${baseMap?.id}|${basePose?.k}|${bgImage?.imageSize?.width}`;
    if (lastAutoFitKeyRef.current === fitKey) return;

    if (defaultCameraMatrixRef.current && !showBgImage) {
      interactionLayerRef.current?.setCameraMatrix(
        defaultCameraMatrixRef.current
      );
      lastAutoFitKeyRef.current = fitKey;
    }
  }, [
    basePose?.k,
    baseMap?.id,
    bgImage?.imageSize?.width,
    viewport?.w,
    viewport?.h,
  ]);

  // effect - fit to selectedNode
  // Once per selection: `annotations.length` is a dependency only to catch
  // an annotation that was not loaded yet when it got selected. Without
  // the guard, every reload of the list (e.g. coming back from the 3D
  // editor, whose switch has just placed the 2D camera) re-fitted the view
  // on the still-selected annotation — a camera jump at the end of the
  // 3D → 2D transition.

  const lastFittedSelectionRef = useRef(null);
  useEffect(() => {
    if (selectedNode?.origin !== "LISTING") {
      lastFittedSelectionRef.current = null;
      return;
    }
    const fitKey = `${baseMap?.id}|${selectedNode?.nodeId}`;
    if (lastFittedSelectionRef.current === fitKey) return;
    const annotation = annotations.find((a) => a.id === selectedNode?.nodeId);
    if (annotation && annotation.baseMapId === baseMap?.id) {
      const bounds = getAnnotationBounds(annotation, basePose);
      if (bounds) {
        const targetMatrix = fitBoundsToViewport(bounds, viewport, 260);
        interactionLayerRef.current?.setCameraMatrix(targetMatrix);
      }
      lastFittedSelectionRef.current = fitKey;
    }
  }, [
    baseMap?.id,
    selectedNode?.nodeId,
    selectedNode?.origin,
    annotations?.length,
  ]);

  // reference points (Features/referencePoints): projections of the scope's
  // points on this base map (drawn + snap targets) and the 2D placement.

  const referencePointsOnBaseMap = useReferencePointsOnBaseMap(baseMap, {
    enabled: isActiveViewer,
  });
  // ...plus the points of the anchor networks: an annotation vertex snapped
  // on one is connected to it (same coordinates).
  const referenceSnapPoints = useMemo(() => {
    const points = referencePointsOnBaseMap.map(({ px }) => ({
      x: px.x,
      y: px.y,
    }));
    anchorNetworksOnBaseMap.forEach((network) =>
      network.points.forEach((p) => points.push({ x: p.x, y: p.y }))
    );
    return points;
  }, [referencePointsOnBaseMap, anchorNetworksOnBaseMap]);
  const commitAnchorNetwork2d = useCommitAnchorNetwork2d(baseMap);
  const commitReferencePoint2d = useCommitReferencePoint2d(baseMap);
  const commitBaseMapPointHeight2d = useCommitBaseMapPointHeight2d(baseMap);

  // handler - commit drawing

  track("legendItems.length", legendItems?.length);
  const { handleDrawingCommit: _handleCommitDrawing } = useHandleCommitDrawing({
    annotations,
  });
  // Deferred commit mechanism: interactive draws funnel through
  // deferredCommit.commit so an armed newAnnotation.commitInterceptor can
  // divert the commit to a dialog (see drawingCommitInterceptors).
  const { value: userEmail } = useUserEmail();
  const deleteAnnotationsForInterceptors = useDeleteAnnotations();
  const deferredCommit = useDeferredDrawingCommit({
    commitFn: _handleCommitDrawing,
    deps: {
      projectId,
      listingId,
      createdBy: userEmail,
      dispatch,
      deleteAnnotations: deleteAnnotationsForInterceptors,
    },
  });
  const updateAnnotation = useUpdateAnnotation();
  const { handleSplitCommit, handlePolylineSplitAtVertex } =
    useHandleSplitCommit();
  const handleSurfaceCutCommit = useHandleSurfaceCutCommit({
    annotations,
    selectedNodes,
  });
  const handleCutSegment = useHandleCutSegment();
  const handleIsolateSegment = useHandleIsolateSegment({
    annotations,
    baseMap,
  });
  const handleTechnicalReturn = useHandleTechnicalReturn({ annotations });
  const {
    handleSplitPolylineClick,
    handleSplitPolylineEnter,
    resetSplitPolyline,
  } = useHandleSplitPolyline();
  const { handleSplitPolylineClickPoint } = useHandleSplitPolylineClick();
  const { handleJoinAnnotationsRect } = useHandleJoinAnnotationsRect({
    annotations,
  });
  // « Déplacer »: the base map traces join the annotations of the tool as
  // pseudo POLYLINEs (grab, snap, preview — the drop moves the base map).
  const baseMapTraceAnnotations = useMemo(
    () =>
      isReadOnlyScope
        ? []
        : getBaseMapTraceAnnotations({
            traces: baseMapTraces,
            hostBaseMapId: baseMap?.id,
          }),
    [baseMapTraces, baseMap?.id, isReadOnlyScope]
  );
  const transformToolAnnotations = useMemo(
    () =>
      baseMapTraceAnnotations.length
        ? [...(annotations ?? []), ...baseMapTraceAnnotations]
        : annotations,
    [annotations, baseMapTraceAnnotations]
  );
  const { onTransformToolClick, onTransformToolMove } =
    useAnnotationTransformTool({
      annotations: transformToolAnnotations,
      baseMap,
      projectId,
    });
  const handleCommitGuideLine = useHandleCommitGuideLine();
  const handleCommitIsoHeightLine = useHandleCommitIsoHeightLine();
  const handleCommitInnerLine = useHandleCommitInnerLine();
  // « Crayon »: the commit decides between inner lines of the surface
  // underneath and a templateless line / surface.
  const handlePencilCommit = useHandlePencilCommit({
    annotations,
    commitDrawing: _handleCommitDrawing,
    getZoom: () => interactionLayerRef.current?.getCameraMatrix?.()?.k,
  });
  const handleCommitProfileLine = useHandleCommitProfileLine();
  const handleCommitLayoutLine = useHandleCommitLayoutLine();
  const handleCommitRamp = useHandleCommitRamp();
  const deleteGuideLine = useDeleteGuideLine();
  const deleteIsoHeightLine = useDeleteIsoHeightLine();
  const deleteProfileLine = useDeleteProfileLine();
  const deleteLayoutLine = useDeleteLayoutLine();
  const { handleCompleteAnnotationCommit } = useHandleCompleteAnnotation();
  const createAnnotationsFromDetectedStrips =
    useCreateAnnotationsFromDetectedStrips();
  const createAnnotationsFromDetectedFeatures =
    useCreateAnnotationsFromDetectedFeatures();
  const handleCommitLocalizedRepair = useCommitLocalizedRepair();
  // « Pinceau » armed in 2D: convert / duplicate the clicked annotation.
  const handleTemplateBrushClick = useTemplateBrushClick();
  const handleHostPartBrushClick = useHostPartBrushClick({ baseMap });
  const handleBaseMapVectorBrushClick = useBaseMapVectorBrushClick();
  const baseMapVectorPicker = useBaseMapVectorPicker(baseMap);
  // « Ligne auto »: walls read from those vectors (AUTO_LINE command).
  const { commitAutoLines } = useAutoLineDetection({
    baseMap,
    annotations,
    vectorPicker: baseMapVectorPicker,
    enabled: isActiveViewer,
  });
  // « Contour auto »: outer walls of the main building (AUTO_OUTLINE
  // command). Its candidates are created by commitAutoLines.
  useAutoOutlineDetection({
    baseMap,
    annotations,
    vectorPicker: baseMapVectorPicker,
    enabled: isActiveViewer,
  });
  // « Ligne auto » switch of the line drawing tools: the wall under the
  // cursor, created with Space and joined with the existing annotations.
  const { handleAutoLineHover, commitHoverAutoLine } = useAutoLineHover({
    baseMap,
    annotations,
    vectorPicker: baseMapVectorPicker,
    enabled: isActiveViewer,
  });
  const handleCopyStyleClick = useApplyCopiedAnnotationStyle();
  const createAnnotationFromSurfaceDrop = useCreateAnnotationFromSurfaceDrop();
  const createAnnotationsFromColorZones = useCreateAnnotationsFromColorZones();
  const commitBlockInstance = useCommitBlockInstance();

  const handleCommitDetectedFeatures = async ({
    features,
    sourceAnnotation,
  }) => {
    try {
      await createAnnotationsFromDetectedFeatures({
        features,
        sourceAnnotation: sourceAnnotation ?? newAnnotation,
      });
    } catch (err) {
      console.error("[handleCommitDetectedFeatures] bulk create failed", err);
    }
  };

  const handleCommitDrawing = (rawPoints, options) => {
    // « Crayon » draft (Features/pencil): its own commit.
    if (isPencilDraft(newAnnotation)) {
      return handlePencilCommit(rawPoints, options);
    }
    // Block instance (Features/blocks, armed from the library): a dedicated
    // write — no template, no db.points; the mode stays armed for the next
    // drop.
    if (rawPoints.length === 1 && type === "BLOCK_INSTANCE") {
      commitBlockInstance({ newAnnotation, baseMap, pointPx: rawPoints[0] });
      return;
    }
    // RECTANGLE in one click: the typed / template dimensions, held by the
    // placement anchor under the click, at the placement rotation.
    if (rawPoints.length === 1 && type === "RECTANGLE") {
      // same inputs as the DrawingLayer ghost: typed X / Y, anchor held by
      // the cursor, quarter turn
      const mapEditorState = store.getState().mapEditor;
      const sizePx = getRectangleOneClickSizePx({
        newAnnotation,
        meterByPx: baseMap?.getMeterByPx?.(),
        metrics: {
          rectX: parseRectBuffer(mapEditorState.rectXBuffer),
          rectY: parseRectBuffer(mapEditorState.rectYBuffer),
        },
      });
      if (sizePx.width === null || sizePx.height === null) {
        dispatch(
          setToaster({
            message:
              "Impossible de poser le rectangle : le fond de plan n'a pas d'échelle ou le gabarit n'a pas de dimensions.",
            severity: "warning",
          })
        );
        return;
      }
      const rectangle = getRectangleFromOneClick({
        cursor: rawPoints[0],
        widthPx: sizePx.width,
        heightPx: sizePx.height,
        frameRotation: getRectanglePlacementRotation(
          orthoSnapAngleOffset,
          rectanglePlacementRotationRef.current
        ),
        anchorKey: mapEditorState.rectPlacementAnchor,
        quarterTurned: mapEditorState.rectPlacementQuarterTurned,
      });
      rawPoints = getRectangleRawPoints(rectangle);

      options = {
        ...(options ?? {}),
        drawRectangle: true,
        rotation: rectangle.rotation,
      };
    }

    // IMAGE: the 1-click → bbox conversion lives in useHandleCommitDrawing
    // (the image may only be known once the IMAGE_PICK dialog resumes).

    if (rawPoints.length === 1 && type === "OBJECT_3D") {
      const points = getObject3DAnnotationRectanglePointsFromOnePoint({
        annotation: newAnnotation,
        baseMapMeterByPx: baseMap?.getMeterByPx(),
        point: rawPoints[0],
      });
      rawPoints = points;
      options = { ...(options ?? {}), drawRectangle: true };
    }

    return deferredCommit.commit(rawPoints, options);
  };

  // handler - commit points from drop_fill

  const handleCommitPointsFromSurfaceDrop = async ({ points, cuts }) => {
    // Batched DB path (single transaction, one bulkAdd per table) —
    // same pattern as useCreateAnnotationsFromDetectedStrips. Keeps the
    // Space-commit feedback instant once the flood-fill preview is ready.
    await createAnnotationFromSurfaceDrop({
      points,
      cuts,
      newAnnotation: {
        ...newAnnotation,
        baseMapId: baseMap.id,
      },
    });
  };

  // handler - commit the zones detected by the « Auto » tool (one polygon
  // per zone, single batched write)

  const handleCommitColorZones = async ({ zones }) => {
    await createAnnotationsFromColorZones({
      zones,
      newAnnotation: {
        ...newAnnotation,
        baseMapId: baseMap.id,
      },
    });
  };

  // handler - commit detected similar strips

  const handleCommitSimilarStrips = async ({
    strips,
    sourceAnnotation,
    pointEdits,
  }) => {
    if (!strips?.length) return;

    // « Ligne auto »: the candidates are already joined lines, created as
    // one batch by their own service.
    if (sourceAnnotation?.isAutoLineHover) {
      await commitHoverAutoLine(strips);
      return;
    }
    if (sourceAnnotation?.isAutoLine) {
      await commitAutoLines(strips);
      return;
    }

    // ── CLEAN-SEGMENTS PASS ──────────────────────────────────────────
    // Opt-in (default on — gated by `cleanOnCommit` in smartDetectSlice).
    // Runs cleanSegments on (detected strips + visible 2-point POLYLINE
    // annotations — same source that feeds the exclusion mask) BEFORE
    // persistence so junctions align (border-proximity snap from #182)
    // and duplicate / overlapping colinear neighbours get merged in.
    // Detected strips are tagged with a `tmp_` id prefix; the router
    // below splits the cleanSegments output into (a) centerline
    // rewrites for detected strips, (b) point-coord updates / deletes
    // for existing annotations (Dexie, atomic transaction). When the
    // flag is off, `strips` flows through unchanged. See #183 and
    // docs/smartDetect/CLEAN_ON_COMMIT.md.
    // ─────────────────────────────────────────────────────────────────
    let cleanedStrips = strips;
    // STRIP candidates carry control-EDGE points, not centerlines —
    // mixing them with POLYLINE centerlines would snap/merge with a
    // half-width offset, so the pass is skipped for strips.
    if (cleanOnCommit && sourceAnnotation?.type !== "STRIP") {
      const TMP_PREFIX = "tmp_";
      const meterByPx = baseMap?.getMeterByPx?.() ?? 0;
      const imageSize = baseMap?.getImageSize?.() || baseMap?.image?.imageSize;
      const width = imageSize?.width || 1;
      const height = imageSize?.height || 1;

      const existingSegments = (annotations || [])
        .filter(
          (a) =>
            a?.type === "POLYLINE" &&
            !a.closeLine &&
            Array.isArray(a.points) &&
            a.points.length === 2
        )
        .map((a) => ({
          id: a.id,
          points: a.points.map((p) => ({
            id: p.id,
            x: p.x,
            y: p.y,
            type: p.type,
          })),
          strokeWidth: a.strokeWidth,
          strokeWidthUnit: a.strokeWidthUnit,
        }));

      const detectedSegments = strips.map((strip) => ({
        id: `${TMP_PREFIX}${nanoid()}`,
        points: [
          {
            id: nanoid(),
            x: strip.centerline[0].x,
            y: strip.centerline[0].y,
            type: "square",
          },
          {
            id: nanoid(),
            x: strip.centerline[1].x,
            y: strip.centerline[1].y,
            type: "square",
          },
        ],
        strokeWidth: strip.strokeWidth ?? sourceAnnotation?.strokeWidth,
        strokeWidthUnit:
          strip.strokeWidthUnit ?? sourceAnnotation?.strokeWidthUnit,
        _strip: strip,
      }));

      const { updates, deleteIds } = cleanSegments({
        segments: [...existingSegments, ...detectedSegments],
        meterByPx,
      });

      const updateMap = new Map(updates.map((u) => [u.id, u.points]));
      const deleteSet = new Set(deleteIds);

      // 4a. Detected strips: drop if deleted, rewrite centerline if updated.
      cleanedStrips = detectedSegments
        .filter((s) => !deleteSet.has(s.id))
        .map((s) => {
          const pts = updateMap.get(s.id) ?? s.points;
          return {
            ...s._strip,
            centerline: [
              { x: pts[0].x, y: pts[0].y },
              { x: pts[1].x, y: pts[1].y },
            ],
          };
        });

      // 4b. Existing annotations: update changed point coords (by id,
      // normalized), delete annotations in deleteSet. Single atomic tx.
      const pointCoordsToUpdate = [];
      for (const u of updates) {
        if (u.id.startsWith(TMP_PREFIX)) continue;
        for (const p of u.points) {
          pointCoordsToUpdate.push({
            id: p.id,
            x: p.x / width,
            y: p.y / height,
          });
        }
      }
      const existingIdsToDelete = [...deleteSet].filter(
        (id) => !id.startsWith(TMP_PREFIX)
      );

      if (pointCoordsToUpdate.length > 0 || existingIdsToDelete.length > 0) {
        try {
          await db.transaction("rw", [db.points, db.annotations], async () => {
            for (const { id, x, y } of pointCoordsToUpdate) {
              await db.points.update(id, { x, y });
            }
            if (existingIdsToDelete.length > 0) {
              await db.annotations.bulkDelete(existingIdsToDelete);
            }
          });
          dispatch(triggerAnnotationsUpdate());
        } catch (err) {
          console.error(
            "[handleCommitSimilarStrips] clean-segments DB update failed:",
            err
          );
          return; // bail out — do not create new annotations on half-applied state
        }
      }
    }
    // ── end CLEAN-SEGMENTS PASS ──────────────────────────────────────

    await createAnnotationsFromDetectedStrips({
      strips: cleanedStrips,
      sourceAnnotation,
      pointEdits,
    });
  };

  // handlers - image drop

  const handleCommitImageDrop = async (droppedImage) => {
    let imageFile;
    try {
      imageFile = await imageUrlToPng({
        url: droppedImage.imageUrl,
        name: "image.png",
      });
    } catch (error) {
      console.error("Error converting URL to PNG:", error);
    }
    const images = [{ file: imageFile, imageUrlRemote: droppedImage.imageUrl }];
    _handleCommitDrawing([{ x: droppedImage.x, y: droppedImage.y }], {
      newAnnotation: { type: "MARKER", images },
      skipTemplateCreation: true,
    });
  };

  // Native drop of image files on the 2D editor (InteractionLayer
  // handleNativeDrop): one templateless IMAGE annotation per file, centred on
  // the drop point — or on the spot where the photo was taken when its EXIF
  // GPS position falls on the base map (the 1-click → bbox conversion and the
  // db.files write are the regular IMAGE commit path). Direct _handleCommitDrawing call with the
  // draft as option: the armed tool / newAnnotation in the store are left
  // untouched. Sequential so the commits do not interleave their writes.
  // Images dragged from another web page that could not be downloaded
  // (CORS, network, non-image url): nothing is created.
  const handleImageFileDropError = () => {
    dispatch(
      setToaster({
        message:
          "Impossible de récupérer l'image depuis cette page (le site source bloque le téléchargement).",
        isError: true,
      })
    );
  };

  const handleCommitImageFileDrop = async ({ files, x, y, cascadeStepPx }) => {
    if (!baseMap) {
      dispatch(
        setToaster({
          message: "Sélectionnez un fond de plan pour y déposer une image.",
          isError: true,
        })
      );
      return;
    }
    const step = Number.isFinite(cascadeStepPx) ? cascadeStepPx : 0;
    let lastCreated = null;
    let createdCount = 0;
    for (let i = 0; i < files.length; i++) {
      let draft;
      try {
        draft = await getImageDropDraftFromFile(
          files[i],
          templatelessImageDraftProps
        );
      } catch (error) {
        console.error("[handleCommitImageFileDrop] unreadable image", error);
      }
      if (!draft) continue;
      // Geotagged photo (EXIF GPS) shot on this base map: it lands where it
      // was taken rather than under the cursor.
      const gpsPosition = await getImageFileGpsPositionOnBaseMapService({
        file: files[i],
        baseMap,
      });
      const imageSize = baseMap.getImageSize?.();
      const point =
        gpsPosition && imageSize?.width && imageSize?.height
          ? {
              x: gpsPosition.xNorm * imageSize.width,
              y: gpsPosition.yNorm * imageSize.height,
            }
          : { x: x + i * step, y: y + i * step };
      const result = await _handleCommitDrawing([point], {
        newAnnotation: draft,
        skipTemplateCreation: true,
      });
      if (result?.annotation) {
        lastCreated = result.annotation;
        createdCount += 1;
      }
    }
    // Single image: select it right away so the IMAGE overlay (scale /
    // change image) is at hand.
    if (createdCount === 1 && lastCreated) {
      dispatch(
        setSelectedItem({
          id: lastCreated.id,
          nodeId: lastCreated.id,
          type: "NODE",
          nodeType: "ANNOTATION",
          annotationType: "IMAGE",
          listingId: null,
          annotationTemplateId: undefined,
          pointId: null,
          partId: null,
          partType: null,
        })
      );
    }
  };

  // Model files (.obj / .glb) dropped from the OS: one templateless OBJECT_3D
  // annotation per file, centred on the drop point at the model's real
  // footprint. Same direct _handleCommitDrawing call as the image drop: the
  // Redux draft and the armed tool are left alone.
  const handleCommitObject3DFileDrop = async ({
    files,
    rejectedCount,
    x,
    y,
  }) => {
    if (!baseMap) {
      dispatch(
        setToaster({
          message: "Sélectionnez un fond de plan pour y déposer un objet 3D.",
          isError: true,
        })
      );
      return;
    }
    const meterByPx = baseMap.getMeterByPx?.();
    if (!(meterByPx > 0)) {
      dispatch(
        setToaster({
          message:
            "Impossible de poser l'objet 3D : le fond de plan n'a pas d'échelle.",
          severity: "warning",
        })
      );
      return;
    }
    if (files.length === 0) {
      if (rejectedCount > 0) {
        dispatch(
          setToaster({
            message:
              "Format non pris en charge : déposez un fichier .obj ou .glb.",
            severity: "warning",
          })
        );
      }
      return;
    }
    let lastCreated = null;
    let createdCount = 0;
    let failedCount = 0;
    for (const file of files) {
      let draft = null;
      try {
        draft = await getObject3DDropDraftFromFile(file);
      } catch (error) {
        console.error(
          "[handleCommitObject3DFileDrop] unreadable model file",
          error
        );
      }
      if (!draft) {
        failedCount += 1;
        continue;
      }
      const points = getObject3DAnnotationRectanglePointsFromOnePoint({
        annotation: draft,
        baseMapMeterByPx: meterByPx,
        point: { x, y },
      });
      const result = await _handleCommitDrawing(points, {
        newAnnotation: draft,
        skipTemplateCreation: true,
        drawRectangle: true,
      });
      if (result?.annotation) {
        lastCreated = result.annotation;
        createdCount += 1;
      }
    }
    if (failedCount > 0) {
      dispatch(
        setToaster({
          message: "Impossible de lire le fichier 3D.",
          isError: true,
        })
      );
    }
    if (createdCount === 1 && lastCreated) {
      dispatch(
        setSelectedItem({
          id: lastCreated.id,
          nodeId: lastCreated.id,
          type: "NODE",
          nodeType: "ANNOTATION",
          annotationType: "OBJECT_3D",
          listingId: null,
          annotationTemplateId: undefined,
          pointId: null,
          partId: null,
          partType: null,
        })
      );
    }
  };

  // handlers - rectangle

  const handleCommitDrawingFromRectangle = (points) => {
    // RECTANGLE annotation: the two clicks are opposite corners of a
    // rectangle whose sides follow the placement rotation. Stored as the
    // unrotated bbox around its centre + that rotation.
    if (type === "RECTANGLE" && points.length === 2) {
      const rotation = getRectanglePlacementRotation(
        orthoSnapAngleOffset,
        rectanglePlacementRotationRef.current
      );
      const rectangle = getRectangleFromTwoPoints({
        p1: points[0],
        p2: points[1],
        rotation,
      });
      if (!(rectangle.width > 0) || !(rectangle.height > 0)) return;
      handleCommitDrawing(getRectangleRawPoints(rectangle), {
        drawRectangle: true,
        rotation,
      });
      return;
    }
    if (["POLYGON", "POLYLINE", "CUT"].includes(type) && points.length === 2) {
      points = getPolylinePointsFromRectangle(points, orthoSnapAngleOffset);
    }
    const options = {};
    if (type === "POLYLINE") options.closeLine = true;
    if (type === "RECTANGLE") {
      options.drawRectangle = true;
    }
    handleCommitDrawing(points, options);
  };
  // « Texturer une zone rectangulaire »: the two clicks are the zone; one
  // RECTANGLE annotation per cell of the layout, written by ONE commit (the
  // first rectangle goes through the regular pipeline, the others are its
  // `bboxSiblings`) — one transaction, one undo step.
  const handleCommitRectangleFillZone = async (points) => {
    if (type !== "RECTANGLE" || points?.length !== 2) return;
    const sizePx = getRectangleSizeInPx({
      size: newAnnotation.size,
      sizeUnit: newAnnotation.sizeUnit,
      meterByPx: baseMap?.getMeterByPx?.(),
    });
    if (sizePx.width === null || sizePx.height === null) {
      dispatch(
        setToaster({
          message:
            "Impossible de texturer la zone : le fond de plan n'a pas d'échelle ou le gabarit n'a pas de dimensions.",
          severity: "warning",
        })
      );
      return;
    }
    const rotation = getRectanglePlacementRotation(
      orthoSnapAngleOffset,
      rectanglePlacementRotationRef.current
    );
    const layout = getRectangleFillLayout({
      p1: points[0],
      p2: points[1],
      rotation,
      itemWidthPx: sizePx.width,
      itemHeightPx: sizePx.height,
    });
    if (!layout.centers.length) {
      dispatch(
        setToaster({
          message: "La zone est plus petite qu'un rectangle du gabarit.",
          severity: "info",
        })
      );
      return;
    }
    const [first, ...others] = layout.centers.map((center) =>
      getRectangleRawPoints({
        center,
        width: sizePx.width,
        height: sizePx.height,
      })
    );
    await withUndoGroup(() =>
      handleCommitDrawing(first, {
        drawRectangle: true,
        rotation,
        bboxSiblings: others,
      })
    );
    if (layout.truncated) {
      dispatch(
        setToaster({
          message: `Zone très grande : création limitée à ${layout.centers.length} rectangles.`,
          severity: "warning",
        })
      );
    }
  };

  // handlers - circle

  const handleCommitDrawingFromCircle = (points) => {
    if (type === "DISC") {
      const [p0, p1, p2] = points ?? [];
      const circle = p0 && p1 && p2 && getCircleFrom3Points(p0, p1, p2);
      // Collinear clicks: no circle, nothing to commit.
      if (!circle) return;
      return handleCommitDrawingFromDisc(
        { x: circle.cx, y: circle.cy },
        circle.r
      );
    }
    const circlePoints = getPolylinePointsFromCircle(points);
    const options = {};
    if (type === "POLYLINE") options.closeLine = true;
    handleCommitDrawing(circlePoints, options);
  };

  const handleCommitDrawingFromCircleRadius = (points) => {
    if (type === "DISC") {
      const [center, edge] = points ?? [];
      if (!center || !edge) return;
      return handleCommitDrawingFromDisc(
        center,
        Math.hypot(edge.x - center.x, edge.y - center.y)
      );
    }
    const circlePoints = getPolylinePointsFromCircleCenterRadius(points);
    const options = {};
    if (type === "POLYLINE") options.closeLine = true;
    handleCommitDrawing(circlePoints, options);
  };

  // handlers - disc

  // A DISC is stored like a revolution axis — its CENTRE as its single point
  // + `radiusM` — never polygonized (see DRAWING_SHAPE_CONFIG.DISC). The
  // centre is passed as a bare {x, y}: the first click may carry snap
  // metadata (existingPointId / snapSegment) which would make the disc SHARE
  // a db.points row with another annotation, or insert its centre into the
  // snapped ring.
  const handleCommitDrawingFromDisc = (center, radiusPx) => {
    const meterByPx = baseMap?.getMeterByPx?.();
    if (!Number.isFinite(meterByPx) || meterByPx <= 0) {
      dispatch(
        setToaster({
          message:
            "Le fond de plan n'a pas d'échelle : impossible de créer un disque.",
          severity: "warning",
        })
      );
      return;
    }
    if (!(radiusPx > 0)) return;
    // Same 6-decimal rounding as the revolution axis commit.
    const radiusM = Math.round(radiusPx * meterByPx * 1e6) / 1e6;
    handleCommitDrawing([{ x: center.x, y: center.y }], {
      revolutionAxisProps: { radiusM, partialRevolution: false },
    });
  };

  // handlers - revolution axis (plan view)

  // The 2 clicks are [centre, edge]. Unlike the circle tools we do NOT
  // polygonize into a ring: the axis stores its CENTRE as its single point,
  // and turns the edge into the two scalars `radiusM` + `directionDeg`
  // (see getRevolutionAxisPlanFrame for the frame conventions).
  const handleCommitDrawingFromRevolutionAxis = (points) => {
    const [center, edge] = points ?? [];
    if (!center || !edge) return;
    const meterByPx = baseMap?.getMeterByPx?.();
    const dx = edge.x - center.x;
    const dy = edge.y - center.y;
    const radiusPx = Math.hypot(dx, dy);
    // Stored radius is rounded to 6 decimals (µm precision) — raw px→m
    // products carry meaningless float tails into the toolbar field.
    const radiusM =
      Number.isFinite(meterByPx) && meterByPx > 0
        ? Math.round(radiusPx * meterByPx * 1e6) / 1e6
        : null;
    // px -> plan LOCAL metre frame: y flips (see pixelToWorld).
    const directionDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;
    handleCommitDrawing([center], {
      revolutionAxisProps: {
        ...(radiusM != null && { radiusM }),
        directionDeg,
      },
    });
    // One-shot tool ("Axe de révolution" drawing tool row): an axis is
    // then managed from its row of the revolution axes section.
    dispatch(setEnabledDrawingMode(null));
  };

  // handlers - revolution axis (drawn on a vertical base map)

  // The 2 clicks are [foot, corner]: the foot of the inverted T is the single
  // stored point, the corner gives the two scalars `radiusM` (half base, |dx|)
  // and `height` (|dy|). A standalone axis: no plan axis, no base map pose.
  const handleCommitDrawingFromRevolutionAxisSection = (points) => {
    const [foot, corner] = points ?? [];
    if (!foot || !corner) return;
    const meterByPx = baseMap?.getMeterByPx?.();
    if (!Number.isFinite(meterByPx) || meterByPx <= 0) return;
    const round = (px) => Math.round(px * meterByPx * 1e6) / 1e6;
    const radiusM = round(Math.abs(corner.x - foot.x));
    const height = round(Math.abs(corner.y - foot.y));
    // Degenerate gesture (double click, a zero typed side): keep drawing.
    if (!(radiusM > 0) || !(height > 0)) return;
    handleCommitDrawing([foot], {
      revolutionAxisProps: { radiusM, height },
    });
    dispatch(setEnabledDrawingMode(null));
  };

  // handlers - photo pose (Photos module)

  // Same [centre, edge] gesture as the revolution axis, but the commit
  // targets db.photos (photos are NOT annotations): the centre becomes the
  // photo's normalized inline point, the edge the camera direction + range.
  const handleCommitPhotoPose = async (points) => {
    const [center, edge] = points ?? [];
    const photoId = localizingPhotoId;
    dispatch(setEnabledDrawingMode(null));
    dispatch(setLocalizingPhotoId(null));
    const imageSize = baseMap?.getImageSize?.();
    if (!center || !edge || !photoId || !imageSize?.width) return;
    const meterByPx = baseMap?.getMeterByPx?.();
    const dx = edge.x - center.x;
    const dy = edge.y - center.y;
    const radiusPx = Math.hypot(dx, dy);
    const radiusM =
      Number.isFinite(meterByPx) && meterByPx > 0
        ? Math.round(radiusPx * meterByPx * 1e6) / 1e6
        : null;
    // px -> plan LOCAL metre frame: y flips (same as the revolution axis).
    const directionDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;
    const photo = await db.photos.get(photoId);
    if (!photo) return;
    await db.photos.update(photoId, {
      point: {
        x: center.x / imageSize.width,
        y: center.y / imageSize.height,
      },
      baseMapId: baseMap.id,
      directionDeg,
      radiusM,
      fovDeg: photo.fovDeg ?? DEFAULT_FOV_DEG,
    });
  };

  // "Repositionner": move an existing placement's point instead of creating a
  // new annotation, then re-pose the elevation from the axis.
  const handleRepositionRevolutionPlacement = async (points) => {
    const pt = points?.[0];
    const imageSize = baseMap?.getImageSize?.();
    const annotation = annotations.find((a) => a.id === selectedNode?.nodeId);
    const canMove =
      pt &&
      annotation?.point?.id &&
      imageSize?.width &&
      annotation.type === "REVOLUTION_AXIS_PLACEMENT";
    if (!canMove) {
      dispatch(setEnabledDrawingMode(null));
      return;
    }
    await db.points.update(annotation.point.id, {
      x: pt.x / imageSize.width,
      y: pt.y / imageSize.height,
    });
    dispatch(triggerAnnotationsUpdate());
    // Disarmed once the point is written: the placement node, hidden while
    // the ghost followed the cursor (InteractionLayer), comes back at its
    // new position rather than flashing the old one.
    dispatch(setEnabledDrawingMode(null));
    await resyncRevolutionAxisPlacementsService({
      placementId: annotation.id,
      dispatch,
    });
  };

  // handlers - arc

  const handleCommitDrawingFromArc = (points) => {
    const arcPoints = getPolylinePointsFromArc(points);
    handleCommitDrawing(arcPoints, { closeLine: false });
  };

  // handlers - measure

  const handleMeasureCommit = (points, event) => {
    console.log("handleMeasureCommit", points);
    const anchorPositionScale = { x: event.clientX, y: event.clientY };
    dispatch(setAnchorPositionScale(anchorPositionScale));
    dispatch(
      setTempAnnotations([
        {
          id: nanoid(),
          type: "POLYLINE",
          points,
          strokeColor: theme.palette.secondary.main,
          strokeWidth: 2,
          strokeWidthUnit: "PX",
          outOfSnapScope: true,
          baseMapId: baseMap.id,
          projectId,
        },
      ])
    );
    const p1 = points[0];
    const p2 = points[points.length - 1];
    const distance = Math.sqrt(
      Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2)
    );
    const angle = getSegmentAngle(p1, p2);

    console.log("distance", distance);
    dispatch(setScaleInPx(distance));
    dispatch(setAngleInRad(angle));

    dispatch(setEnabledDrawingMode(null));
  };

  // IMAGE scale tool: the 2-click cote drawn on the image — keep it visible
  // (temp polyline) and open the popper asking its real length.
  const handleImageScaleCommit = (points, event) => {
    const p1 = points[0];
    const p2 = points[points.length - 1];
    const lengthInPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    dispatch(
      setTempAnnotations([
        {
          id: nanoid(),
          type: "POLYLINE",
          points: [p1, p2],
          strokeColor: theme.palette.secondary.main,
          strokeWidth: 2,
          strokeWidthUnit: "PX",
          outOfSnapScope: true,
          baseMapId: baseMap.id,
          projectId,
        },
      ])
    );
    dispatch(
      setImageScaleDraft({
        ...(imageScaleDraft ?? {}),
        points: [p1, p2],
        lengthInPx,
        anchorPosition: { x: event.clientX, y: event.clientY },
      })
    );
    dispatch(setEnabledDrawingMode(null));
  };

  // handlers

  const isPrintZoneLayerShown =
    (forViewerKey === "BASE_MAPS" ||
      (forViewerKey === "MAP" && isDessinModule)) &&
    Boolean(baseMap?.getPrintZone?.()) &&
    !baseMap.isPhoto &&
    !imageModeActive &&
    !versionCompareEnabled;
  const isPrintZoneSheetShown = isPrintZoneLayerShown && showPrintZoneSheet;

  // Zoom out ("Z"): the base map fills the viewport — the print zone sheet
  // instead while its dashed frame is displayed (the sheet centre is the
  // world origin, see zonePoseInBg).
  const handleResetCamera = () => {
    const sheetCameraMatrix =
      isPrintZoneSheetShown && zonePoseInBg
        ? getDefaultCameraMatrix({
            baseSize: resolvedPrintZone,
            viewport,
            basePose: {
              x: -resolvedPrintZone.width / 2,
              y: -resolvedPrintZone.height / 2,
              k: 1,
            },
          })
        : null;
    interactionLayerRef.current?.setCameraMatrix(
      sheetCameraMatrix ?? defaultCameraMatrixRef.current
    );
  };

  // handlers - move point

  // Reflow openings glued on a host whose geometry just changed: reposition
  // their own point rows (fixed distance from the reference vertex) and
  // refresh the host carve. Fire-and-forget wrapper with shared context.
  const reflowOpenings = async ({ movedPointIds, hostIds }) => {
    const imageSize = baseMap?.getImageSize?.();
    const meterByPx = baseMap?.getMeterByPx?.();
    if (!imageSize || !(meterByPx > 0) || !projectId) return;
    try {
      await reflowOpeningsForHost({
        movedPointIds,
        hostIds,
        projectId,
        imageSize,
        meterByPx,
      });
    } catch (e) {
      console.error("[openings] reflow failed", e);
    }
  };

  // POLYGONs carrying layout lines whose outer contour holds one of the
  // given points: their lines are re-connected to the contour after the edit.
  const getLayoutLineHostIds = (pointIds) =>
    (annotations ?? [])
      .filter(
        (ann) =>
          ann.type === "POLYGON" &&
          ann.layoutLines?.length > 0 &&
          ann.points?.some((pt) => pointIds.includes(pt.id))
      )
      .map((ann) => ann.id);

  const handlePointMoveCommit = async (pointId, rawNewPos) => {
    const imageSize = baseMap?.getImageSize?.();
    if (!imageSize) return;
    // A dragged END of a layout line (ligne de calepinage) lands on the
    // polygon outer contour.
    const newPos = fitLayoutLinePointMove({
      annotations,
      pointId,
      newPos: rawNewPos,
    });

    // Find annotations that reference this point and have rotation metadata.
    // Moving a vertex "bakes in" the rotation for that point, so rotation
    // metadata is no longer valid and must be cleared.
    const rotatedAnns =
      annotations?.filter((ann) => {
        if (!ann.rotation && !ann.rotationCenter) return false;
        const inMain = ann.points?.some((pt) => pt.id === pointId);
        const inCuts = ann.cuts?.some((cut) =>
          cut.points?.some((pt) => pt.id === pointId)
        );
        return inMain || inCuts;
      }) ?? [];

    // One undo step: the vertex move + the re-fit of the layout lines
    // (lignes de calepinage) of the polygons whose contour it reshapes.
    await withUndoGroup(async () => {
      await db.transaction("rw", db.points, db.annotations, async () => {
        const ops = [
          db.points.update(pointId, {
            x: newPos.x / imageSize.width,
            y: newPos.y / imageSize.height,
          }),
        ];
        for (const ann of rotatedAnns) {
          ops.push(
            db.annotations.update(ann.id, {
              rotation: 0,
              rotationCenter: null,
            })
          );
        }
        await Promise.all(ops);
      });
      await refitLayoutLinesService({
        annotationIds: getLayoutLineHostIds([pointId]),
      });
    });

    // « Soustraire au contact »: the annotations reshaped by the vertex are
    // re-tested against what they touch.
    requestSubtractOnContactSync(
      (annotations ?? [])
        .filter((ann) => ann.points?.some((pt) => pt.id === pointId))
        .map((ann) => ann.id)
    );

    // Reflow a cut into the outer contour when the user drags one of its
    // vertices onto (or beyond) the host polygon's outer boundary. See
    // [annotations] issue #224.
    const hostAnn = annotations?.find(
      (ann) =>
        ann.type === "POLYGON" &&
        ann.cuts?.some((cut) => cut.points?.some((pt) => pt.id === pointId))
    );
    if (hostAnn) {
      const cutOwning = hostAnn.cuts.find((cut) =>
        cut.points?.some((pt) => pt.id === pointId)
      );
      const cutId = cutOwning?.id;
      const cutPointIds = (cutOwning?.points ?? []).map((p) => p.id);
      if (cutPointIds.length >= 3) {
        const cutPointDocs = await db.points.bulkGet(cutPointIds);
        const cutPx = cutPointDocs.filter(Boolean).map((p) => ({
          x: p.x * imageSize.width,
          y: p.y * imageSize.height,
        }));
        if (cutPx.length >= 3) {
          // The fold re-mints the contour ids: the inner lines are captured
          // first, then re-attached to the new contour.
          const innerLinesBefore = await snapshotInnerLinesService(hostAnn.id);
          const reflowResult = await applyOpeningOnPolygon({
            host: hostAnn,
            openingPointsPx: cutPx,
            imageSize,
            baseMapId: hostAnn.baseMapId,
            projectId: hostAnn.projectId,
            listingId: hostAnn.listingId,
            excludeCutId: cutId,
          });
          if (reflowResult?.handled && reflowResult.updatedAnnotation) {
            await updateAnnotation(reflowResult.updatedAnnotation);
            if (innerLinesBefore) {
              await clipInnerLinesAfterCutChangeService({
                annotationId: hostAnn.id,
                before: innerLinesBefore,
              });
            }
          }
        }
      }
    }

    // Reposition openings anchored on the moved vertex (glued openings
    // follow their host wall) + refresh their carve.
    await reflowOpenings({ movedPointIds: [pointId] });

    // A BASE_MAP_LINK vertex (plan mark or its clone) poses an elevation.
    await resyncBaseMapLinksForAnnotationIds({
      annotationIds: (annotations ?? [])
        .filter(
          (a) =>
            a.type === "BASE_MAP_LINK" &&
            a.points?.some((pt) => pt.id === pointId)
        )
        .map((a) => a.id),
      dispatch,
    });
  };

  // Multi-point commit (EDIT-mode segment drag / angle-locked vertex drag):
  // normalized db.points bulkUpdate + rotation clearing + openings reflow,
  // all shared with the segment-length editor via applyPointsMovesService.
  const handlePointsMoveCommit = async (annotation, moves) => {
    await applyPointsMovesService({
      annotation,
      moves,
      meterByPx: baseMap?.getMeterByPx?.(),
      dispatch,
    });
  };

  // Multi-selection shared-vertex drag: every matched pointId lands on the
  // same final position. commitWrapperTransform owns the topology semantics
  // (points exclusive to the matched annotations updated in place, points
  // shared with non-selected annotations duplicated and re-referenced on
  // the matched annotations only). Note: the cut→contour reflow (#224) is
  // not run here — same accepted limitation as the wrapper transform.
  const handleMultiVertexMoveCommit = async ({
    annotationIds,
    pointIds,
    newPos,
  }) => {
    const imageSize = baseMap?.getImageSize?.();
    if (!imageSize) return;
    await withUndoGroup(async () => {
      await commitWrapperTransform({
        selectedAnnotationIds: annotationIds, // matched subset, NOT the full selection
        allAnnotations: annotations,
        pointUpdates: new Map(pointIds.map((pid) => [pid, newPos])),
        imageSize,
        clearRotation: true, // vertex move bakes in rotation — same rule as handlePointMoveCommit
      });
      await refitLayoutLinesService({ annotationIds });
    });
    await reflowOpenings({ movedPointIds: pointIds, hostIds: annotationIds });
    dispatch(triggerAnnotationsUpdate());
    await resyncBaseMapLinksForAnnotationIds({ annotationIds, dispatch });
  };

  const handleDuplicateAndMovePoint = async ({
    originalPointId,
    annotationId,
    newPos,
  }) => {
    const imageSize = baseMap?.getImageSize?.();
    const { newPointId } = await duplicateAndMovePoint({
      originalPointId,
      annotationId,
      newPos,
      imageSize,
      annotations,
    });
    // The fork remapped the glued-opening anchors onto the fresh id —
    // reflow repositions them on the moved segment. hostIds also self-heals
    // rels whose anchors were already stale (projection re-anchor).
    await reflowOpenings({
      movedPointIds: [newPointId],
      hostIds: [annotationId],
    });
  };

  const handlePointSnapReplace = async ({
    oldPointId,
    snapPointId,
    affectedAnnotationIds,
  }) => {
    await replacePointBySnap({
      oldPointId,
      snapPointId,
      affectedAnnotationIds,
      annotations,
    });
    await reflowOpenings({
      movedPointIds: [snapPointId],
      hostIds: affectedAnnotationIds,
    });
  };

  // A type change on a vertex shared with an isMesh3d annotation first drops
  // the share: the annotation gets its own point (the selection follows the
  // new id), the geometry-locked mesh keeps the original.
  const handleToggleAnnotationPointType = async ({ annotationId, pointId }) => {
    const pointIdMap = await unsharePointsFromMesh3d({
      annotationId,
      pointIds: [pointId],
    });
    const targetPointId = pointIdMap[pointId] ?? pointId;
    if (targetPointId !== pointId) dispatch(setSelectedPointIds([targetPointId]));
    await toggleAnnotationPointType({ annotationId, pointId: targetPointId });
  };

  // handlers - split line

  const handleSegmentSplit = async (segment) => {
    console.log("splitSegment", segment);
    const { segmentStartId, segmentEndId, x, y } = segment;
    const imageSize = baseMap?.getImageSize?.();
    if (!imageSize) return;

    const newPointId = nanoid();

    // 1. Create the new physical point object
    const newPointEntity = {
      id: newPointId,
      x: x / imageSize.width,
      y: y / imageSize.height,
      baseMapId: baseMap.id,
      projectId,
      listingId,
      // ...other default point props
    };

    const newPointObject = { id: newPointId, type: "square" };
    // guideLine refs key on `pointId` (not `id`).
    const newGuidePointObject = { pointId: newPointId, type: "square" };

    // Arc-midpoint control points to persist when a split lands on an arc.
    const extraCircleRecords = [];

    // Helper function to try inserting point in a specific list of points.
    // Returns the new array if insertion happened, or null if segment not
    // found. When the matched segment is one half of an S-C-S arc, the
    // insertion preserves the curve (S-C-S-C-S) via splitArcOnInsert and
    // queues the extra circle control for persistence.
    // `pointsList` is pixel-resolved here (points carry {id,x,y,type}).
    const insertPointInPath = (pointsList, { closed } = {}) => {
      if (!pointsList || pointsList.length < 2) return null;

      for (let i = 0; i < pointsList.length; i++) {
        const currentPt = pointsList[i];
        const nextPt = pointsList[(i + 1) % pointsList.length]; // Handle closed loop

        const matchFwd =
          currentPt.id === segmentStartId && nextPt.id === segmentEndId;
        const matchRev =
          currentPt.id === segmentEndId && nextPt.id === segmentStartId;
        if (!matchFwd && !matchRev) continue;

        const { points: newPoints, newCircle } = splitArcOnInsert({
          points: pointsList,
          segmentStartIndex: i,
          newRef: newPointObject,
          newPx: { x, y },
          getPx: (id) => {
            const p = pointsList.find((pt) => pt.id === id);
            return p && Number.isFinite(p.x) ? { x: p.x, y: p.y } : undefined;
          },
          closed: !!closed,
          makeId: () => nanoid(),
        });

        if (newCircle) {
          extraCircleRecords.push({
            id: newCircle.id,
            x: newCircle.x / imageSize.width,
            y: newCircle.y / imageSize.height,
            baseMapId: baseMap.id,
            projectId,
            listingId,
          });
        }

        return newPoints;
      }
      return null;
    };

    // 2. Find ALL annotations affected by this segment (Main contour OR Cuts)
    const annotationsToUpdate = [];

    annotations.forEach((ann) => {
      let hasChanges = false;
      const updates = { id: ann.id };

      // A. Check Main Contour
      const mainClosed = ann.type === "POLYGON" || ann.closeLine === true;
      const newMainPoints = insertPointInPath(ann.points, {
        closed: mainClosed,
      });
      if (newMainPoints) {
        updates.points = newMainPoints;
        hasChanges = true;
      }

      // B'. Check guideLines (open polylines, ref key `pointId`)
      if (Array.isArray(ann.guideLines)) {
        let glChanged = false;
        const newGuideLines = ann.guideLines.map((glObj) => {
          const gl = glObj?.points || [];
          if (gl.length < 2) return glObj;
          for (let i = 0; i < gl.length - 1; i++) {
            const a = gl[i];
            const b = gl[i + 1];
            const aId = a.pointId || a.id;
            const bId = b.pointId || b.id;
            if (
              (aId === segmentStartId && bId === segmentEndId) ||
              (aId === segmentEndId && bId === segmentStartId)
            ) {
              const newGuide = [...gl];
              newGuide.splice(i + 1, 0, newGuidePointObject);
              glChanged = true;
              return { ...glObj, points: newGuide };
            }
          }
          return glObj;
        });
        if (glChanged) {
          updates.guideLines = newGuideLines;
          hasChanges = true;
        }
      }

      // B. Check Cuts (Holes)
      if (ann.cuts && Array.isArray(ann.cuts)) {
        let cutsChanged = false;

        // On mappe sur les cuts pour voir si l'un d'eux contient le segment
        const newCuts = ann.cuts.map((cut) => {
          // Cut rings are closed loops.
          const newCutPoints = insertPointInPath(cut.points, { closed: true });

          if (newCutPoints) {
            cutsChanged = true;
            // On retourne le cut mis à jour
            return { ...cut, points: newCutPoints };
          }
          // Sinon on retourne le cut tel quel
          return cut;
        });

        if (cutsChanged) {
          updates.cuts = newCuts;
          hasChanges = true;
        }
      }

      if (hasChanges) {
        annotationsToUpdate.push(updates);
      }
    });

    // 3. Execute Database Operations
    if (annotationsToUpdate.length > 0) {
      try {
        // A. Add the new point (+ any arc-midpoint control points)
        await db.points.bulkAdd([newPointEntity, ...extraCircleRecords]);

        // B. Update annotations (Updating 'points' or 'cuts' or both)
        await Promise.all(
          annotationsToUpdate.map((update) => {
            // On extrait l'ID et on passe le reste (points et/ou cuts) à l'update
            const { id, ...changes } = update;
            return db.annotations.update(id, changes);
          })
        );

        console.log("Segment split successfully committed (Main or Cut).");

        // Openings anchored on the split segment re-anchor to the
        // right sub-segment (adjacency check fails → projection).
        await reflowOpenings({
          movedPointIds: [segmentStartId, segmentEndId],
        });
      } catch (error) {
        console.error("Failed to split segment:", error);
      }
    }
  };

  // Insert an existing point into a target annotation's segment (projection snap during drag)
  const handleProjectionSnapInsert = async ({
    pointId,
    annotationId,
    segmentStartId,
    segmentEndId,
    cutIndex,
  }) => {
    const ann = await db.annotations.get(annotationId);
    if (!ann) return;

    const imageSize = baseMap?.getImageSize?.();
    if (!imageSize) return;

    // The target path (raw refs) and whether it is a closed ring.
    const isCut = cutIndex != null && ann.cuts?.[cutIndex];
    const targetPoints = isCut ? ann.cuts[cutIndex].points : ann.points;
    const closed = isCut || ann.type === "POLYGON" || ann.closeLine === true;

    // Pre-resolve the path's points (+ the inserted point) to pixel space so
    // splitArcOnInsert can preserve the arc when the segment is curved.
    const ids = [
      ...new Set([...(targetPoints || []).map((p) => p.id), pointId]),
    ];
    const recs = await db.points.bulkGet(ids);
    const pxById = {};
    recs.forEach((r, i) => {
      if (r)
        pxById[ids[i]] = {
          x: r.x * imageSize.width,
          y: r.y * imageSize.height,
        };
    });
    const newPx = pxById[pointId];

    const extraCircleRecords = [];

    const insertPointInPath = (pointsList) => {
      if (!pointsList || pointsList.length < 2 || !newPx) return null;
      for (let i = 0; i < pointsList.length; i++) {
        const cur = pointsList[i];
        const next = pointsList[(i + 1) % pointsList.length];
        if (
          (cur.id === segmentStartId && next.id === segmentEndId) ||
          (cur.id === segmentEndId && next.id === segmentStartId)
        ) {
          const { points: newPoints, newCircle } = splitArcOnInsert({
            points: pointsList,
            segmentStartIndex: i,
            newRef: { id: pointId, type: "square" },
            newPx,
            getPx: (id) => pxById[id],
            closed,
            makeId: () => nanoid(),
          });
          if (newCircle) {
            extraCircleRecords.push({
              id: newCircle.id,
              x: newCircle.x / imageSize.width,
              y: newCircle.y / imageSize.height,
              baseMapId: baseMap.id,
              projectId,
              listingId,
            });
          }
          return newPoints;
        }
      }
      return null;
    };

    const changes = {};
    if (isCut) {
      const result = insertPointInPath(ann.cuts[cutIndex].points);
      if (result) {
        const newCuts = ann.cuts.map((c, i) =>
          i === cutIndex ? { ...c, points: result } : c
        );
        changes.cuts = newCuts;
      }
    } else {
      const result = insertPointInPath(ann.points);
      if (result) changes.points = result;
    }

    if (Object.keys(changes).length > 0) {
      if (extraCircleRecords.length > 0) {
        await db.points.bulkAdd(extraCircleRecords);
      }
      await db.annotations.update(annotationId, changes);
    }
  };

  const handleAnnotationMoveCommit = async (
    annotationId,
    deltaPos,
    partType,
    localPos,
    extra
  ) => {
    const imageSize = baseMap?.getImageSize?.();
    if (!imageSize) return;

    // PROFILE_LINE_MOVE::<index>: slide ONE profile line (extrusion
    // cross-section) along its cut axis — see moveProfileLineService.
    if (
      typeof partType === "string" &&
      partType.startsWith("PROFILE_LINE_MOVE::")
    ) {
      await moveProfileLineService({
        annotationId,
        profileIndex: Number(partType.split("::")[1]),
        deltaPos,
        dispatch,
      });
      return;
    }

    // WRAPPER (group transform for point-based annotations)
    if (annotationId === "wrapper") {
      const POINT_BASED_TYPES = [
        "POLYLINE",
        "POLYGON",
        "STRIP",
        "LINEAR_LAYOUT",
        "BASE_MAP_LINK",
      ];
      const wrapperAnnotationIds = selectedItems
        .filter(
          (item) =>
            item.type === "NODE" &&
            POINT_BASED_TYPES.includes(item.annotationType)
        )
        .map((item) => item.nodeId);
      // An annotation painted on a part of a host (Features/hostParts) never
      // moves on its own: it shares the points of its host and follows it.
      const wrapperAnnotations =
        annotations?.filter(
          (a) => wrapperAnnotationIds.includes(a.id) && !isHostPartAnnotation(a)
        ) ?? [];
      if (wrapperAnnotations.length === 0) return;

      // For ROTATE with existing rotation, use canonical bbox (consistent pivot)
      const cumulativeRotation = wrapperAnnotations[0]?.rotation ?? 0;
      const rotationCenter = wrapperAnnotations[0]?.rotationCenter ?? null;
      const wrapperBbox =
        partType === "ROTATE" && cumulativeRotation !== 0 && rotationCenter
          ? computeWrapperBbox(
              wrapperAnnotations,
              cumulativeRotation,
              rotationCenter
            )
          : computeWrapperBbox(wrapperAnnotations);
      if (!wrapperBbox) return;

      const pointUpdates = applyWrapperTransformToPoints({
        annotations: wrapperAnnotations,
        wrapperBbox,
        deltaPos,
        partType,
      });

      await commitWrapperTransform({
        selectedAnnotationIds: wrapperAnnotations.map((a) => a.id),
        allAnnotations: annotations,
        pointUpdates,
        imageSize,
        rotationDelta: partType === "ROTATE" ? deltaPos.x : null,
        wrapperBbox,
        moveDelta: !partType || partType === "MOVE" ? deltaPos : null,
        isResize: partType?.startsWith("RESIZE_"),
      });

      // Openings glued on a transformed wall follow it.
      await reflowOpenings({ hostIds: wrapperAnnotationIds });

      dispatch(triggerAnnotationsUpdate());
      // Moved BASE_MAP_LINK marks re-pose the elevations they drive.
      await resyncBaseMapLinksForAnnotationIds({
        annotationIds: wrapperAnnotationIds,
        dispatch,
      });
      return;
    }

    // LABEL
    if (annotationId.startsWith("label::")) {
      const annotation = annotations.find(
        (a) => a.id === annotationId.replace("label::", "")
      );
      console.log("handleAnnotationMoveCommit", annotationId, annotation);
      if (!annotation) return;
      else if (annotation.type === "MARKER" && partType === "TARGET") {
        const point = await db.points.get(annotation.point.id);
        const x = point.x + deltaPos.x / imageSize.width;
        const y = point.y + deltaPos.y / imageSize.height;
        console.log("save_point", point.id, { x, y });
        await db.points.update(point.id, { x, y });
      }

      // VARIABLE stub mode: the elbow drawn at drag start (published by
      // NodeLabelStatic, read by InteractionLayer) gets pinned here.
      const labelDelta = getAnnotationLabelDeltaFromDeltaPos(
        annotation,
        deltaPos,
        partType,
        {
          elbowSeed: extra?.labelElbowSeed ?? null,
        }
      );
      const labelChanges = { labelDelta };
      // The 3D height of the target (dropped on a face of the solid, see
      // useAnnotationLabelDragHandlers) no longer matches its new position.
      if (partType === "TARGET" && annotation.labelTargetZ3d != null) {
        labelChanges.labelTargetZ3d = null;
      }
      await db.annotations.update(annotation.id, labelChanges);
    }

    // OTHER ANNOTATIONS
    else {
      const annotation = annotations.find((a) => a.id === annotationId);
      if (!annotation) return;

      console.log("handleAnnotationMoveCommit", annotationId, annotation);

      // Revolution axis handles: the centre never moves, only the two
      // derived scalars. Same math as applyDeltaPosToAnnotation so the
      // transient preview and the committed value agree.
      // A DISC shares the handles (radius / sector bounds), without the
      // orientation nor the elevation re-pose of the axis.
      if (
        (annotation.type === "REVOLUTION_AXIS" || annotation.type === "DISC") &&
        (partType?.startsWith("REVOLUTION_RIM::") ||
          partType?.startsWith("REVOLUTION_ANGLE::"))
      ) {
        const next = applyDeltaPosToAnnotation(annotation, deltaPos, partType);
        const updates = partType.startsWith("REVOLUTION_RIM::")
          ? // Same 6-decimal rounding as the drawing commit.
            {
              radiusM: Math.round(next.radiusM * 1e6) / 1e6,
              ...(annotation.type === "REVOLUTION_AXIS" && {
                directionDeg: next.directionDeg,
              }),
            }
          : // A sector end handle sets its bound AND the radius.
            {
              revolutionAngleStartDeg: next.revolutionAngleStartDeg,
              revolutionAngleEndDeg: next.revolutionAngleEndDeg,
              ...(Number.isFinite(next.radiusM) && {
                radiusM: Math.round(next.radiusM * 1e6) / 1e6,
              }),
            };
        await db.annotations.update(annotation.id, updates);
        // Orientation drives the pose of every elevation this axis places.
        if (
          annotation.type === "REVOLUTION_AXIS" &&
          partType.startsWith("REVOLUTION_RIM::")
        ) {
          await resyncRevolutionAxisPlacementsService({
            axisId: annotation.id,
            dispatch,
          });
        }
      }

      // DETAIL rotation: the tip (the stored point) is the pivot and
      // never moves — only arrowAngle changes. Same math as
      // applyDeltaPosToAnnotation so preview and commit agree.
      else if (annotation.type === "DETAIL" && partType === "ROTATE") {
        const next = applyDeltaPosToAnnotation(annotation, deltaPos, partType);
        await db.annotations.update(annotation.id, {
          arrowAngle: next.arrowAngle,
        });
      } else if (
        annotation.type === "MARKER" ||
        annotation.type === "POINT" ||
        annotation.type === "DETAIL" ||
        annotation.type === "DISC" ||
        annotation.type === "REVOLUTION_AXIS" ||
        annotation.type === "REVOLUTION_AXIS_PLACEMENT"
      ) {
        const point = await db.points.get(annotation.point.id);
        const x = point.x + deltaPos.x / imageSize.width;
        const y = point.y + deltaPos.y / imageSize.height;
        console.log("save_point", point.id, { x, y });
        await db.points.update(point.id, { x, y });
        // Moving the axis centre (or its drop point on an elevation)
        // moves the base maps it places.
        if (annotation.type === "REVOLUTION_AXIS") {
          await resyncRevolutionAxisPlacementsService({
            axisId: annotation.id,
            dispatch,
          });
        } else if (annotation.type === "REVOLUTION_AXIS_PLACEMENT") {
          await resyncRevolutionAxisPlacementsService({
            placementId: annotation.id,
            dispatch,
          });
        }
      } else if (
        annotation.type === "LABEL" ||
        annotation.type === "FREE_TEXT" ||
        annotation.type === "TABLE"
      ) {
        const { targetPoint, labelPoint } = annotation;
        // Pinned leader elbow (LABEL, VARIABLE stub mode), image px.
        const elbowPx = annotation.elbowPoint ?? null;
        const elbowSeed = extra?.labelElbowSeed ?? null;
        const normalizeElbow = (p) => ({
          x: p.x / imageSize.width,
          y: p.y / imageSize.height,
        });

        const updates = {};

        // FREE_TEXT sans connecteur : la boîte emporte aussi le
        // targetPoint (coïncident, invisible) — même règle que la
        // preview dans applyDeltaPosToAnnotation.
        // TABLE (no connector at all): both points always ride.
        const moveBothOnBox =
          annotation.type === "TABLE" ||
          (annotation.type === "FREE_TEXT" && !annotation.hasConnector);

        // 1. Déplacement de la cible (Target) uniquement
        if (partType === "TARGET") {
          updates.targetPoint = {
            x: (targetPoint.x + deltaPos.x) / imageSize.width,
            y: (targetPoint.y + deltaPos.y) / imageSize.height,
          };
        }
        // 2. Déplacement du Label uniquement
        else if (partType === "LABEL_BOX") {
          updates.labelPoint = {
            x: (labelPoint.x + deltaPos.x) / imageSize.width,
            y: (labelPoint.y + deltaPos.y) / imageSize.height,
          };
          if (moveBothOnBox) {
            updates.targetPoint = {
              x: (targetPoint.x + deltaPos.x) / imageSize.width,
              y: (targetPoint.y + deltaPos.y) / imageSize.height,
            };
          }
          // First chip drag in VARIABLE mode: pin the elbow that was
          // drawn before the drag (the chip moves, the elbow stays).
          if (annotation.type === "LABEL" && !elbowPx && elbowSeed) {
            updates.elbowPoint = normalizeElbow(elbowSeed);
          }
        }
        // 3. Cas général (Déplacement global)
        else {
          updates.targetPoint = {
            x: (targetPoint.x + deltaPos.x) / imageSize.width,
            y: (targetPoint.y + deltaPos.y) / imageSize.height,
          };
          updates.labelPoint = {
            x: (labelPoint.x + deltaPos.x) / imageSize.width,
            y: (labelPoint.y + deltaPos.y) / imageSize.height,
          };
          if (elbowPx) {
            updates.elbowPoint = normalizeElbow({
              x: elbowPx.x + deltaPos.x,
              y: elbowPx.y + deltaPos.y,
            });
          }
        }

        await db.annotations.update(annotation.id, updates);
      }

      // --- IMAGE : resize avec aspect ratio contraint ---
      // Same maths as the drag preview (applyDeltaPosToAnnotation, pixel
      // space): badge drag = photo + anchor, body drag = the photo detaches
      // from its anchor, resize / rotate keep a pinned photo on its anchor.
      else if (annotation.type === "IMAGE") {
        const bgW = imageSize.width;
        const bgH = imageSize.height;

        // « Objet 2D » (template flag): fixed size, the commit is dropped
        // (the node renders no resize handle, this is a safety net).
        if (partType?.startsWith("RESIZE_") && annotation.isObject2D) return;

        const next = applyDeltaPosToAnnotation(annotation, deltaPos, partType);
        const updates = {
          // Always stored: freezes the anchor of the rows saved without one.
          targetPoint: {
            x: next.targetPoint.x / bgW,
            y: next.targetPoint.y / bgH,
          },
          bbox: {
            x: next.bbox.x / bgW,
            y: next.bbox.y / bgH,
            width: next.bbox.width / bgW,
            height: next.bbox.height / bgH,
          },
        };
        if (partType === "ROTATE")
          updates.rotation = ((next.rotation % 360) + 360) % 360;
        if (Boolean(next.hasConnector) !== Boolean(annotation.hasConnector))
          updates.hasConnector = Boolean(next.hasConnector);

        await db.annotations.update(annotation.id, updates);
      }

      // --- RECTANGLE : resize libre par dimension, contraintes template ---
      else if (annotation.type === "RECTANGLE") {
        const bgW = imageSize.width;
        const bgH = imageSize.height;

        const currentBBox = annotation.bbox;
        const currentRotation = annotation.rotation ?? 0;

        const cx = currentBBox.x;
        const cy = currentBBox.y;
        const cw = currentBBox.width;
        const ch = currentBBox.height;

        // Dimensions locked by the template (per-dimension padlocks)
        const { lockedWidth, lockedHeight } = getRectangleSizeLocks(
          annotation.annotationTemplateProps
        );

        let nx = cx;
        let ny = cy;
        let nw = cw;
        let nh = ch;

        const updates = {};

        if (partType === "ROTATE") {
          const sensitivity = 1;
          let newRotation = (currentRotation + deltaPos.x * sensitivity) % 360;
          if (newRotation < 0) newRotation += 360;
          updates.rotation = newRotation;
        } else if (partType && partType.startsWith("RESIZE_")) {
          // Same maths as the drag preview (applyDeltaPosToAnnotation):
          // the delta is read in the rectangle's own frame, the opposite
          // corner stays put, a locked dimension ignores it.
          ({
            x: nx,
            y: ny,
            width: nw,
            height: nh,
          } = resizeRectangleBbox({
            bbox: currentBBox,
            rotation: currentRotation,
            handle: partType.replace("RESIZE_", ""),
            deltaPos,
            lockedWidth,
            lockedHeight,
          }));

          updates.bbox = {
            x: nx / bgW,
            y: ny / bgH,
            width: nw / bgW,
            height: nh / bgH,
          };
        }

        // DÉPLACEMENT (MOVE)
        else {
          nx = cx + deltaPos.x;
          ny = cy + deltaPos.y;
          updates.bbox = {
            x: nx / bgW,
            y: ny / bgH,
            width: nw / bgW,
            height: nh / bgH,
          };
        }

        console.log("save_rectangle (bbox)", annotation.id, updates);
        await db.annotations.update(annotation.id, updates);
      }

      // --- OBJECT_3D : move + rotate only (no resize) ---
      // BLOCK_INSTANCE (Features/blocks): same bbox + rotation model, on a
      // zero-size anchor bbox (no painted part: the paint move is a no-op).
      else if (
        annotation.type === "OBJECT_3D" ||
        annotation.type === "BLOCK_INSTANCE"
      ) {
        const bgW = imageSize.width;
        const bgH = imageSize.height;

        const currentBBox = annotation.bbox;
        const currentRotation = annotation.rotation ?? 0;

        const updates = {};
        // Pixel affine of the transform: the painted parts (« Pinceau » 3D)
        // of the object follow it (no db.points for commitWrapperTransform).
        let paintAffine;

        if (partType === "ROTATE") {
          let newRotation = (currentRotation + deltaPos.x) % 360;
          if (newRotation < 0) newRotation += 360;
          updates.rotation = newRotation;
          paintAffine = bboxHostRotationAffine({
            deltaDeg: deltaPos.x,
            center: bboxCenterPx(currentBBox),
          });
        } else {
          const nx = currentBBox.x + deltaPos.x;
          const ny = currentBBox.y + deltaPos.y;
          updates.bbox = {
            x: nx / bgW,
            y: ny / bgH,
            width: currentBBox.width / bgW,
            height: currentBBox.height / bgH,
          };
          paintAffine = bboxHostMoveAffine(deltaPos);
        }

        console.log("save_object3d (bbox)", annotation.id, updates);
        // Host + its paints: one transaction, one undo step.
        const meterByPx = baseMap?.getMeterByPx?.();
        await withUndoGroup(() =>
          db.transaction("rw", db.annotations, db.meshPaints, async () => {
            await db.annotations.update(annotation.id, updates);
            await moveMeshPaintsWithBboxHostService({
              hostId: annotation.id,
              host: annotation,
              affine: paintAffine,
              imageSize,
              metrics:
                meterByPx > 0
                  ? {
                      imageWidth: imageSize.width,
                      imageHeight: imageSize.height,
                      meterByPx,
                    }
                  : null,
            });
          })
        );
      }

      // RULER — dragged as a whole from any of its segments (a dimension
      // chain has no per-segment semantics to preserve), so a plain MOVE
      // translates every point. Reuses the wrapper commit for its
      // shared-point handling: a point also referenced by another
      // annotation is forked instead of dragging that annotation along.
      // OPENING (door / window) whole-move: slides along its host wall
      // (anchor rewrite + reflow), or plain translation when free.
      else if (isOpeningAnnotation(annotation)) {
        await moveOpeningAlongHostService({
          annotation,
          deltaPos,
          meterByPx: baseMap?.getMeterByPx?.(),
          dispatch,
        });
        return; // the service dispatches triggerAnnotationsUpdate itself
      } else if (annotation.type === "RULER") {
        const pointUpdates = new Map();
        for (const pt of annotation.points ?? []) {
          if (!pt?.id) continue;
          pointUpdates.set(pt.id, {
            x: pt.x + deltaPos.x,
            y: pt.y + deltaPos.y,
          });
        }
        if (pointUpdates.size > 0) {
          await commitWrapperTransform({
            selectedAnnotationIds: [annotation.id],
            allAnnotations: annotations,
            pointUpdates,
            imageSize,
            rotationDelta: null,
            moveDelta: null, // rulers carry no rotationCenter
          });
        }
      }
    }

    // Notifier useLiveQuery du changement pour que la convergence optimistic overlay fonctionne
    dispatch(triggerAnnotationsUpdate());
  };

  // handlers - delete point

  const handleDeletePoint = async ({ annotationId, pointId }) => {
    console.log("handleDeletePoint", annotationId, pointId, annotations);
    await withUndoGroup(async () => {
      await deletePointAsync({ pointId, annotationId, annotations });
      await refitLayoutLinesService({ annotationIds: [annotationId] });
    });
  };

  const deletePoints = useDeletePoints();
  const handleDeletePoints = async ({ annotationId, pointIds }) => {
    console.log("handleDeletePoints", annotationId, pointIds, annotations);
    await withUndoGroup(async () => {
      await deletePoints({ pointIds, annotationId, annotations });
      await refitLayoutLinesService({ annotationIds: [annotationId] });
    });
  };

  // handlers - hide segments
  // Hidden segments are persisted as start-point-id arrays (segmentFlags.js).
  // The segment indices decoded from partIds are transient (valid against the
  // RESOLVED rings), so buildSegmentFlagChanges maps them to point ids via the
  // resolved annotation and writes on the RAW db row (never write resolved
  // pixel points back). The first write also migrates the whole row off the
  // legacy index fields.
  const applyHideSegmentOps = async (annotationId, ops) => {
    const annotation = annotations.find((a) => a.id === annotationId);
    if (!annotation) return;
    const record = await db.annotations.get(annotationId);
    if (!record) return;
    const changes = buildSegmentFlagChanges({
      record,
      resolvedAnnotation: annotation,
      ops,
    });
    if (changes) await db.annotations.update(annotationId, changes);
  };

  const handleHideSegment = async ({
    annotationId,
    segmentIndex,
    cutIndex,
  }) => {
    const ringKey = cutIndex == null ? "MAIN" : `CUT::${cutIndex}`;
    await applyHideSegmentOps(annotationId, [
      {
        idxField: "hiddenSegmentsIdx",
        ringKey,
        segIdxs: [segmentIndex],
        mode: "toggle",
      },
    ]);
  };

  // Toggles the hidden state of many segments at once (multi-segment Delete).
  // Part IDs are grouped per annotation and ring so each annotation gets a
  // single db update (a naive loop would clobber writes, each reading the
  // same stale row).
  const handleHideSegments = async ({ partIds }) => {
    const byAnnotation = new Map(); // annotationId -> Map<ringKey, Set<segIdx>>
    for (const partId of partIds || []) {
      const parts = partId.split("::"); // annotationId::TYPE::index[::subIndex]
      const annotationId = parts[0];
      const type = parts[1];
      if (type !== "SEG" && type !== "CUT_SEG") continue;
      const ringKey =
        type === "SEG" ? "MAIN" : `CUT::${parseInt(parts[2], 10)}`;
      const segIdx = parseInt(type === "SEG" ? parts[2] : parts[3], 10);
      if (!Number.isInteger(segIdx)) continue;
      if (!byAnnotation.has(annotationId))
        byAnnotation.set(annotationId, new Map());
      const rings = byAnnotation.get(annotationId);
      if (!rings.has(ringKey)) rings.set(ringKey, new Set());
      rings.get(ringKey).add(segIdx);
    }

    for (const [annotationId, rings] of byAnnotation) {
      const ops = [...rings].map(([ringKey, segIdxs]) => ({
        idxField: "hiddenSegmentsIdx",
        ringKey,
        segIdxs: [...segIdxs],
        mode: "toggle",
      }));
      await applyHideSegmentOps(annotationId, ops);
    }
  };

  const handleRemoveCut = async ({ annotationId, cutIndex }) => {
    await removeCutAsync({ annotationId, cutIndex, annotations });
  };

  // Deletes the whole guideLine: drops every db.points it referenced and
  // clears annotation.guideLine. Triggered by Delete/Backspace when the
  // guideLine polyline is the selected part.
  const handleDeleteGuideLine = deleteGuideLine;

  // Same for isoHeightLines (constant-height contour lines).
  const handleDeleteIsoHeightLine = deleteIsoHeightLine;

  // Same for profileLines (shell cross-sections).
  const handleDeleteProfileLine = deleteProfileLine;

  // A drawn layout line is connected to the outer contour of the selected
  // polygon (both ends extended / shortened) before it is stored.
  const handleCommitFittedLayoutLine = (pixelPts) =>
    handleCommitLayoutLine(
      fitLayoutLineToAnnotation(
        pixelPts,
        annotations?.find((a) => a.id === selectedNode?.nodeId)
      )
    );

  // Same for layoutLines (lignes de calepinage).
  const handleDeleteLayoutLine = deleteLayoutLine;

  // snapping

  //const isSnappingEnabled = enabledDrawingMode || !selectedNode;
  const isSnappingEnabled =
    enabledDrawingMode ||
    !selectedNode ||
    (Boolean(selectedNode) && selectedNode.nodeType === "ANNOTATION");

  // helper - sizeVariant

  const sizeVariant = showBgImage
    ? "FIXED_IN_CONTAINER_PARENT"
    : "FIXED_IN_SCREEN";

  // render

  //if (!baseMap) return <ScreenNoBaseMap />;

  // No base map: MapNoBaseMapHint invites to add one (button, file drop,
  // « F » for a default blank page) — the create section no longer opens by
  // itself. The 3D editor shows the same hint (ThreedBaseMapFileDrop).

  return (
    <SmartZoomProvider>
      <DrawingMetricsProvider>
        <Box
          ref={containerRef}
          data-image-capture-host={forViewerKey}
          sx={{
            width: "100%",
            height: "100%",
            position: "relative",
            bgcolor: "background.default",
          }}
        >
          {!isThreedEditorDisplayed && (
            <MapNoBaseMapHint containerRef={containerRef} />
          )}
          <InteractionProvider>
            {/* px / pt sizes of the annotations: page points of the print
                zone under « Vue impression », fixed on screen otherwise */}
            <PxSizingContext.Provider
              value={isPrintZoneSheetShown ? "PAGE" : "SCREEN"}
            >
            <InteractionLayer
              rectanglePlacementRotationRef={rectanglePlacementRotationRef}
              hideBaseMapImage={hideBaseMapImage}
              isActiveViewer={isActiveViewer}
              imageDisplayIndexById={imageDisplayIndexById}
              enabledDrawingMode={enabledDrawingMode}
              selectedNode={selectedNode}
              selectedNodes={selectedNodes}
              newAnnotation={newAnnotation}
              ref={interactionLayerRef}
              showBgImage={showBgImage}
              referenceSnapPoints={referenceSnapPoints}
              onCommitDrawing={({ points, event, cutHostId, options }) => {
                // « Point de repère »: a scope landmark, not an annotation.
                if (enabledDrawingMode === REFERENCE_POINT_DRAWING_MODE) {
                  return commitReferencePoint2d(points);
                }
                // « Réseau de points d'ancrage »: a chain of anchor points,
                // not an annotation.
                if (isAnchorNetworkDraft(newAnnotation)) {
                  return commitAnchorNetwork2d(points);
                }
                // « Altitude d'un point du fond de plan »: a pick, not an annotation.
                if (enabledDrawingMode === BASE_MAP_POINT_HEIGHT_DRAWING_MODE) {
                  return commitBaseMapPointHeight2d(points);
                }
                // COMPLETE_ANNOTATION: extend existing annotation
                if (options?.completeAnnotationId) {
                  return handleCompleteAnnotationCommit(points, options);
                }
                // Couper une surface: the trace cuts surfaces, it is
                // never stored (must run before the generic commit).
                if (type === SURFACE_CUT_TOOL_TYPE) {
                  return handleSurfaceCutCommit(points);
                }
                if (type === "SPLIT") {
                  return handleSplitCommit(points);
                } else if (cutHostId) {
                  if (
                    [
                      "RECTANGLE",
                      "POLYLINE_RECTANGLE",
                      "POLYGON_RECTANGLE",
                      "CUT_RECTANGLE",
                    ].includes(enabledDrawingMode) &&
                    points.length === 2
                  )
                    points = getPolylinePointsFromRectangle(
                      points,
                      orthoSnapAngleOffset
                    );
                  else if (
                    [
                      "CIRCLE",
                      "POLYLINE_CIRCLE",
                      "POLYGON_CIRCLE",
                      "CUT_CIRCLE",
                    ].includes(enabledDrawingMode)
                  )
                    points = getPolylinePointsFromCircle(points);
                  return handleCommitDrawing(points, { cutHostId });
                } else if (enabledDrawingMode === "MEASURE") {
                  return handleMeasureCommit(points, event);
                } else if (enabledDrawingMode === "IMAGE_SCALE") {
                  return handleImageScaleCommit(points, event);
                } else if (enabledDrawingMode === RECTANGLE_FILL_ZONE_MODE) {
                  return handleCommitRectangleFillZone(points);
                } else if (
                  [
                    "RECTANGLE",
                    "POLYLINE_RECTANGLE",
                    "POLYGON_RECTANGLE",
                    "CUT_RECTANGLE",
                  ].includes(enabledDrawingMode)
                ) {
                  return handleCommitDrawingFromRectangle(points, event);
                } else if (
                  [
                    "CIRCLE",
                    "POLYLINE_CIRCLE",
                    "POLYGON_CIRCLE",
                    "CUT_CIRCLE",
                  ].includes(enabledDrawingMode)
                ) {
                  return handleCommitDrawingFromCircle(points);
                } else if (enabledDrawingMode === "REVOLUTION_AXIS_PLAN") {
                  return handleCommitDrawingFromRevolutionAxis(points);
                } else if (enabledDrawingMode === "REVOLUTION_AXIS_SECTION") {
                  return handleCommitDrawingFromRevolutionAxisSection(points);
                } else if (enabledDrawingMode === "PHOTO_POSE") {
                  return handleCommitPhotoPose(points);
                } else if (
                  ["POLYLINE_CIRCLE_RADIUS", "POLYGON_CIRCLE_RADIUS"].includes(
                    enabledDrawingMode
                  )
                ) {
                  return handleCommitDrawingFromCircleRadius(points);
                } else if (
                  enabledDrawingMode === "REPOSITION_REVOLUTION_PLACEMENT"
                ) {
                  return handleRepositionRevolutionPlacement(points);
                } else if (
                  ["ARC", "POLYLINE_ARC"].includes(enabledDrawingMode)
                ) {
                  return handleCommitDrawingFromArc(points);
                } else {
                  console.log("handleCommitDrawing - points", points);
                  return handleCommitDrawing(points, options);
                }
              }}
              onCommitSplitAtVertex={handlePolylineSplitAtVertex}
              onCommitImageDrop={handleCommitImageDrop}
              onCommitImageFileDrop={handleCommitImageFileDrop}
              onImageFileDropError={handleImageFileDropError}
              onCommitObject3DFileDrop={handleCommitObject3DFileDrop}
              onCommitPointsFromSurfaceDrop={handleCommitPointsFromSurfaceDrop}
              onCommitColorZones={handleCommitColorZones}
              onCommitSimilarStrips={handleCommitSimilarStrips}
              onCommitDetectedFeatures={handleCommitDetectedFeatures}
              onCommitLocalizedRepair={handleCommitLocalizedRepair}
              onTemplateBrushClick={handleTemplateBrushClick}
              onHostPartBrushClick={handleHostPartBrushClick}
              onBaseMapVectorBrushClick={handleBaseMapVectorBrushClick}
              baseMapVectorPicker={baseMapVectorPicker}
              onAutoLineHover={handleAutoLineHover}
              onCopyStyleClick={handleCopyStyleClick}
              baseMapImageSize={
                baseMap?.getImageSize?.() || baseMap?.getImageSize?.()
              }
              pagePxPerPt={getPrintZonePxPerPt(resolvedPrintZone)}
              baseMapImageScale={baseMap?.getImageScale()}
              baseMapImageOffset={baseMap?.getImageOffset()}
              baseMapImageUrl={baseMap?.getUrl()}
              baseMapMainAngleInDeg={baseMap?.mainAngleInDeg}
              basePose={basePose}
              onBaseMapPoseChange={handleBaseMapPoseChange}
              activeContext={activeContext}
              annotations={annotations}
              onPointMoveCommit={handlePointMoveCommit}
              onPointsMoveCommit={handlePointsMoveCommit}
              onPointSnapReplace={handlePointSnapReplace}
              onToggleAnnotationPointType={handleToggleAnnotationPointType}
              onPointDuplicateAndMoveCommit={handleDuplicateAndMovePoint}
              onMultiVertexMoveCommit={handleMultiVertexMoveCommit}
              onDeletePoint={handleDeletePoint}
              onDeletePoints={handleDeletePoints}
              onHideSegment={handleHideSegment}
              onHideSegments={handleHideSegments}
              onRemoveCut={handleRemoveCut}
              onDeleteGuideLine={handleDeleteGuideLine}
              onDeleteIsoHeightLine={handleDeleteIsoHeightLine}
              onDeleteProfileLine={handleDeleteProfileLine}
              onDeleteLayoutLine={handleDeleteLayoutLine}
              onAnnotationMoveCommit={handleAnnotationMoveCommit}
              onSegmentSplit={handleSegmentSplit}
              onCutSegment={handleCutSegment}
              onIsolateSegment={handleIsolateSegment}
              onTechnicalReturn={handleTechnicalReturn}
              onSplitPolylineClick={handleSplitPolylineClick}
              onSplitPolylineEnter={handleSplitPolylineEnter}
              onSplitPolylineReset={resetSplitPolyline}
              onSplitPolylineClickPoint={handleSplitPolylineClickPoint}
              onJoinAnnotationsRect={handleJoinAnnotationsRect}
              onTransformToolClick={onTransformToolClick}
              onTransformToolMove={onTransformToolMove}
              transformToolExtraAnnotations={baseMapTraceAnnotations}
              onChatRepairRect={(rect) => dispatch(setChatRepairZone(rect))}
              onCommitGuideLine={handleCommitGuideLine}
              onCommitIsoHeightLine={handleCommitIsoHeightLine}
              onCommitInnerLine={handleCommitInnerLine}
              onCommitProfileLine={handleCommitProfileLine}
              onCommitLayoutLine={handleCommitFittedLayoutLine}
              onCommitRamp={handleCommitRamp}
              onProjectionSnapInsert={handleProjectionSnapInsert}
              snappingEnabled={isSnappingEnabled}
              baseMapMeterByPx={baseMap?.getMeterByPx()}
              legendFormat={legendFormat}
              onLegendFormatChange={handleLegendFormatChange}
              onCameraChangeExternal={() => {
                compareSliderRef.current?.updateClipRect?.();
                baseMapsCompareSliderRef.current?.updateClip?.();
                notifyCameraChange();
                notifyMapEditorCameraChange();
              }}
            >
              {/* Print zone world group: everything posed with basePose
                        (image, annotations, edit layers) — a PrintZoneLayer
                        drag transforms it imperatively, the sheet stays out. */}
              <g ref={printZoneWorldRef}>
                <g
                  style={
                    // Capture framing: never grey the content being captured.
                    (selectedNode || selectedNodes?.length > 0) &&
                    !imageModeActive
                      ? contextDimmedStyle
                      : contextNormalStyle
                  }
                >
                  <StaticMapContent
                    pagePxPerPt={getPrintZonePxPerPt(resolvedPrintZone)}
                    selectedNode={selectedNode}
                    selectedNodes={selectedNodes}
                    imageDisplayIndexById={imageDisplayIndexById}
                    bgImageUrl={bgImage?.url}
                    bgImageSize={bgImage?.imageSize}
                    showBgImage={showBgImage}
                    basePose={basePose}
                    baseMapImageUrl={baseMap?.getUrl()}
                    vectorsBaseMap={
                      getBaseMapVectorPackFileName(baseMap) ? baseMap : null
                    }
                    orthophotoBaseMapId={
                      baseMap?.isOrthophoto ? baseMap.id : null
                    }
                    baseMapImageSize={
                      baseMap?.getImageSize?.() || baseMap?.getImageSize?.()
                    }
                    annotations={displayAnnotations}
                    soloDimmedAnnotations={soloDimmedAnnotations}
                    soloDimStyle={soloDimStyle}
                    labelOverridesById={labelOverridesById}
                    legendItems={imageModeActive ? null : legendItems}
                    legendFormat={legendFormat}
                    sizeVariant={sizeVariant}
                    isEditingBaseMap={isBaseMapSelected}
                    hideBaseMapImage={hideBaseMapImage}
                    baseMapMeterByPx={baseMap?.meterByPx}
                    baseMapImageScale={baseMap?.getImageScale?.() ?? 1}
                    opacity={baseMapOpacity}
                    grayScale={baseMapGrayScale}
                    grayLevelThreshold={grayLevelThreshold}
                    versions={baseMap?.versions}
                    hiddenVersionIds={hiddenVersionIds}
                    selectedVersionId={selectedVersionId}
                    isBaseMapsViewer={viewerKey === "BASE_MAPS"}
                    isEditingVersion={
                      viewerKey === "BASE_MAPS" &&
                      !!selectedVersionId &&
                      showBgImage
                    }
                    versionCompareEnabled={versionCompareEnabled}
                    versionCompareId={versionCompareId}
                    baseMapOverlays={baseMapOverlays}
                    baseMapsCompareEnabled={Boolean(baseMapsCompareAxis)}
                    // compared base maps are content to read: not greyed
                    keepOverlayColors={
                      keepOverlayColors ||
                      overlaysNotGreyed ||
                      Boolean(baseMapsCompareAxis)
                    }
                    overlayImageDisplay={overlayImageDisplay}
                    overlayAnnotationsSelectable={overlayAnnotationsSelectable}
                  />
                </g>
                {/* Value maps ("cartes de valeurs") of the scope on this
                        base map: coloured mesh over the plan. Display-only. */}
                <LayerValueMaps2d baseMap={baseMap} basePose={basePose} />
                {/* 2. LAYER ÉDITION BASEMAP (Exclusif) */}
                {isBaseMapSelected && (
                  <EditedBaseMapLayer
                    basePose={basePose}
                    baseMapImageUrl={baseMap?.getUrl()}
                    baseMapImageSize={
                      baseMap?.getImageSize?.() || baseMap?.getImageSize?.()
                    }
                  />
                )}
                {/* 2b. LAYER ÉDITION VERSION (BASE_MAPS viewer only) */}
                {viewerKey === "BASE_MAPS" &&
                  selectedVersionId &&
                  showBgImage &&
                  (() => {
                    const selectedVersion = baseMap?.versions?.find(
                      (v) => v.id === selectedVersionId
                    );
                    if (!selectedVersion) return null;
                    const vUrl =
                      selectedVersion.image?.imageUrlClient ??
                      selectedVersion.image?.imageUrlRemote;
                    const vSize = selectedVersion.image?.imageSize;
                    const vTransform =
                      versionTransformOverride?.versionId === selectedVersionId
                        ? versionTransformOverride.transform
                        : selectedVersion.transform || {
                            x: 0,
                            y: 0,
                            rotation: 0,
                            scale: 1,
                          };
                    return (
                      <EditedVersionLayer
                        basePose={basePose}
                        versionTransform={vTransform}
                        versionImageUrl={vUrl}
                        versionImageSize={vSize}
                        versionId={selectedVersionId}
                        baseMapId={baseMap?.id}
                      />
                    );
                  })()}
                {isLegendSelected && (
                  <EditedLegendLayer
                    legendItems={legendItems}
                    spriteImage={spriteImage}
                    legendFormat={legendFormat}
                  />
                )}

                {!isBaseMapSelected && (
                  <EditedObjectLayer
                    basePose={basePose}
                    annotations={annotations}
                    spriteImage={spriteImage}
                    imageDisplayIndexById={imageDisplayIndexById}
                    selectedNode={selectedNode}
                    selectedNodes={selectedNodes}
                    baseMapMeterByPx={baseMap?.getMeterByPx()} // If needed for width calc
                    baseMapImageScale={baseMap?.getImageScale?.() ?? 1}
                  />
                )}

                {/* Overlaid base maps: names (select) + frame / move /
                        rotate of the selected one. Dessin and BaseMaps
                        modules. */}
                {baseMapOverlays.length > 0 &&
                  (isDessinModule || forViewerKey === "BASE_MAPS") &&
                  !imageModeActive && (
                    <OverlayBaseMapsTransformLayer
                      overlays={baseMapOverlays}
                      hostBaseMap={baseMap}
                      basePose={basePose}
                      selectedBaseMapId={selectedOverlayBaseMapId}
                      interactive={!enabledDrawingMode && !isReadOnlyScope}
                      onSelect={handleOverlayBaseMapSelect}
                      onDeselect={handlePrintZoneDeselect}
                      onCommit={handleOverlayBaseMapCommit}
                    />
                  )}

                {/* PhotoPlan focus mask (photo baseMaps): blurs everything
                        outside the selected plan's zone. Display-only. */}
                {baseMap?.isPhoto && (
                  <PhotoPlanMaskLayer baseMap={baseMap} basePose={basePose} />
                )}

                {/* "Détection auto" scan effect over the base map while an AI
                        session runs on (this base map, selected listing). */}
                <LayerAiDetectionScan baseMap={baseMap} basePose={basePose} />

                {/* Scale figure (« Personnage » command): round avatar where
                        the character stands, on horizontal base maps. */}
                {forViewerKey === "MAP" && (
                  <LayerScaleFigure2d baseMap={baseMap} basePose={basePose} />
                )}

                {/* Reference points of the scope (« Point de repère »
                        command), projected on this base map. */}
                <LayerReferencePoints2d
                  items={referencePointsOnBaseMap}
                  basePose={basePose}
                  baseMap={baseMap}
                  annotations={annotations}
                  interactive={!enabledDrawingMode}
                  readOnly={isReadOnlyScope}
                />

                {/* Anchor networks of the scope on this base map
                        (« Réseaux de points d'ancrage » commands), over
                        every annotation. */}
                <LayerAnchorNetworks2d
                  networks={anchorNetworksOnBaseMap}
                  basePose={basePose}
                  baseMap={baseMap}
                  annotations={annotations}
                  interactionLayerRef={interactionLayerRef}
                  onPointsMoved={({ movedPointIds, annotationIds }) =>
                    reflowOpenings({ movedPointIds, hostIds: annotationIds })
                  }
                  interactive={!enabledDrawingMode}
                  readOnly={isReadOnlyScope}
                />

                {/* Traces of the VERTICAL base maps switched on in the
                        list: red line, offset bands, pose handles. */}
                <LayerBaseMapTraces2d
                  traces={baseMapTraces}
                  basePose={basePose}
                  baseMap={baseMap}
                  annotations={annotations}
                  onPoseCommit={handleOverlayBaseMapCommit}
                  interactive={!enabledDrawingMode}
                  readOnly={isReadOnlyScope}
                />

                {/* Local frames ("repère local") of the annotations showing
                        theirs: moved / turned by drag. */}
                <LayerAnnotationLocalFrames2d
                  annotations={annotations}
                  baseMap={baseMap}
                  basePose={basePose}
                  interactive={!enabledDrawingMode && !isReadOnlyScope}
                />

                {/* PhotoPlan quick-flatten guide lines (Transfo. tool):
                        draggable vanishing lines over the photo. */}
                {baseMap?.isPhoto && (
                  <PhotoPlanGuideLinesLayer
                    baseMap={baseMap}
                    basePose={basePose}
                  />
                )}

                {/* Read-only reprojection of the annotations drawn on the
                        flattened counterparts ("mise à plat", whole-photo and
                        zone plans). Self-hiding. */}
                {baseMap?.isPhoto && (
                  <PhotoPlanReprojectedAnnotationsLayer
                    baseMap={baseMap}
                    basePose={basePose}
                  />
                )}
              </g>

              {/* Print zone: dashed sheet frame (+ name in Dessin), outside
                        the dimmed group so it stays clickable with a selection. */}
              {isPrintZoneLayerShown && (
                <PrintZoneLayer
                  baseMap={baseMap}
                  basePose={basePose}
                  isSelected={isPrintZoneSelected}
                  explicitlySelected={isPrintZoneExplicitlySelected}
                  printZoneFocused={isPrintZoneFocused}
                  interactive={printZoneInteractive && !imageModeActive}
                  showName={forViewerKey === "MAP"}
                  showSheet={showPrintZoneSheet}
                  onSelect={handlePrintZoneSelect}
                  onSelectBaseMap={handleBaseMapNameSelect}
                  onDeselect={handlePrintZoneDeselect}
                  onLiveTransform={handlePrintZoneLiveTransform}
                  onCommit={handlePrintZoneCommit}
                />
              )}
            </InteractionLayer>
            </PxSizingContext.Provider>

            {/* Editor chrome (ortho snap, clipping plane, edit scale…) is
                    hidden while a capture frame is active (POV framing or the
                    CAPTURE export) so it never lands in the generated image and
                    the framed view stays clean. */}
            {!imageModeActive && (
              <UILayer
                mapController={interactionLayerRef.current}
                onResetCamera={handleResetCamera}
                viewport={viewport}
                isActiveViewer={isActiveViewer}
              />
            )}
          </InteractionProvider>

          {/* PhotoPlan chips band (photo baseMaps) */}
          {baseMap?.isPhoto && !imageModeActive && (
            <TopPhotoPlanChips baseMap={baseMap} />
          )}

          {/* Image file missing on this device (hidden folder at save time):
              low-res preview or blank page under the annotations */}
          {baseMap?.isFileMissing?.() && !imageModeActive && (
            <WarningBaseMapFileMissing hasPreview={baseMap.isPreviewOnly()} />
          )}

          {/* Version compare slider overlay */}
          {versionCompareEnabled && versionCompareId && (
            <CompareVersionSlider
              ref={compareSliderRef}
              getCameraMatrix={() =>
                interactionLayerRef.current?.getCameraMatrix?.()
              }
              basePose={basePose}
              containerBounds={{ width: bounds.width, height: bounds.height }}
              activeVersionLabel={baseMap?.getActiveVersion?.()?.label}
              comparedVersionLabel={
                baseMap?.versions?.find((v) => v.id === versionCompareId)?.label
              }
            />
          )}

          {/* « Comparer les fonds de plan » slider overlay (Dessin module) */}
          {baseMapsCompareAxis && (
            <CompareBaseMapsSlider
              // the line / handle positions are written imperatively
              key={baseMapsCompareAxis}
              ref={baseMapsCompareSliderRef}
              axis={baseMapsCompareAxis}
              mainLabel={baseMap?.name}
              othersLabel={
                baseMapOverlays.length === 1
                  ? baseMapOverlays[0].baseMap?.name
                  : otherBaseMapsS
              }
            />
          )}

          {showPrintableMap && (
            <PrintableMap
              ref={printableMapRef}
              bgImageUrl={bgImage?.url}
              bgImageSize={bgImage?.imageSize}
              showBgImage={showBgImage}
              basePose={basePose}
              baseMapImageUrl={baseMap?.getUrl()}
              baseMapImageSize={
                baseMap?.getImageSize?.() || baseMap?.getImageSize?.()
              }
              annotations={displayAnnotations}
              soloDimmedAnnotations={soloDimmedAnnotations}
              soloDimStyle={soloDimStyle}
              spriteImage={spriteImage}
              baseMapMeterByPx={baseMap?.getMeterByPx()}
              legendItems={legendItems}
              legendFormat={legendFormat}
              versions={baseMap?.versions}
            />
          )}

          {/* Viewer / Infos modules: hover tooltip of the overlaid base maps'
              annotations (not pointer-interactive, own hit test). */}
          {keepOverlayColors &&
            isActiveViewer &&
            baseMapOverlays.length > 0 && (
              <OverlayAnnotationsTooltip overlays={baseMapOverlays} />
            )}

          {/* Active instance only (this editor is mounted for MAP and
                BASE_MAPS): the redux-driven "Evider" dialog must render once */}
          {isActiveViewer && <DialogHollowOutAnnotationOutlet />}
          <DeferredCommitDialogOutlet
            pending={deferredCommit.pending}
            onResume={deferredCommit.resumeCommit}
            onCancel={deferredCommit.cancelCommit}
          />
          {/* MAP instance only: the BASE_MAPS viewer mounts this editor too,
                and the redux-driven dialog must not render twice */}
          {isMapViewer && <ProcedureAutoLaunchDialogOutlet />}
          {/* Edit toolbars: in the layout-level host too, so they can be
              dragged over the top bar and the commands toolbar. */}
          <PortalEditorFloatingPanels>
            <PopperEditAnnotation viewerKey={forViewerKey} />
            <PopperReferencePoint viewerKey={forViewerKey} />
            <PopperEditBaseMap viewerKey={forViewerKey} />
            <PopperBaseMapTraceSegment
              traces={baseMapTraces}
              viewerKey={forViewerKey}
            />
            <PopperBaseMapTracePreview
              traces={baseMapTracePreviewEntries}
              annotations={tracePreviewAnnotations}
              overlays={baseMapOverlays}
              hostBaseMap={baseMap}
              viewerKey={forViewerKey}
              readOnly={isReadOnlyScope}
            />
            {/* MAP instance only, like the avatar (LayerScaleFigure2d) */}
            {forViewerKey === "MAP" && (
              <PopperScaleFigureSectionView
                baseMap={baseMap}
                viewerKey={forViewerKey}
              />
            )}
            <PopperEditAnnotations
              viewerKey={forViewerKey}
              allAnnotations={annotations}
              enableAlign
            />
          </PortalEditorFloatingPanels>
          <PopperEditScale viewerKey={forViewerKey} />
          <PopperImageScale viewerKey={forViewerKey} />
          <DialogChangeAnnotationImage />

          {/* <DialogAutoMigrateToMapEditorV3 /> */}

          <LayerTools />

          {/* Blocks (Features/blocks): the geometry of each block, rendered
              once — every instance is a <use> of it. */}
          {registersCamera && (
            <BlockDefinitionsDefs
              hostMeterByPx={baseMap?.getMeterByPx?.()}
              hostContainerK={basePose?.k ?? 1}
            />
          )}

          {!versionCompareEnabled &&
            !imageModeActive &&
            !dessinPanelDocked &&
            !dessinGridOpen &&
            !viewerPanelDocked &&
            !isPhotosModule &&
            (forViewerKey !== "BASE_MAPS" || !leftPanelDocked) && (
              /* Rendered in the layout-level host (over the top bar,
                       under the editors' panels). */
              <PortalEditorFloatingPanels hidden={compactLayout && !isPhoneLayout}>
                <PopperMapListings />
                {/* Base maps list detached from the popper above. */}
                <PopperBaseMapsList />
                {/* Photos of the base map (right side). */}
                <PopperImages
                  images={imageAnnotations}
                  indexById={imageDisplayIndexById}
                  anchorProjector={anchorProjector2d}
                  hostInvalidateKey={`${basePose?.x}|${basePose?.y}|${basePose?.k}`}
                />
              </PortalEditorFloatingPanels>
            )}

          {/* Photos in "print zones" mode: tiles along the 4 edges of the
                editor (not tied to the listings popper gates above). */}
          {isActiveViewer &&
            !versionCompareEnabled &&
            !imageModeActive &&
            !dessinGridOpen &&
            !isPhotosModule && (
              <PortalEditorFloatingPanels>
                <ImagesPrintZonesOverlay
                  images={imageAnnotations}
                  indexById={imageDisplayIndexById}
                  anchorProjector={anchorProjector2d}
                  hostInvalidateKey={`${basePose?.x}|${basePose?.y}|${basePose?.k}`}
                />
              </PortalEditorFloatingPanels>
            )}

          {/* Fonds de plan module with the docked panel: the listings
                popper (which hosts the drawing helper) is not mounted, so
                the helper of an armed section mark shows on its own. */}
          {forViewerKey === "BASE_MAPS" &&
            isActiveViewer &&
            leftPanelDocked &&
            !versionCompareEnabled &&
            !imageModeActive &&
            Boolean(enabledDrawingMode) &&
            isBaseMapLinkDraft(newAnnotation) && (
              <PortalEditorFloatingPanels>
                <PopperDrawingHelper />
              </PortalEditorFloatingPanels>
            )}

          {/* Dessin module with the docked panel: floating paste / subtract
                helpers only — listings and the drawing helper live in the
                panel. The helper content is portaled INTO the panel from here
                so it keeps this editor's SmartZoomProvider (loupe). */}
          {dessinPanelDocked &&
            !dessinGridOpen &&
            !versionCompareEnabled &&
            !imageModeActive && (
              <>
                <FloatingHelpersDessin />
                <PanelDrawingHelperPortal />
              </>
            )}

          {/* Work-package link mode helper (PLANNING) — self-guards on the
                linkingWorkPackageId flag. (The business-object one lives in
                the helper chain of PopperMapListings, like the drawing
                helper.) */}
          {!versionCompareEnabled && !imageModeActive && (
            <PopperLinkWorkPackageHelper />
          )}

          {imageModeActive && (
            <ImageModeOverlay
              viewportWidth={bounds.width}
              viewportHeight={bounds.height}
              legendItems={businessObjectLegendItems ?? imageModeLegendItems}
              spriteImage={spriteImage}
              qtiesById={legendQtiesById}
              imageAnnotations={imageAnnotations}
              anchorProjector={anchorProjector2d}
            />
          )}

          {/* Base maps grid: overlay of the editor (same screen rect, so
                a sheet is handed over between both cameras in place). It
                stacks UNDER PopperMapListings, which stays usable over it. */}
          {baseMapsGridMounted && !imageModeActive && (
            <LayerBaseMapsGrid forViewerKey={forViewerKey} />
          )}
          {/* Pinned grid (SCOPE module): the shared "MAP" instance keeps
                its grid open (re-opened after every reducer close). */}
          {isMapViewer && isActiveViewer && (
            <BaseMapsGridPinnedController
              imageModeActive={imageModeActive}
              showBgImage={showBgImage}
            />
          )}

          {/* Export rapide only — the POV and capture-tool save bars carry
                their own X */}
          {isMapViewer && imageModeEnabled && !povFramingActive && (
            <ButtonCloseImageMode />
          )}
        </Box>
      </DrawingMetricsProvider>
    </SmartZoomProvider>
  );
}
