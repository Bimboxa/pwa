// components/InteractionLayer.jsx
import { useEffect, useRef, useState, useImperativeHandle, forwardRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';

import { useDispatch, useSelector, useStore } from 'react-redux';
import { nanoid } from '@reduxjs/toolkit';

import { useInteraction } from '../context/InteractionContext';

import { setSelectedEntityId } from 'Features/entities/entitiesSlice';
import { setEnabledDrawingMode, setSelectedNodes, setMapEditorMode, setDraftPropsForTemplate } from 'Features/mapEditor/mapEditorSlice';
import { setSelectedNode, toggleSelectedNode } from 'Features/mapEditor/mapEditorSlice';
import { setTouchHasPendingPoint, setTouchPointDragActive } from 'Features/mapEditor/mapEditorSlice';
import { setSelectedPhotoId } from 'Features/photos/photosSlice';
import { isPhotoNodeId, getPhotoIdFromNodeId } from 'Features/photos/constants/photoNode';
import { setSelectedMenuItemKey } from 'Features/rightPanel/rightPanelSlice';
import { setAnnotationToolbarPosition, setAnnotationsToolbarPosition } from 'Features/mapEditor/mapEditorSlice';
import { setImageModeLegendSelected } from 'Features/mapEditor/mapEditorSlice';
import { setHollowOutDialogAnnotationId } from 'Features/mapEditor/mapEditorSlice';
import { setRectPlacementAnchor, setRectPlacementQuarterTurned } from 'Features/mapEditor/mapEditorSlice';
import { selectCaptureFramingActive, selectEffectiveViewerKey } from 'Features/viewers/utils/effectiveViewerKey';
import { isThreedFamilyViewerKey } from 'Features/viewers/utils/threedViewerKeys';
import { selectPdfEditorOpen } from 'Features/pdfEditor/pdfEditorSlice';
import {
  dataTransferMayHoldImage,
  collectImageDropData,
  resolveImageDropData,
} from 'Features/imageAnnotations/utils/getImageFilesFromDataTransfer';
import dataTransferMayHoldModelFile, {
  getModelFilesFromDataTransfer,
} from 'Features/object3D/utils/dataTransferMayHoldModelFile';
import DropGhostObject3D from 'Features/object3D/components/DropGhostObject3D';
import {
  setPasteClipboard,
  clearPasteClipboard,
  rotatePasteClipboard,
  flipPasteClipboardX,
  setPasteDetectionMode,
} from 'Features/mapEditor/mapEditorSlice';
import {
  setAnchorSourceAnnotationId,
  setSubtractSourceAnnotationId,
  setSubtractTargetAnnotationId,
  setSweepProfileAnnotationId,
  setFixedLength,
  toggleSmartDetectEnabled,
  cycleLoupeAspect,
  setSmartDetectionPresent,
  setSmartDetectMode,
  setAutoLineHoverEnabled,
  setTemplatePickEnabled,
  setGlobalDetectionRunning,
  setAutoOffsetsOnCommit,
  setTemplateBrushDuplicateTarget,
  setRepairMode,
  setSegmentSnapDirection,
  clearConstraintBuffer,
  appendToPatternRepeatBuffer,
  deleteLastPatternRepeatBuffer,
  clearPatternRepeatBuffer,
  requestStepsFocus,
  clearStepsBuffer,
} from 'Features/mapEditor/mapEditorSlice';
import { setColorToReplace } from 'Features/opencv/opencvSlice';
import { setTempAnnotations, setNewAnnotation, patchNewAnnotation, triggerAnnotationsUpdate } from 'Features/annotations/annotationsSlice';
import getDraftFieldVisibility from 'Features/mapEditor/utils/getDraftFieldVisibility';
import isOpeningAnnotation, { getOpeningType } from 'Features/annotations/utils/isOpeningAnnotation';
import { isSurfaceCutDraft } from 'Features/surfaceCut/utils/surfaceCutTools';
import { HEIGHT_CUT_PART_TYPE, HEIGHT_FACE_PART_TYPE } from 'Features/heightCuts/constants/heightCutConstants';
import { INNER_ZONE_PART_TYPE, parseInnerZonePartId } from 'Features/innerLines/utils/innerZonePartIds';
import { removeInnerZoneFaceService } from 'Features/innerLines/services/updateInnerZoneFaceService';
import removeHeightFacePartService from 'Features/heightCuts/services/removeHeightFacePartService';
import deleteInnerLinesService from "Features/innerLines/services/deleteInnerLinesService";
import { INNER_LINE_PART_TYPE, parseInnerLinePartId } from "Features/innerLines/utils/innerLinePartIds";
import {
  setAnchorPosition,
  setClickedNode,
} from "Features/contextMenu/contextMenuSlice";

import {
  setSelectedItem,
  setSelectedItems,
  toggleItemSelection,
  setSubSelection,
  clearSelection,
  selectSelectedItems,
  selectSelectedPointId,
  selectSelectedPartId,
  selectSelectedPointIds,
  setSelectedPointIds,
  toggleSelectedPointId,
  clearSelectedPointIds,
  selectSelectedPartIds,
  setSelectedPartIds,
  toggleSelectedPartId,
  clearSelectedPartIds,
  setShowAnnotationsProperties,
  triggerSelectionBack,
} from "Features/selection/selectionSlice";

import useResetNewAnnotation from 'Features/annotations/hooks/useResetNewAnnotation';
import useAnnotationOpenings from 'Features/annotations/hooks/useAnnotationOpenings';
import useLassoSelection from 'Features/mapEditorGeneric/hooks/useLassoSelection';
import useLassoPointSelection from 'Features/annotations/hooks/useLassoPointSelection';
import getAnnotationLassoSegments from 'Features/annotations/utils/getAnnotationLassoSegments';
import getAnnotationIdsInBox from 'Features/annotations/utils/getAnnotationIdsInBox';
import useSelectedNodes from 'Features/mapEditor/hooks/useSelectedNodes';
import useAnnotationPermissions from 'Features/mapEditor/hooks/useAnnotationPermissions';
import usePointDrag from 'Features/mapEditor/hooks/usePointDrag';
import useAnnotationDrag from 'Features/mapEditor/hooks/useAnnotationDrag';
import useDrawingCommit from 'Features/mapEditor/hooks/useDrawingCommit';
import useDrawTemplatePick from 'Features/mapEditor/hooks/useDrawTemplatePick';
import useSaveTempAnnotations from 'Features/mapEditor/hooks/useSaveTempAnnotations';
import useBaseMapDrag from 'Features/mapEditor/hooks/useBaseMapDrag';
import useVersionDrag from 'Features/mapEditor/hooks/useVersionDrag';
import useCalibrationDrag from 'Features/mapEditor/hooks/useCalibrationDrag';
import useLegendDrag from 'Features/mapEditor/hooks/useLegendDrag';

import buildPasteClipboard from "Features/mapEditor/utils/buildPasteClipboard";
import findPolygonContaining from 'Features/geometry/utils/findPolygonContaining';
import createInnerPointService from 'Features/points/services/createInnerPointService';

import Box from '@mui/material/Box';
import MapEditorViewport from 'Features/mapEditorGeneric/components/MapEditorViewport';
import DrawingLayer from 'Features/mapEditorGeneric/components/DrawingLayer';
import ChatRepairZoneLayer from 'Features/mapEditorGeneric/components/ChatRepairZoneLayer';
import PasteAnnotationPreviewLayer from 'Features/mapEditorGeneric/components/PasteAnnotationPreviewLayer';
import BrushDrawingLayer from 'Features/mapEditorGeneric/components/BrushDrawingLayer';
import ScreenCursorV2 from 'Features/mapEditorGeneric/components/ScreenCursorV2';
import SnappingLayer from 'Features/mapEditorGeneric/components/SnappingLayer';
import AxisSnapLayer from 'Features/mapEditorGeneric/components/AxisSnapLayer';
import TransientTopologyLayer from 'Features/mapEditorGeneric/components/TransientTopologyLayer';
import TransientAnnotationLayer from 'Features/mapEditorGeneric/components/TransientAnnotationLayer';
import DropZoneLayer from 'Features/mapEditorGeneric/components/DropZoneLayer';

import TransientDetectedShapeLayer from 'Features/mapEditorGeneric/components/TransientDetectedShapeLayer';
import TransientOpeningSegmentLayer from 'Features/mapEditorGeneric/components/TransientOpeningSegmentLayer';
import computeWrapperBbox from '../utils/computeWrapperBbox';
import anchorAnnotationToTarget from 'Features/annotations/services/anchorAnnotationToTarget';
import addAnnotationSubtraction from 'Features/annotations/services/addAnnotationSubtraction';
import addAnnotationSubtractions from 'Features/annotations/services/addAnnotationSubtractions';
import bakeSubtractionPickService from 'Features/annotationMesh3d/services/bakeSubtractionPickService';
import pickAnnotationForBusinessObjectLinkService from 'Features/businessObjects/services/pickAnnotationForBusinessObjectLinkService';
import { setLinkingBusinessObjectId, setLinkingWorkPackageId, triggerRelsWorkPackageAnnotationUpdate } from 'Features/businessObjects/businessObjectsSlice';
import pickHostPartForBusinessObjectLinkService from 'Features/businessObjects/services/pickHostPartForBusinessObjectLinkService';
import toggleAnnotationWorkPackageLinkService from 'Features/businessObjects/services/toggleAnnotationWorkPackageLinkService';
import { isForeignFootprintId } from 'Features/annotations/constants/foreignFootprint';
import prepareFootprintCloneSource from 'Features/annotations/utils/prepareFootprintCloneSource';
import { createSweepAlongLineService, SWEEP_ERROR_MESSAGES } from 'Features/annotations/services/sweepAlongLineService';
import buildAnnotationSelectionItem from 'Features/annotations/utils/buildAnnotationSelectionItem';
import collectAnnotationNodesAtClientPoint from 'Features/mapEditor/utils/collectAnnotationNodesAtClientPoint';
import { setPickStack, clearPickStack, getNextPickStackItem } from 'Features/selection/services/pickStackStore';
import updateAnnotationService from 'Features/annotations/services/updateAnnotationService';
import AnnotationEditingWrapper from './AnnotationEditingWrapper';
import applyDeltaPosToAnnotation from 'Features/mapEditorGeneric/utils/applyDeltaPosToAnnotation';
import { fitLayoutLineToAnnotation } from "Features/annotations/utils/fitLayoutLineToContour";
import { isTemplatelessAnnotation } from "Features/annotations/utils/templatelessAnnotations";
import computeLayoutLineBars, {
  getClosestLayoutLineBarIndex,
  getLayoutLineRingsPx,
  getLayoutLineSamplePosition,
  getLayoutLineSampleStart,
  LAYOUT_LINE_DEFAULTS,
} from "Features/annotations/utils/computeLayoutLineBars";
import { setLayoutLineSampleDrag } from "Features/annotations/utils/layoutLineSampleDragStore";
import updateLayoutLineSamplePositionService from "Features/annotations/services/updateLayoutLineSamplePositionService";

import ClosingMarker from 'Features/mapEditorGeneric/components/ClosingMarker';
import HelperScale from 'Features/mapEditorGeneric/components/HelperScale';
import MapTooltip from 'Features/mapEditorGeneric/components/MapTooltip';
import CursorAltitudeBadge from 'Features/mapEditorGeneric/components/CursorAltitudeBadge';
import DrawingLengthBadge from 'Features/mapEditorGeneric/components/DrawingLengthBadge';
import formatSegmentLengthDisplay from 'Features/annotations/utils/formatSegmentLengthDisplay';
import getBaseMapTransform from 'Features/baseMaps/js/getBaseMapTransform';
import getAnnotationHeightAtPoint from 'Features/annotations/utils/getAnnotationHeightAtPoint';
import getScene3dHeightAtPx, { getScene3dScanPointFromPx } from 'Features/scene3d/utils/getScene3dHeightAtPx';
import { ensureScene3dHeightMap, getScene3dHeightMap, getScene3dHeightMapEntryStatus } from 'Features/scene3d/services/scene3dHeightMapStore';
import getLocalScanHeightAtPx from 'Features/localScans/utils/getLocalScanHeightAtPx';
import { getLocalScanHeightSceneId } from 'Features/localScans/utils/localScanHeightSceneId';
import { ensureLocalScanHeightMap } from 'Features/localScans/services/localScanHeightMapService';
import SmartDetectLayer from 'Features/mapEditorGeneric/components/SmartDetectLayer';
import TransientOrthoPathsLayer from 'Features/mapEditorGeneric/components/TransientOrthoPathsLayer';
import TransientDetectedStripsLayer from 'Features/mapEditorGeneric/components/TransientDetectedStripsLayer';
import TransientDetectedPolygonLayer from 'Features/mapEditorGeneric/components/TransientDetectedPolygonLayer';
import TransientRoomWindowLayer from 'Features/mapEditorGeneric/components/TransientRoomWindowLayer';
import TransientHighlightStrokeLayer from 'Features/mapEditorGeneric/components/TransientHighlightStrokeLayer';
import TransientFreehandStrokeLayer from 'Features/mapEditorGeneric/components/TransientFreehandStrokeLayer';
import TransientDetectedPatternLayer from 'Features/mapEditorGeneric/components/TransientDetectedPatternLayer';
import getConcernedAnnotationIds from 'Features/localizedRepair/utils/getConcernedAnnotationIds';
import buildRepairProposal from 'Features/localizedRepair/utils/buildRepairProposal';
import { REPAIR_KEY_TO_MODE } from 'Features/localizedRepair/constants/repairShortcuts';
import extractAnnotationImagePatch from 'Features/annotations/utils/extractAnnotationImagePatch';
import { testIsWhitePageUrl } from 'Features/baseMaps/utils/createWhitePageImage';
import LabelEditorGridStep from 'Features/editorGrid/components/LabelEditorGridStep';
import GridSnapMarker from 'Features/editorGrid/components/GridSnapMarker';
import useEditorGrid from 'Features/editorGrid/hooks/useEditorGrid';
import getGridSnap from 'Features/editorGrid/utils/getGridSnap';
import getDisplayedGrid, { getPxPerMeter } from 'Features/editorGrid/utils/getDisplayedGrid';
import transformImageData from 'Features/annotations/utils/transformImageData';
import slideProfileLineAlongGuide from 'Features/elevation/utils/slideProfileLineAlongGuide';
import prepareCopiedSegmentCreation, { getSegmentMergeReachPx, isCopiedSegment } from 'Features/smartDetect/utils/prepareCopiedSegmentCreation';
import mergeCreatedSegmentService from 'Features/annotations/services/mergeCreatedSegmentService';
import runPatternDetection from 'Features/smartDetect/utils/runPatternDetection';
import detectWallHoverCandidate from 'Features/smartDetect/utils/detectWallHoverCandidate';
import adjustPasteCandidate, { isPasteAdjustEligible, snapSegmentToDarkBand } from 'Features/smartDetect/utils/adjustPasteCandidate';
import repairOrthoJunctions, { buildJunctionNeighbors } from 'Features/smartDetect/utils/repairOrthoJunctions';
import buildWallLineMasks from 'Features/smartDetect/utils/buildWallLineMasks';
import detectRoomAtPoint, { getFrameRectangle } from 'Features/smartDetect/utils/detectRoomAtPoint';
import runGlobalFloorPlanDetection from 'Features/smartDetect/utils/runGlobalFloorPlanDetection';
import useCreateAnnotationsFromDetectedMatches from 'Features/annotations/hooks/useCreateAnnotationsFromDetectedMatches';
import detectPolygonFromAnnotations from 'Features/smartDetect/utils/detectPolygonFromAnnotations';
import detectStripFromLoupe from 'Features/smartDetect/utils/detectStripFromLoupe';
import buildExclusionMask from 'Features/smartDetect/utils/buildExclusionMask';
import { buildSegmentPasteDebugCase } from 'Features/smartDetect/utils/segmentPasteDebugCase';
import {
  DEFAULT_WALL_CANDIDATES_CM,
  scoreSegmentAtWidth,
  dedupeSegmentsKeepBestScore,
} from 'Features/smartDetect/utils/autoDetectStripWidth';
import getStripePolygons from 'Features/geometry/utils/getStripePolygons';
import throttle from 'Features/misc/utils/throttle';
import CalibrationLayer from './CalibrationLayer';
import useMainBaseMap from 'Features/mapEditor/hooks/useMainBaseMap';
import LassoOverlay from 'Features/mapEditorGeneric/components/LassoOverlay';


import mergeBboxes from 'Features/misc/utils/mergeBboxes';
import snapToAngle from 'Features/mapEditor/utils/snapToAngle';
import getBestSnap from 'Features/mapEditor/utils/getBestSnap';
import getRectangleSizeLocks from "Features/rectangles/utils/getRectangleSizeLocks";
import getRectangleCorners from "Features/rectangles/utils/getRectangleCorners";
import {
  RECTANGLE_ROTATE_STEP_DEG,
  RECTANGLE_ROTATE_FINE_STEP_DEG,
  RECTANGLE_QUARTER_TURN_DEG,
  RECTANGLE_FILL_ZONE_MODE,
  RECTANGLE_PLACEMENT_MODES,
  getRectangleDraftConstraints,
  getRectangleFromTwoPoints,
  getDrawnRectangleFromTwoPoints,
  getRectanglePlacementRotation,
  getNextRectanglePlacementAnchorKey,
  isRectangleOneClickPlacement,
} from "Features/rectangles/utils/rectanglePlacement";
import {
  computeSegmentDragMoves,
  computeVertexDragMoves,
} from 'Features/geometry/utils/computeConstrainedDragMoves';
import { setDragCursor, clearDragCursor } from 'Features/mapEditor/utils/dragCursor';
import computeOpeningSegmentPlacement from 'Features/mapEditor/utils/computeOpeningSegmentPlacement';
import getOpeningHostSlide from 'Features/annotations/utils/getOpeningHostSlide';
import getOpeningStrokeFromHost from 'Features/mapEditor/utils/getOpeningStrokeFromHost';
import getAxisSnap from 'Features/mapEditor/utils/getAxisSnap';
import getAxisFrameFromDirection from 'Features/mapEditor/utils/getAxisFrameFromDirection';
import getSnapModes from 'Features/mapEditor/utils/getSnapModes';
import getEffectiveDetectionMode, { SEGMENT_SNAP_MODES, SMART_DETECT_UI_MODES } from 'Features/mapEditor/utils/getEffectiveDetectionMode';
import getAnnotationEditionPanelAnchor from 'Features/annotations/utils/getAnnotationEditionPanelAnchor';
import pasteAnnotationService from 'Features/mapEditor/services/pasteAnnotationService';
import getAnnotationLabelPropsFromAnnotation from 'Features/annotations/utils/getAnnotationLabelPropsFromAnnotation';
import { isAnnotationLabelNodeId, getAnnotationIdFromLabelNodeId, buildAnnotationLabelSelectionItem } from 'Features/annotations/utils/annotationLabelSelection';
import { hideAnnotations } from 'Features/hiddenAnnotations/hiddenAnnotationsSlice';
import { AXIS_SNAP_SCREEN_PX, NOMENCLATURE_ITEM_MODE } from 'Features/annotationNomenclatures/constants/nomenclatureConstants';
import { isNomenclatureItem } from 'Features/annotationNomenclatures/utils/nomenclaturePredicates';
import {
  cancelNomenclatureItemStep,
  createNomenclatureItemDragConstraint,
  fireNomenclatureItemClick,
} from 'Features/annotationNomenclatures/utils/nomenclatureItemStore';
import { HIDE_ANNOTATION_MODE } from 'Features/commandsToolbar/commands/hideAnnotation/hideAnnotationMode';
import { AUTO_LINE_MODE } from 'Features/commandsToolbar/commands/autoLine/autoLineMode';
import { AUTO_OUTLINE_MODE, isAutoWallMode } from 'Features/commandsToolbar/commands/autoOutline/autoOutlineMode';
import { selectAutoLineHoverOffered } from 'Features/vectorImport/utils/autoLineHover';
import { selectTemplatePickOffered } from 'Features/mapEditor/utils/drawTemplatePick';
import { OFFSET_MODE } from "Features/offset/constants/offsetConstants";
import { fireOffsetClick } from "Features/offset/services/offsetSessionStore";
import { COPY_ANNOTATION_STYLE_MODE } from 'Features/annotations/constants/copyAnnotationStyleMode';
import toggleSelectedNodeFunction from '../utils/toggleSelectedNode';

import { setToaster } from "Features/layout/layoutSlice";
import db from "App/db/db";
import cv from "Features/opencv/services/opencvService";
import editor from "App/editor";
import getTopMiddlePoint from 'Features/geometry/utils/getTopMiddlePoint';

import getAnnotationBBox from 'Features/annotations/utils/getAnnotationBbox';
import getAnnotationColor from 'Features/annotations/utils/getAnnotationColor';
import orthogonalizePolyline from 'Features/geometry/utils/orthogonalizePolyline';
import alignPolygonsToGrid from 'Features/geometry/utils/alignPolygonsToGrid';
import filterSurfaceDropCuts from 'Features/smartDetect/utils/filterSurfaceDropCuts';
import convexHull from 'Features/geometry/utils/convexHull';

import { useSmartZoom } from "App/contexts/SmartZoomContext";
import { useDrawingMetrics } from "App/contexts/DrawingMetricsContext";
import applyFixedLengthConstraint from "Features/mapEditorGeneric/utils/applyFixedLengthConstraint";
import { isBaseMapLinkLocateDraft } from "Features/baseMapLinks/utils/startBaseMapLinkTools";
import { computeKeepScaleClonePoints } from "Features/baseMaps/js/computeBaseMapLinkCloneGeometry";
import parseConstraintLengths, { CONSTRAINT_BUFFER_CHAR_RE } from "Features/mapEditor/utils/parseConstraintLengths";
import { getPatternSegmentCount, parsePatternRepeatCount, repeatDrawingPattern } from "Features/mapEditor/utils/patternRepeat";
import PATTERN_REPEAT_DRAWING_MODES from "Features/mapEditor/constants/patternRepeatDrawingModes";
import { getStepPoints2d, parseStepsCount } from "Features/mapEditor/utils/drawingSteps";
import { BOUNDARY_DETECT_MODE } from "Features/mapEditor/constants/boundaryDetectMode";
import { COLOR_DETECT_MODE } from "Features/mapEditor/constants/colorDetectMode";
import detectColorZones, { pickColorHex } from "Features/smartDetect/utils/detectColorZones";
import { readLoupePixels, setColorDetectLoupe } from "Features/smartDetect/utils/colorDetectLoupeStore";
import { setColorDetectColor, setColorDetectRunning, setColorDetectCandidateCount } from "Features/smartDetect/smartDetectSlice";
import { HIGHLIGHT_VECTORIZE_MODE, isHighlightStrokeMode } from "Features/mapEditor/constants/highlightVectorizeMode";
import { isTouchFreehandMode } from "Features/mapEditor/constants/touchFreehandModes";
import detectRegionBoundary from "Features/smartDetect/utils/detectRegionBoundary";
import vectorizeHighlightStroke from "Features/smartDetect/utils/vectorizeHighlightStroke";
import {
  POLYGON_FREEHAND_MODE,
  POLYLINE_FREEHAND_MODE,
  isFreehandDrawingMode,
} from "Features/mapEditor/constants/freehandDrawingMode";
import fitFreehandShape from "Features/mapEditor/utils/fitFreehandShape";
import boundaryChainToPolylinePoints from "Features/smartDetect/utils/boundaryChainToPolylinePoints";
import expandConstraintLengths from "Features/mapEditor/utils/expandConstraintLengths";
import useUndo, { registerUndoBlocker } from "App/db/useUndo";
import useDeleteSelectedAnnotations from "Features/annotations/hooks/useDeleteSelectedAnnotations";
import TransformToolPreviewLayer from "Features/annotationTransform/components/TransformToolPreviewLayer";
import TransformToolBadge from "Features/annotationTransform/components/TransformToolBadge";
import { TRANSFORM_TOOL_MODES, ROTATE_ANNOTATION_MODE, isTransformToolMode } from "Features/annotationTransform/utils/transformToolModes";
import { getTransformSession, useTransformPhase } from "Features/annotationTransform/services/transformSessionStore";
import { getTextPageScale } from "Features/annotations/constants/freeTextConstants";
import { usePxSizingMode } from "Features/mapEditorGeneric/hooks/usePxSizing";
import {
  REFERENCE_POINT_DRAWING_MODE,
  REFERENCE_POINTS_SNAP_ID,
} from "Features/referencePoints/constants/referencePoints";
import { BASE_MAP_POINT_HEIGHT_DRAWING_MODE } from "Features/baseMapPointHeight/constants/baseMapPointHeight";

// constants

const SNAP_THRESHOLD_ABSOLUTE = 12;

// Whole-annotation drags that behave like a marker drop: single reference point,
// crosshair cursor, and snapping onto already-drawn points.
const MARKER_LIKE_SNAP_DRAG_TYPES = [
  "REVOLUTION_AXIS",
  "REVOLUTION_AXIS_PLACEMENT",
  "DISC",
];
const isMarkerLikeSnapDragType = (type) =>
  MARKER_LIKE_SNAP_DRAG_TYPES.includes(type);

// Drawing modes of the revolution axis: authoring it on the plan, dropping it
// on an elevation, and moving that drop. All three snap onto existing points.
const REVOLUTION_AXIS_DRAWING_MODES = [
  "REVOLUTION_AXIS_PLAN",
  "REVOLUTION_AXIS_PLACEMENT",
  "REPOSITION_REVOLUTION_PLACEMENT",
  "REVOLUTION_AXIS_SECTION",
];

// Click tools that must snap onto the whole drawing whatever the interaction
// mode and the selection: the revolution axis tools, and the placement of a
// reference point (Features/referencePoints).
const isSnapOnDrawingMode = (mode) =>
  REVOLUTION_AXIS_DRAWING_MODES.includes(mode) ||
  mode === REFERENCE_POINT_DRAWING_MODE ||
  mode === BASE_MAP_POINT_HEIGHT_DRAWING_MODE;

// Multi-point drawing modes (one point per click). With Shift held, their
// angle snap also offers 0° / 90° relative to the last drawn segment.
const MULTI_POINT_DRAWING_MODES = [
  "CLICK",
  "POLYLINE_CLICK",
  "POLYGON_CLICK",
  "CUT_CLICK",
  "SPLIT_CLICK",
  "STRIP",
  "COMPLETE_ANNOTATION",
];

// Drawing modes whose preview is a straight segment from the last placed
// point. With Shift held, the crosshair turns onto that segment and only its
// branch normal to the segment can lock on a distant point.
const SEGMENT_DRAWING_MODES = [
  ...MULTI_POINT_DRAWING_MODES,
  "MEASURE",
  "IMAGE_SCALE",
  "SEGMENT",
  "POLYLINE_SEGMENT",
  "STRIP_SEGMENT",
  "COTE_TWO_CLICK",
];

// OPENING_SEGMENT: max cursor↔wall distance (meters on the plan) below which
// the opening segment glues to the host polyline; beyond it, free placement.
const OPENING_HOVER_THRESHOLD_M = 0.10;

// Distant-point axis snapping (issue #282), in SCREEN pixels (zoom-independent).
const AXIS_SNAP_PX = 3; // active snap threshold (red fill)
const AXIS_SNAP_APPROACH_PX = AXIS_SNAP_PX * 1.5; // approach band (grey ring)
// « Déplacer » / « Tourner »: max screen distance of an honoured PROJECTION
// snap — same value as SnappingLayer's display threshold for its marker.
const TRANSFORM_PROJECTION_SNAP_MAX_PX = 10;
// A grid node counts as lying on a locked crosshair branch within this
// distance (screen px).
const GRID_ON_AXIS_LOCK_TOLERANCE_PX = 1;

// Drawing modes where the cursor PLACES a point (rubber-band preview from the
// last point): the modes of the drawing preview, also the only ones — with
// the move tool destination — where the editor grid snaps the cursor. Pick /
// fill / paste modes are left out: their click targets what is under it.
const POINT_PLACEMENT_DRAWING_MODES = ['CLICK', 'POLYLINE_CLICK', 'POLYGON_CLICK', 'CUT_CLICK', 'SPLIT_CLICK', 'STRIP', 'ONE_CLICK', "MEASURE", "IMAGE_SCALE", "SEGMENT", "POLYLINE_SEGMENT", "STRIP_SEGMENT", "RECTANGLE", "POLYLINE_RECTANGLE", "POLYGON_RECTANGLE", "CUT_RECTANGLE", RECTANGLE_FILL_ZONE_MODE, "LOCALIZED_REPAIR", "JOIN_ANNOTATIONS", "CHAT_REPAIR", "CIRCLE", "POLYLINE_CIRCLE", "POLYGON_CIRCLE", "CUT_CIRCLE", "POLYLINE_CIRCLE_RADIUS", "POLYGON_CIRCLE_RADIUS", "REVOLUTION_AXIS_PLAN", "REVOLUTION_AXIS_PLACEMENT", "REPOSITION_REVOLUTION_PLACEMENT", "REVOLUTION_AXIS_SECTION", REFERENCE_POINT_DRAWING_MODE, BASE_MAP_POINT_HEIGHT_DRAWING_MODE, "PHOTO_POSE", "ARC", "POLYLINE_ARC", "COMPLETE_ANNOTATION", "COTE_TWO_CLICK", "ADD_GUIDE_LINE", "ADD_ISO_HEIGHT_LINE", "ADD_PROFILE_LINE", "ADD_LAYOUT_LINE", "ADD_INNER_LINE", "RAMP"];
const DRAG_THRESHOLD_PX = 3; // Seuil de déplacement pour activer le drag
const SCREEN_BRUSH_RADIUS_PX = 12; // Rayon fixe à l'écran
// « Auto » tool: screen radius searched around the click for a coloured pixel
const COLOR_DETECT_PICK_RADIUS_PX = 8;
// « Auto » tool: side (source-image px, odd) of the square magnified in the
// drawing helper
const COLOR_DETECT_LOUPE_SIZE = 11;

// Bounding box { x, y, width, height } of {x, y} points.
function getPointsBbox(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
const LOUPE_SIZE = 200; // Taille écran de la loupe
const LOUPE_ASPECT_RATIO = 5; // Rapport largeur/hauteur pour LANDSCAPE / PORTRAIT
const LOUPE_ASPECTS = ["SQUARE", "LANDSCAPE", "PORTRAIT"];
const SMART_ZOOM_DEFAULT = 1.0; // Facteur de grossissement par défaut
const SMART_ZOOM_MIN = 1.0;
const SMART_ZOOM_MAX = 20.0;
const MAX_FAILURES = 0; // On autorise 1 frames d'échec avant de stopper le autopan
import mergeDetectedPolyIntoDrawing from 'Features/smartDetect/utils/mergeDetectedPolyIntoDrawing';
import { resolveSystemSelectionIds } from "Features/systems/utils/applySystemDisplay";

const PAN_STEP = 30;

const PASTE_SUPPORTED_TYPES = ["POLYGON", "POLYLINE", "STRIP", "POINT", "MARKER", "RULER", "DETAIL", "RECTANGLE", "FREE_TEXT"];

// Node-merge tolerance for the annotation-geometry polygon detection
// (POLYGON_CLICK hover + SURFACE_DROP "utiliser les contours"). Endpoints of
// independent contour segments closer than this are welded into one planar-graph
// node so near-touching contours still close a loop. Expressed as a PHYSICAL
// distance (meters on the plan) so the weld radius never exceeds real feature
// sizes — a wall thinner than the tolerance would otherwise collapse into a
// spike. Falls back to the legacy zoom-based pixel tolerance when the base map
// has no scale.
const DETECTION_WELD_TOLERANCE_M = 0.01; // 1 cm
// Segments of the imported vectors of the base map fed to the surface
// detection: its own cap (MAX_SEGMENTS of detectPolygonFromAnnotations).
const SURFACE_DETECTION_VECTOR_SEGMENTS = 1500;

function getDetectionTolerancePx(meterByPx, zoomK) {
  if (meterByPx > 0) return DETECTION_WELD_TOLERANCE_M / meterByPx;
  const BASE_TOLERANCE_IMG_PX = 3;
  const MIN_TOLERANCE_IMG_PX = 1;
  const k = zoomK || 1;
  return Math.max(
    MIN_TOLERANCE_IMG_PX,
    Math.min(BASE_TOLERANCE_IMG_PX, BASE_TOLERANCE_IMG_PX / k)
  );
}

// Toggle `incoming` ids against `current`: ids not present are added, ids
// already present are removed. Used by the lasso to refine a selection without
// resetting it. Pure.
function toggleIds(current = [], incoming = []) {
  const incomingSet = new Set(incoming);
  const currentSet = new Set(current);
  const kept = current.filter((id) => !incomingSet.has(id));
  const added = incoming.filter((id) => !currentSet.has(id));
  return [...kept, ...added];
}

// Which axis of the SEGMENT_SNAP candidates to display: a forced direction
// ("V" / "H") wins when its candidate exists (null otherwise — show nothing),
// auto (preferred = null) picks the best dark coverage.
function pickSegmentAdjustAxis(candidates, preferred) {
  if (preferred) return candidates[preferred] ? preferred : null;
  if (candidates.H && candidates.V)
    return candidates.H.dark >= candidates.V.dark ? "H" : "V";
  if (candidates.H) return "H";
  if (candidates.V) return "V";
  return null;
}

const InteractionLayer = forwardRef(({
  children,
  // Photos: display numbers (badge of the drag preview).
  imageDisplayIndexById,
  isActiveViewer = true,
  enabledDrawingMode,
  newAnnotation,
  onCommitDrawing,
  onCommitGuideLine,
  onCommitIsoHeightLine,
  onCommitInnerLine,
  onCommitProfileLine,
  onCommitLayoutLine,
  onCommitRamp,
  onCommitSplitAtVertex,
  onCommitPointsFromSurfaceDrop,
  onCommitColorZones,
  onCommitSimilarStrips,
  onCommitDetectedFeatures,
  onCommitLocalizedRepair,
  onTemplateBrushClick,
  onHostPartBrushClick,
  onBaseMapVectorBrushClick,
  // pointer queries on the imported vectors of the base map
  // (useBaseMapVectorPicker), null without displayed vectors
  baseMapVectorPicker,
  // hover « Ligne auto » (useAutoLineHover): called with the cursor position
  // in local pixels on each move while a tool is armed
  onAutoLineHover,
  onCopyStyleClick,
  onCommitImageDrop,
  onCommitImageFileDrop,
  onImageFileDropError,
  onCommitObject3DFileDrop,
  onMapClickInSelectMode,
  basePose,
  onBaseMapPoseChange,
  onBaseMapPoseCommit,
  baseMapImageSize,
  // Projections of the visible reference points on this base map (px).
  referenceSnapPoints,
  baseMapImageScale,
  baseMapImageOffset,
  baseMapImageUrl,
  hideBaseMapImage, // base map image hidden in this editor (annotations only)
  pagePxPerPt,
  baseMapMainAngleInDeg,
  bgPose = { x: 0, y: 0, k: 1 },
  activeContext = "BASE_MAP",
  annotations, // <= snapping source.
  onPointMoveCommit,
  onPointsMoveCommit, // multi-point commit (angle lock, segment drag)
  onPointSnapReplace,
  onToggleAnnotationPointType,
  onPointDuplicateAndMoveCommit,
  onMultiVertexMoveCommit, // multi-selection shared-vertex commit
  onDeletePoint,
  onDeletePoints,
  onHideSegment,
  onHideSegments,
  onRemoveCut,
  onDeleteGuideLine,
  onDeleteIsoHeightLine,
  onDeleteProfileLine,
  onDeleteLayoutLine,
  onAnnotationMoveCommit,
  onSegmentSplit,
  onCutSegment,
  onIsolateSegment,
  onTechnicalReturn,
  onSplitPolylineClick,
  onSplitPolylineEnter,
  onSplitPolylineReset,
  onSplitPolylineClickPoint,
  onJoinAnnotationsRect,
  // RECTANGLE placement: ref of the rotation typed with the arrow keys
  // (degrees, clockwise) — owned by the host, read again at commit.
  rectanglePlacementRotationRef,
  onTransformToolClick,
  onTransformToolMove,
  // Pseudo annotations offered to « Déplacer » / « Tourner » only (base map
  // traces, Features/baseMapTraces): snap targets and carried preview.
  transformToolExtraAnnotations,
  onChatRepairRect,
  onProjectionSnapInsert,
  snappingEnabled = true,
  // selectedNode, // Removed prop usage, use Redux
  // selectedNodes, // Removed prop usage
  baseMapMeterByPx,
  showBgImage,
  legendFormat,
  onLegendFormatChange,
  onCameraChangeExternal,
}
  , ref) => {
  const dispatch = useDispatch();
  const store = useStore();



  // refs

  const viewportRef = useRef(null); // Ref vers la caméra
  const drawingLayerRef = useRef(null);
  const pastePreviewLayerRef = useRef(null);
  const lastPreviewPosRef = useRef(null);
  // Preview candidate BEFORE the typed length constraint (after axis / ortho /
  // closing snaps): typing a length without moving the mouse re-applies the
  // constraint to it (see the [constraintBuffer] effect).
  const rawPreviewPosRef = useRef(null);
  const brushLayerRef = useRef(null);
  const screenCursorRef = useRef(null);
  const snappingLayerRef = useRef(null);
  // Distant-point axis snapping (issue #282)
  const axisSnapLayerRef = useRef(null);
  const axisSnapRef = useRef(null); // { x: localX|null, y: localY|null, shiftConstrained? } applied at commit
  // Editor grid (« Grille » command): local point of the grid snap of the
  // current mouse move, applied at commit like the axis lock (lowest
  // priority: only when no point snap / axis lock / Shift constraint holds).
  const gridSnapMarkerRef = useRef(null);
  const gridSnapRef = useRef(null); // { x, y } local px
  const editorGrid = useEditorGrid();
  const editorGridRef = useRef(editorGrid);
  editorGridRef.current = editorGrid;
  const closingMarkerRef = useRef(null);
  const helperScaleRef = useRef(null);
  // baseMapRafRef — now managed by useBaseMapDrag
  const smartDetectRef = useRef(null); // <--- REF VERS LA LOUPE
  const transientOrthoPathsRef = useRef(null);
  const detectedOrthoPathsRef = useRef(null); // current ortho detection results (image coords)
  const committedOrthoSegmentsRef = useRef([]); // accumulated committed segments for exclusion
  const transientDetectedPolygonRef = useRef(null);
  const detectedPolygonRef = useRef(null); // current polygon detection result { outerRing, cuts }
  const transientDetectedStripsRef = useRef(null);
  const detectedSimilarStripsRef = useRef(null); // { strips, sourceAnnotation }
  // Global smart-detect (A): result holder for the wall/pillar features
  // produced by runGlobalFloorPlanDetection. Cleared on commit / Escape.
  const detectedGlobalFeaturesRef = useRef(null); // { features, sourceAnnotation }
  const detectedShapeRef = useRef(null); // current rectangle detection { type, points }
  // Copy/paste pattern detection (Ctrl+C → A/S sub-modes).
  const transientDetectedPatternRef = useRef(null);
  const detectedPatternMatchesRef = useRef(null); // { matches, clipboard }
  // Localized repair (LOCALIZED_REPAIR tool): selection + proposal holders.
  const transientRepairProposalRef = useRef(null); // TransientDetectedPatternLayer
  const repairSelectionRef = useRef(null); // { rect, concerned } — kept for recompute
  const repairProposalRef = useRef(null); // { plan } — committed on Space
  const pasteDetectImageDataRef = useRef(null); // full source-image ImageData
  const pasteDetectSourceImageRef = useRef(null);
  const patternPatchRef = useRef(null); // { clipboard, patch } cache
  // Uint8 mask (source-image px) of visible annotations — rebuilt after each
  // commit so committed copies progressively screen further detection.
  const patternExclusionMaskRef = useRef(null);
  // Aggregates the three detection refs into a single boolean used by
  // CardSmartDetect to flash the "Espace — Valider la détection" badge.
  const lastSmartDetectionPresentRef = useRef(false);
  const cachedDetectImageUrlRef = useRef(null);
  // STRIP_DETECTION caches: imageData of the source image + exclusion mask of visible annotations.
  // Built lazily when the tool activates so mouseMove only runs the detection algorithm.
  const stripDetectionImageDataRef = useRef(null);
  const stripDetectionExclusionMaskRef = useRef(null);
  // Last cursor (image-px) we ran detection at — used to skip redundant calls.
  const lastStripDetectCursorRef = useRef(null);
  const lastSmartROI = useRef(null); // pour la reconversion inverse Loupe => World.
  const lastMouseScreenPosRef = useRef({
    screenPos: { x: 0, y: 0 },
    viewportPos: { x: 0, y: 0 }
  });
  const autoPanRef = useRef({
    active: false,
    direction: null,
    consecutiveFailures: 0
  });
  const autoPanCounter = useRef(0);
  const autoPanSessionRef = useRef(0);
  const commitPendingRef = useRef(null); // annotationId en attente de convergence DB


  // context

  const { setHoveredNode,
    setHiddenAnnotationIds,
    // setSelectedPointId, selectedPointId, // REMOVED
    // setSelectedPartId, selectedPartId, // REMOVED
    pendingMovesRef,
    setPendingMovesVersion,
    getPendingMove,
    setBasePose,
    setVisibleViewBox } = useInteraction();

  // Selection from Redux
  const selectedItems = useSelector(selectSelectedItems);

  // NODE ids of the full multi-selection, as a ref for the synchronous drag
  // handlers (usePointDrag reads it at mousedown for the shared-vertex mode).
  const selectedAnnotationIdsRef = useRef([]);
  selectedAnnotationIdsRef.current = (selectedItems ?? [])
    .filter((item) => item.type === "NODE")
    .map((item) => item.nodeId);
  const selectedPointId = useSelector(selectSelectedPointId);
  const selectedPartId = useSelector(selectSelectedPartId);
  const selectedPartIds = useSelector(selectSelectedPartIds);
  const selectedPointIds = useSelector(selectSelectedPointIds);

  // PopperMapListings interaction mode (null | DRAW | EDIT | SELECT — null =
  // "no mode", the default: draw-like, with EDIT-like editing on the selected
  // annotation gated by the on-map overlay toggles). When the "Maillage"
  // toggle is on or the app is opened via a shared ?mode=viewer link,
  // interactions behave exactly like SELECT (no geometry edit, snapping off),
  // so derive the effective mode here once.
  const rawInteractionMode = useSelector(
    (s) => s.popperMapListings.interactionMode
  );
  const showMeshCells = useSelector((s) => s.annotations.showMeshCells);
  const viewerMode = useSelector((s) => s.urlParams.viewerMode);
  const interactionMode =
    showMeshCells || viewerMode ? "SELECT" : rawInteractionMode;
  const isNoMode = interactionMode == null;

  // EDIT / no-mode: preserve joint angles during vertex / segment drags
  // (global padlock shown with the segment-length cotes).
  const anglesLocked = useSelector((s) => s.mapEditor.anglesLocked);
  const touchFreehandEnabled = useSelector((s) => s.mapEditor.touchFreehandEnabled);
  // Phone layout: the drawing bar (ToolbarDrawingTouch) is on screen, a
  // touch only AIMS a pending point, committed with « Placer le point ».
  const isPhoneLayout = useSelector((s) => s.layout.deviceType === "MOBILE");
  const handleTouchPendingPointChange = useCallback(
    (hasPendingPoint) => dispatch(setTouchHasPendingPoint(hasPendingPoint)),
    [dispatch]
  );
  const handleTouchDragLoupeChange = useCallback(
    (active) => dispatch(setTouchPointDragActive(active)),
    [dispatch]
  );
  // No-mode overlay toggle: hovering a segment of the selected annotation
  // drags it (EDIT-like) instead of offering the add-vertex projection.
  const segmentDragEnabled = useSelector((s) => s.mapEditor.segmentDragEnabled);
  // No-mode overlay toggle: cotes shown on the selected annotation ("mesure"
  // mode) — the user edits lengths through the labels, so every cursor snap
  // is off (no accidental vertex insertion on a segment click, no snap
  // marker competing with a cote label).
  const showSegmentCotes = useSelector((s) => s.mapEditor.showSegmentCotes);

  // Computed selectedNode equivalent (first item)
  const { node: selectedNode, nodes: selectedNodes } = useSelectedNodes();

  // Copy/paste clipboard state
  const pasteClipboard = useSelector((s) => s.mapEditor.pasteClipboard);
  const pasteTransform = useSelector((s) => s.mapEditor.pasteTransform);
  const pasteSegmentOptions = useSelector((s) => s.mapEditor.pasteSegmentOptions);
  const pasteDetectionMode = useSelector((s) => s.mapEditor.pasteDetectionMode);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  // paste: templateless annotations land in the selected scope
  const selectedScopeId = useSelector((s) => s.scopes.selectedScopeId);
  const selectedScopeIdRef = useRef(selectedScopeId);
  selectedScopeIdRef.current = selectedScopeId;
  const hiddenLayerIds = useSelector((s) => s.layers?.hiddenLayerIds || []);
  const showAnnotationsWithoutLayer = useSelector(
    (s) => s.layers?.showAnnotationsWithoutLayer ?? true,
  );

  // Anchor snap mode
  const anchorSourceAnnotationId = useSelector((s) => s.mapEditor.anchorSourceAnnotationId);
  // Subtraction pick mode (forward: this annotation is carved by the clicks)
  const subtractSourceAnnotationId = useSelector((s) => s.mapEditor.subtractSourceAnnotationId);
  // Reverse subtraction pick mode (this annotation carves the clicked ones)
  const subtractTargetAnnotationId = useSelector((s) => s.mapEditor.subtractTargetAnnotationId);
  // « Soustraire définitivement »: the picks are baked into the host mesh
  const subtractPermanently = useSelector((s) => s.mapEditor.subtractPermanently);
  // « Extruder le long d'une ligne » pick mode (this polyline is the profile; the clicked annotation is the guide)
  const sweepProfileAnnotationId = useSelector((s) => s.mapEditor.sweepProfileAnnotationId);
  const sweepCreateNewAnnotation = useSelector((s) => s.mapEditor.sweepCreateNewAnnotation);
  // Business-object link mode (clicks toggle links to this "Ouvrages" object)
  const linkingBusinessObjectId = useSelector((s) => s.businessObjects.linkingBusinessObjectId);
  const linkingMode = useSelector((s) => s.businessObjects.linkingMode);
  const linkingByTemplate = useSelector(
    (s) => s.businessObjects.linkingByTemplate
  );
  // Work-package link mode (clicks move annotations into this PLANNING package)
  const linkingWorkPackageId = useSelector((s) => s.businessObjects.linkingWorkPackageId);
  const selectedProjectId = useSelector((s) => s.projects.selectedProjectId);
  const mapEditorMode = useSelector((s) => s.mapEditor.mapEditorMode);
  const orthoSnapAngleOffset = useSelector((s) => s.mapEditor.orthoSnapAngleOffset);
  const rampWidthM = useSelector((s) => s.mapEditor.rampWidthM);
  const stripDetectionMultiple = useSelector((s) => s.mapEditor.stripDetectionMultiple);
  const smartDetectEnabled = useSelector((s) => s.mapEditor.smartDetectEnabled);
  const smartDetectMode = useSelector((s) => s.mapEditor.smartDetectMode);
  const globalDetectionRunning = useSelector((s) => s.mapEditor.globalDetectionRunning);
  const repairMode = useSelector((s) => s.mapEditor.repairMode);
  const autoOffsetsOnCommit = useSelector((s) => s.mapEditor.autoOffsetsOnCommit);
  // « Pinceau » 2D: D toggles « Dupliquer l'annotation cible ».
  const templateBrushDuplicateTarget = useSelector((s) => s.mapEditor.templateBrushDuplicateTarget);
  const loupeAspectRedux = useSelector((s) => s.mapEditor.loupeAspect);
  // Strip detection orientation is now derived from the loupe aspect (set via F):
  // LANDSCAPE → "H", PORTRAIT → "V", SQUARE → "H" (fallback). The standalone
  // orientation control + O shortcut were removed because the underlying algo
  // is sufficiently driven by the loupe format alone.
  const stripDetectionOrientation = loupeAspectRedux === "PORTRAIT" ? "V" : "H";
  const rawDetection = useSelector((s) => s.smartDetect.rawDetection);
  const noCuts = useSelector((s) => s.smartDetect.noCuts);
  const noSmallCuts = useSelector((s) => s.smartDetect.noSmallCuts);
  const convexHullEnabled = useSelector((s) => s.smartDetect.convexHull);
  const ignoreBaseMap = useSelector((s) => s.smartDetect.ignoreBaseMap);
  const colorTolerance = useSelector((s) => s.smartDetect.colorTolerance);
  const useOutlines = useSelector((s) => s.smartDetect.useOutlines);
  const visibleAreaOnly = useSelector((s) => s.smartDetect.visibleAreaOnly);
  const { zoomContainer } = useSmartZoom();
  const {
    segmentLengthPxRef,
    constraintBuffer,
    appendToBuffer,
    deleteFromBuffer,
    clearBuffer,
    rectX,
    rectY,
    rectXBuffer,
    rectYBuffer,
    rectCurrentAxis,
    rectMetricsRef,
    rectCurrentAxisRef,
    setRectHasFirstPoint,
    setRectAxis,
    appendToRectBuffer,
    toggleRectBufferSign,
    deleteFromRectBuffer,
    clearRectBuffers,
    metricInputFieldRef,
    setMetricField,
    appendToMetricBuffer,
    deleteFromMetricBuffer,
    clearMetricInput,
  } = useDrawingMetrics();

  const fixedLength = useSelector((s) => s.mapEditor.fixedLength);
  const fixedLengthRef = useRef(fixedLength);
  useEffect(() => { fixedLengthRef.current = fixedLength; }, [fixedLength]);
  // Full ";"-separated series when the user typed more than one length; null
  // otherwise. Kept as a ref (not redux): only event handlers read it, and the
  // bottom bar re-parses the buffer itself.
  const fixedLengthsRef = useRef(null);
  const constraintBufferRef = useRef(constraintBuffer);
  useEffect(() => { constraintBufferRef.current = constraintBuffer; }, [constraintBuffer]);

  // Releases the typed length once a click consumed it (single value or
  // series alike). Clears the buffer AND nulls the refs synchronously: the
  // [constraintBuffer] effect below only resyncs them one render later, so
  // the next mousemove (or a click landing in the same React batch) would
  // otherwise still constrain.
  const releaseLengthConstraint = useCallback(() => {
    clearBuffer();
    fixedLengthRef.current = null;
    fixedLengthsRef.current = null;
  }, [clearBuffer]);

  const meterByPxRef = useRef(baseMapMeterByPx);
  const dropGhostObject3DRef = useRef(null);
  useEffect(() => { meterByPxRef.current = baseMapMeterByPx; }, [baseMapMeterByPx]);

  // Sync constraint buffer → Redux fixedLength (+ the multi-length list).
  //
  // `fixedLength` keeps its historical meaning — the FIRST value — so every
  // single-length consumer (circle radius, rectangle, 2-click segment,
  // ONE_CLICK…) behaves exactly as before. `fixedLengthsRef` carries the whole
  // series and is read only by the multi-click branch, which places one segment
  // per value.
  //
  // NB: this used to be `parseFloat(constraintBuffer)`, which stops at the first
  // invalid char — it would have read "6;0.2" as a plain 6 with no error.
  useEffect(() => {
    const parsed = parseConstraintLengths(constraintBuffer);
    const first = parsed?.lengths[0] ?? null;
    dispatch(setFixedLength(first));
    fixedLengthRef.current = first;
    fixedLengthsRef.current =
      parsed && parsed.lengths.length > 1 ? parsed.lengths : null;
  }, [constraintBuffer, dispatch]);

  // Clear constraint buffer when drawing mode changes (start/stop drawing)
  useEffect(() => {
    clearBuffer();
    dispatch(setFixedLength(null));
  }, [enabledDrawingMode, clearBuffer, dispatch]);

  // Clear rectangle X/Y typed buffers when drawing mode changes
  useEffect(() => {
    clearRectBuffers();
  }, [enabledDrawingMode, clearRectBuffers]);

  // Clear the E / H typed-metric capture when drawing mode changes
  useEffect(() => {
    clearMetricInput();
  }, [enabledDrawingMode, clearMetricInput]);

  // RECTANGLE placed in one click: anchor held by the cursor (A) and quarter
  // turn (R) — read by the DrawingLayer ghost.
  const rectPlacementAnchor = useSelector((s) => s.mapEditor.rectPlacementAnchor);
  const rectPlacementQuarterTurned = useSelector((s) => s.mapEditor.rectPlacementQuarterTurned);

  // Re-trigger preview when typed X/Y dimensions (or the axis being typed)
  // change so the rectangle and its side badges adopt the typed value
  // without requiring a mouse move. Same for the 1-click anchor / quarter turn.
  useEffect(() => {
    if (lastPreviewPosRef.current && drawingLayerRef.current) {
      drawingLayerRef.current.updatePreview(lastPreviewPosRef.current);
    }
  }, [rectX, rectY, rectXBuffer, rectYBuffer, rectCurrentAxis, rectPlacementAnchor, rectPlacementQuarterTurned]);

  // Re-computes smartDetectionPresent from the three detection refs and
  // dispatches only when the aggregate boolean changes (dedup).
  const syncSmartDetectionPresent = () => {
    const present = !!(
      detectedShapeRef.current ||
      detectedPolygonRef.current ||
      detectedSimilarStripsRef.current ||
      detectedGlobalFeaturesRef.current ||
      detectedPatternMatchesRef.current ||
      repairProposalRef.current
    );
    if (present !== lastSmartDetectionPresentRef.current) {
      lastSmartDetectionPresentRef.current = present;
      dispatch(setSmartDetectionPresent(present));
    }
  };

  // Localized repair — keep the current repairMode readable synchronously from
  // the (later-defined) event handlers.
  const repairModeRef = useRef(repairMode);
  useEffect(() => { repairModeRef.current = repairMode; }, [repairMode]);

  // (Re)compute the repair proposal from the stored concerned set + current
  // repairMode, then refresh the flashing-green preview. Called after the
  // selection rectangle is drawn and after an A/L/T/S override.
  const recomputeRepairProposal = () => {
    const sel = repairSelectionRef.current;
    if (!sel || !sel.concerned?.length) {
      repairProposalRef.current = null;
      transientRepairProposalRef.current?.clear();
      syncSmartDetectionPresent();
      return;
    }
    const { proposalMatches, plan } = buildRepairProposal({
      annotations: sel.concerned,
      repairMode: repairModeRef.current,
      meterByPx: meterByPxRef.current,
      rect: sel.rect,
    });
    repairProposalRef.current = plan ? { plan } : null;
    transientRepairProposalRef.current?.updateMatches(proposalMatches || []);
    syncSmartDetectionPresent();
  };

  const clearRepairProposal = () => {
    repairSelectionRef.current = null;
    repairProposalRef.current = null;
    transientRepairProposalRef.current?.clear();
    syncSmartDetectionPresent();
  };

  // Normalize the 2 clicked corners of a selection rectangle into
  // { x, y, width, height } (local pixel space). Shared by the
  // LOCALIZED_REPAIR and JOIN_ANNOTATIONS tools.
  const twoPointsToRect = (twoPoints) => {
    if (!twoPoints || twoPoints.length < 2) return null;
    const [p0, p1] = twoPoints;
    return {
      x: Math.min(p0.x, p1.x),
      y: Math.min(p0.y, p1.y),
      width: Math.abs(p1.x - p0.x),
      height: Math.abs(p1.y - p0.y),
    };
  };

  // Build the concerned-annotation set from the 2-click selection rectangle and
  // compute the first proposal. Coordinates are local pixel space.
  const handleLocalizedRepairRectangle = (twoPoints) => {
    const rect = twoPointsToRect(twoPoints);
    if (!rect) return;
    const anns = annotationsRef.current || [];
    const ids = new Set(getConcernedAnnotationIds(anns, rect));
    const concerned = anns.filter((a) => ids.has(a.id));
    repairSelectionRef.current = { rect, concerned };
    recomputeRepairProposal();
  };

  // Listen for similar-strip detection results from toolbar button
  useEffect(() => {
    const handler = (e) => {
      const { strips, sourceAnnotation } = e.detail;
      // An empty result (« Ligne auto » run that found nothing) drops the
      // previous candidates.
      detectedSimilarStripsRef.current = strips?.length
        ? { strips, sourceAnnotation }
        : null;
      syncSmartDetectionPresent();
      transientDetectedStripsRef.current?.updateStrips(strips);
    };
    window.addEventListener('detectedSimilarStrips', handler);
    return () => window.removeEventListener('detectedSimilarStrips', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // permissions (ownership-based)
  const permissions = useAnnotationPermissions({ annotations });

  // undo / redo (CTRL-Z / CTRL-SHIFT-Z)
  useUndo();
  // Delete / Backspace on a selection: direct deletion (no confirmation),
  // one undo step. Stable function — safe in the bind-once key handler.
  const deleteSelectedAnnotations = useDeleteSelectedAnnotations();

  // Surface detection also closes zones with the imported vectors of the
  // base map: the segments of its vector pack around the cursor, as thin
  // lines (detectPolygonFromAnnotations keeps the nearest segments anyway).
  const withBaseMapVectorSegments = (list, localPos) => {
    const lines = baseMapVectorPickerRef.current?.getDetectionAnnotations(
      localPos,
      SURFACE_DETECTION_VECTOR_SEGMENTS
    );
    return lines?.length ? [...(list ?? []), ...lines] : list;
  };

  // Snapping also lands on the vertices of the imported vectors of the base
  // map (walls, outlines of a DXF / SVG / PDF). Such a snap is id-less, like
  // the corners of a RECTANGLE: it gives a position, the new point stays
  // independent. A vertex of an annotation keeps the priority (it can be
  // shared); a vector vertex wins over a midpoint / projection snap.
  const withBaseMapVectorVertexSnap = (snapResult, localPos, threshold) => {
    if (snapResult?.type === "VERTEX") return snapResult;
    const vertex = baseMapVectorPickerRef.current?.pickVertex(
      localPos,
      threshold
    );
    return vertex
      ? { x: vertex.x, y: vertex.y, type: "VERTEX", source: "BASE_MAP_VECTOR" }
      : snapResult;
  };

  // throttled polygon detection from annotations
  const runPolygonDetection = useMemo(() => throttle((localMousePos, currentAnnotations, currentDrawingPoints) => {
    const tolerance = getDetectionTolerancePx(
      meterByPxRef.current,
      basePoseRef.current?.k
    );
    const result = detectPolygonFromAnnotations({
      annotations: withBaseMapVectorSegments(currentAnnotations, localMousePos),
      drawingPoints: currentDrawingPoints,
      mousePos: localMousePos,
      tolerance,
      meterByPx: meterByPxRef.current,
    });
    detectedPolygonRef.current = result;
    syncSmartDetectionPresent();
    if (result) {
      transientDetectedPolygonRef.current?.updatePolygon(result);
    } else {
      transientDetectedPolygonRef.current?.clear();
    }
  }, 120), []);

  // Stable refs for image transform values, so the throttled detection function below
  // doesn't get re-created on every parent render (which would reset the throttle timer).
  const baseMapImageScaleRef = useRef(baseMapImageScale);
  useEffect(() => { baseMapImageScaleRef.current = baseMapImageScale; }, [baseMapImageScale]);
  const baseMapImageOffsetRef = useRef(baseMapImageOffset);
  useEffect(() => { baseMapImageOffsetRef.current = baseMapImageOffset; }, [baseMapImageOffset]);

  // throttled strip/segment detection from loupe — created ONCE. Driven by
  // the unified smart-detect switch:
  //   - STRIP          + smart → points on the wall edge, STRIP annotations,
  //                              preview polygon via getStripePolygons.
  //   - POLYLINE_CLICK + smart → points on the wall median axis, POLYLINE
  //                              annotations, preview polygon as a symmetric
  //                              stroke quad around the centerline.
  const runStripDetectionFromLoupe = useMemo(
    () => throttle((cursorImgPx, loupeBBox) => {
      const imageData = stripDetectionImageDataRef.current;
      if (!imageData) return;
      const na = newAnnotationRef.current;
      if (!na) return;

      const mode = enabledDrawingModeRef.current;
      // POLYLINE_CLICK + smart → centerline points (SEGMENT detection target);
      // STRIP + smart → edge points (STRIP detection target).
      const isSegmentMode = mode === "POLYLINE_CLICK";

      // Reference strip width comes from the active annotation template (newAnnotation).
      const templateStrokeWidth = na.strokeWidth ?? 20;
      const templateStrokeWidthUnit = na.strokeWidthUnit ?? "PX";
      const meterByPx = meterByPxRef.current ?? 0;
      const imageScale = baseMapImageScaleRef.current || 1;
      const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
      const templateStripWidthPx =
        templateStrokeWidthUnit === "CM" && meterByPx > 0
          ? Math.abs((templateStrokeWidth * 0.01) / meterByPx / imageScale)
          : Math.abs(templateStrokeWidth / imageScale);

      const stripOrientation = na.stripOrientation ?? 1;
      const orientation = stripDetectionOrientationRef.current || "H";
      // Negate so a positive ortho snap offset rotates the scan frame the
      // same way as snapToAngle (Features/mapEditor/utils/snapToAngle.js) and
      // the rectangle / rotated-rect snap utilities (getPolylinePointsFromRectangle.js,
      // mapEditorGeneric/DrawingLayer.jsx) — screen coords with Y pointing down.
      const orthoAngleRad =
        (-(orthoSnapAngleOffsetRef.current || 0) * Math.PI) / 180;
      const detectMultiple = !!stripDetectionMultipleRef.current;

      // Auto-detect wall width PER SEGMENT when the template does NOT override
      // strokeWidth (unit must be CM and scale must be set). We run
      // detectStripFromLoupe once for each candidate width
      // (DEFAULT_WALL_CANDIDATES_CM = [10, 15, 20, 25, 30]) in median-axis
      // mode, score each returned segment at its candidate width via
      // scoreSegmentAtWidth (dark − light pixels in a band of that width),
      // dedupe spatially, and keep the best-scoring version per wall. Each
      // kept segment carries its own strokeWidth into both the preview
      // polygon and the commit.
      //
      // When the template overrides strokeWidth (or unit is PX / no scale),
      // behaviour is unchanged: one detection run at the template's width.
      //
      // `normalForMeasure` formula MUST match getOrthoVectors in
      // detectStripFromLoupe.js (H: n=(-sin,cos), V: n=(-cos,-sin)).
      const _cosA = Math.cos(orthoAngleRad);
      const _sinA = Math.sin(orthoAngleRad);
      const normalForMeasure =
        orientation === "V"
          ? { dx: -_cosA, dy: -_sinA }
          : { dx: -_sinA, dy: _cosA };

      const overrideFields = Array.isArray(na.overrideFields)
        ? na.overrideFields
        : [];
      const isWidthAuto =
        !overrideFields.includes("strokeWidth") &&
        templateStrokeWidthUnit === "CM" &&
        meterByPx > 0;

      // Build the list of detection runs: one per candidate width in auto
      // mode, a single template-driven run otherwise.
      const runs = [];
      if (isWidthAuto) {
        const cmToPx = (cm) => Math.abs((cm * 0.01) / meterByPx / imageScale);
        for (const cm of DEFAULT_WALL_CANDIDATES_CM) {
          const px = cmToPx(cm);
          if (Number.isFinite(px) && px >= 1) {
            runs.push({ widthCm: cm, widthPx: px, onMedian: true });
          }
        }
      } else if (
        Number.isFinite(templateStripWidthPx) &&
        templateStripWidthPx >= 1
      ) {
        runs.push({
          widthCm: null,
          widthPx: templateStripWidthPx,
          onMedian: isSegmentMode,
        });
      }
      if (runs.length === 0) return;

      // Run detection for each candidate width. Collect segments with their
      // scores (score = 0 when not auto-detecting, since no comparison).
      //
      // In auto mode we pass `detectMultiple: true` to every run so each run
      // emits all parallel lines it sees — otherwise each run independently
      // picks its own "closest axis" and the final merge ends up with one
      // segment per width on DIFFERENT axes. The user-facing "detect
      // multiple" flag is re-applied globally after the dedup below.
      const perRunDetectMultiple = isWidthAuto ? true : detectMultiple;
      const allDetections = [];
      for (const { widthCm, widthPx, onMedian } of runs) {
        let results;
        try {
          results = detectStripFromLoupe({
            imageData,
            cursor: cursorImgPx,
            loupeBBox,
            stripWidthPx: widthPx,
            orientation,
            orthoAngleRad,
            stripOrientation,
            detectMultiple: perRunDetectMultiple,
            exclusionMask: stripDetectionExclusionMaskRef.current,
            pointsOnMedianAxis: onMedian,
          });
        } catch (err) {
          console.error(
            `[${mode}] detection error (width=${widthCm ?? "template"}):`,
            err
          );
          continue;
        }
        if (!results) continue;
        for (const r of results) {
          for (const seg of r.segments) {
            const score = isWidthAuto
              ? scoreSegmentAtWidth({
                segment: seg,
                widthPx,
                imageData,
                normal: normalForMeasure,
                exclusionMask: stripDetectionExclusionMaskRef.current,
              })
              : 0;
            allDetections.push({ seg, widthCm, widthPx, score, onMedian });
          }
        }
      }

      if (allDetections.length === 0) {
        detectedSimilarStripsRef.current = null;
        syncSmartDetectionPresent();
        transientDetectedStripsRef.current?.clear();
        return;
      }

      // Auto mode: dedupe overlapping segments across candidate runs, keep
      // the best-scoring version per spatial group.
      let kept = isWidthAuto
        ? dedupeSegmentsKeepBestScore(allDetections)
        : allDetections;

      // Re-apply the user-facing "detect multiple" flag globally in auto mode.
      // We overrode it to `true` per-run above so each run could emit every
      // parallel axis; now we filter down to the single axis closest to the
      // cursor. Segments on that axis (multiple parts of the same wall
      // separated by openings) are all kept.
      if (isWidthAuto && !detectMultiple && kept.length > 1) {
        const vOf = (det) => {
          const mx = (det.seg.start.x + det.seg.end.x) / 2;
          const my = (det.seg.start.y + det.seg.end.y) / 2;
          return (
            (mx - cursorImgPx.x) * normalForMeasure.dx +
            (my - cursorImgPx.y) * normalForMeasure.dy
          );
        };
        const withV = kept.map((d) => ({ det: d, v: vOf(d) }));
        const minAbsV = withV.reduce(
          (m, x) => Math.min(m, Math.abs(x.v)),
          Infinity
        );
        // Same-axis tolerance: refinement noise + a small margin. 5 px is
        // enough in practice (refinement shifts are ≤ 1-2 px sub-pixel).
        const AXIS_TOL_PX = 5;
        kept = withV
          .filter((x) => Math.abs(Math.abs(x.v) - minAbsV) <= AXIS_TOL_PX)
          .map((x) => x.det);
      }

      // Auto mode produces median-axis segments (onMedian=true). For STRIP
      // mode we re-apply the edge-shift per segment using the selected
      // widthPx, so the committed centerline lands on the wall edge (STRIP
      // convention). detectStripFromLoupe uses stripOrientation=1 in median
      // mode — match that here.
      const finalDetections = kept.map((det) => {
        if (!det.onMedian || isSegmentMode) return det;
        const so = 1;
        const shift = -so * (det.widthPx / 2);
        return {
          ...det,
          seg: {
            start: {
              x: det.seg.start.x + shift * normalForMeasure.dx,
              y: det.seg.start.y + shift * normalForMeasure.dy,
            },
            end: {
              x: det.seg.end.x + shift * normalForMeasure.dx,
              y: det.seg.end.y + shift * normalForMeasure.dy,
            },
          },
          stripOrientation: so,
        };
      });

      const toLocal = (p) => ({
        x: p.x * imageScale + imageOffset.x,
        y: p.y * imageScale + imageOffset.y,
      });

      const strips = [];
      for (const det of finalDetections) {
        const localCenterline = [toLocal(det.seg.start), toLocal(det.seg.end)];

        // Per-strip stroke width — used for the preview polygon AND stored
        // on the strip so useCreateAnnotationsFromDetectedStrips picks it up
        // at commit. In non-auto mode, widthCm is null → strip inherits
        // template strokeWidth unchanged.
        const detStrokeWidth =
          det.widthCm != null ? det.widthCm : templateStrokeWidth;
        const detStrokeWidthUnit =
          det.widthCm != null ? "CM" : templateStrokeWidthUnit;
        const strokeWidthLocal =
          detStrokeWidthUnit === "CM" && meterByPx > 0
            ? (detStrokeWidth * 0.01) / meterByPx
            : detStrokeWidth;

        let polygon;
        let segStripOrientation;

        if (isSegmentMode) {
          // Symmetric quad around the 2-point centerline.
          const [a, b] = localCenterline;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          if (len === 0) continue;
          const nx = -dy / len;
          const ny = dx / len;
          const halfW = Math.abs(strokeWidthLocal) / 2;
          polygon = [
            { x: a.x + nx * halfW, y: a.y + ny * halfW },
            { x: b.x + nx * halfW, y: b.y + ny * halfW },
            { x: b.x - nx * halfW, y: b.y - ny * halfW },
            { x: a.x - nx * halfW, y: a.y - ny * halfW },
          ];
        } else {
          // STRIP: fakeAnnotation carries this strip's own stroke width so
          // getStripePolygons renders the preview at the detected thickness.
          segStripOrientation =
            det.stripOrientation ??
            det.seg.stripOrientation ??
            na.stripOrientation;
          const fakeAnnotation = {
            ...na,
            strokeWidth: detStrokeWidth,
            strokeWidthUnit: detStrokeWidthUnit,
            stripOrientation: segStripOrientation,
            points: localCenterline,
          };
          const polys = getStripePolygons(fakeAnnotation, meterByPx);
          polygon = polys?.[0]?.points || [];
        }

        const strip = { centerline: localCenterline, polygon };
        if (!isSegmentMode) strip.stripOrientation = segStripOrientation;
        // Per-strip strokeWidth override — consumed by
        // useCreateAnnotationsFromDetectedStrips.
        if (det.widthCm != null) {
          strip.strokeWidth = det.widthCm;
          strip.strokeWidthUnit = "CM";
        }
        strips.push(strip);
      }

      if (strips.length === 0) {
        detectedSimilarStripsRef.current = null;
        syncSmartDetectionPresent();
        transientDetectedStripsRef.current?.clear();
        return;
      }
      detectedSimilarStripsRef.current = { strips, sourceAnnotation: na };
      syncSmartDetectionPresent();
      transientDetectedStripsRef.current?.updateStrips(strips);
    }, 80),
    []
  );

  // --- SEGMENT tool (SEGMENT / POLYLINE_SEGMENT + S) hover detection --------
  // Dark-band snapping around the cursor (same core as the paste "Ajuster"
  // mode, snapSegmentToDarkBand): one pass per axis (H + V, ortho-snap
  // aware). The direction mode (Redux segmentSnapDirection, cycled with D:
  // auto → V → H → auto) picks which candidate is shown — auto = best dark
  // coverage, V/H = forced axis (nothing shown when that axis has no
  // candidate). Unlike the loupe detections (STRIP / POLYLINE_CLICK), no ROI
  // mask is shown on screen.
  const segmentSnapDirection = useSelector(
    (s) => s.mapEditor.segmentSnapDirection
  );
  const segmentAdjustRef = useRef(null); // { candidates: {H,V}, shownAxis, widthImgPx }
  // Mirror of segmentSnapDirection for the throttled detection closure.
  const segmentAdjustPreferredAxisRef = useRef(segmentSnapDirection);

  const clearSegmentAdjustDetection = useCallback(() => {
    segmentAdjustRef.current = null;
    detectedSimilarStripsRef.current = null;
    transientDetectedStripsRef.current?.clear();
    syncSmartDetectionPresent();
  }, []);

  // Publish one axis' candidate through the shared strips pipeline
  // (detectedSimilarStripsRef + TransientDetectedStripsLayer), so the
  // Space commit path (onCommitSimilarStrips) works unchanged.
  const showSegmentAdjustCandidate = useCallback((axis) => {
    const state = segmentAdjustRef.current;
    const na = newAnnotationRef.current;
    const cand = state?.candidates?.[axis];
    if (!state || !na || !cand) return;
    state.shownAxis = axis;

    const imageScale = baseMapImageScaleRef.current || 1;
    const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const toLocal = (p) => ({
      x: p.x * imageScale + imageOffset.x,
      y: p.y * imageScale + imageOffset.y,
    });
    const a = toLocal(cand.q1);
    const b = toLocal(cand.q2);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return;
    const nx = -dy / len;
    const ny = dx / len;
    const halfW = (state.widthImgPx * imageScale) / 2;
    const polygon = [
      { x: a.x + nx * halfW, y: a.y + ny * halfW },
      { x: b.x + nx * halfW, y: b.y + ny * halfW },
      { x: b.x - nx * halfW, y: b.y - ny * halfW },
      { x: a.x - nx * halfW, y: a.y - ny * halfW },
    ];
    // STRIP: the annotation stores control points on ONE edge of the band
    // (offset by stripOrientation·width along the left normal recovers the
    // footprint). Shift the detected centerline to that edge so the commit
    // recreates the exact same quad.
    const isStrip = na.type === "STRIP";
    const so = na.stripOrientation ?? 1;
    const pts = isStrip
      ? [
        { x: a.x - so * halfW * nx, y: a.y - so * halfW * ny },
        { x: b.x - so * halfW * nx, y: b.y - so * halfW * ny },
      ]
      : [a, b];
    detectedSimilarStripsRef.current = {
      strips: [
        {
          centerline: pts,
          polygon,
          // mainLine → strip preview variant (fill + single control edge).
          ...(isStrip && { stripOrientation: so, mainLine: pts }),
        },
      ],
      sourceAnnotation: na,
      // L-junction repair: neighbor endpoint slides to persist on commit.
      pointEdits: cand.pointEdits?.length ? cand.pointEdits : undefined,
    };
    transientDetectedStripsRef.current?.updateStrips(
      detectedSimilarStripsRef.current.strips
    );
    syncSmartDetectionPresent();
  }, []);

  const runSegmentAdjustDetection = useMemo(
    () =>
      throttle((cursorImgPx) => {
        const imageData = stripDetectionImageDataRef.current;
        const na = newAnnotationRef.current;
        if (!imageData || !na) return;
        if (!SEGMENT_SNAP_MODES.includes(enabledDrawingModeRef.current)) return;

        const meterByPx = meterByPxRef.current ?? 0;
        const imageScale = baseMapImageScaleRef.current || 1;
        const templateStrokeWidth = na.strokeWidth ?? 20;
        const templateStrokeWidthUnit = na.strokeWidthUnit ?? "PX";
        const widthImgPx = Math.max(
          3,
          templateStrokeWidthUnit === "CM" && meterByPx > 0
            ? Math.abs((templateStrokeWidth * 0.01) / meterByPx / imageScale)
            : Math.abs(templateStrokeWidth / imageScale)
        );

        // Same ortho-snap frame convention as runStripDetectionFromLoupe.
        const orthoAngleRad =
          (-(orthoSnapAngleOffsetRef.current || 0) * Math.PI) / 180;
        const cosA = Math.cos(orthoAngleRad);
        const sinA = Math.sin(orthoAngleRad);
        const AXES = {
          H: { x: cosA, y: sinA },
          V: { x: -sinA, y: cosA },
        };

        // The nominal length only sets the seed-search window around the
        // cursor — the core re-derives the real length by walking until the
        // darkness drops.
        const NOMINAL = 120;
        const overlapPx =
          meterByPx > 0 ? 0.02 / meterByPx / imageScale : widthImgPx / 2;
        const band = {
          w: widthImgPx,
          crossStart: -widthImgPx / 2,
          crossEnd: widthImgPx / 2,
          bandCenterOffset: 0,
        };

        // First point already placed → anchored mode: the candidate is
        // pinned at that point and grows toward the cursor side.
        const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
        const firstPt =
          drawingPointsRef.current?.length === 1
            ? drawingPointsRef.current[0]
            : null;
        const anchorImgPx = firstPt
          ? {
            x: (firstPt.x - imageOffset.x) / imageScale,
            y: (firstPt.y - imageOffset.y) / imageScale,
          }
          : null;

        // STRIP: the anchored first point is a control-edge point — offset
        // it to the band centerline before probing so the conversion in
        // showSegmentAdjustCandidate round-trips back to the exact click.
        const anchorIsStrip = na.type === "STRIP";
        const anchorSo = na.stripOrientation ?? 1;

        const candidates = {};
        for (const axisKey of ["H", "V"]) {
          const d = AXES[axisKey];
          let p1;
          let p2;
          if (anchorImgPx) {
            const sign =
              (cursorImgPx.x - anchorImgPx.x) * d.x +
                (cursorImgPx.y - anchorImgPx.y) * d.y >=
                0
                ? 1
                : -1;
            const nAx = { x: -d.y * sign, y: d.x * sign };
            const base = anchorIsStrip
              ? {
                x: anchorImgPx.x + anchorSo * (widthImgPx / 2) * nAx.x,
                y: anchorImgPx.y + anchorSo * (widthImgPx / 2) * nAx.y,
              }
              : anchorImgPx;
            p1 = base;
            p2 = {
              x: base.x + NOMINAL * sign * d.x,
              y: base.y + NOMINAL * sign * d.y,
            };
          } else {
            p1 = {
              x: cursorImgPx.x - (NOMINAL / 2) * d.x,
              y: cursorImgPx.y - (NOMINAL / 2) * d.y,
            };
            p2 = {
              x: cursorImgPx.x + (NOMINAL / 2) * d.x,
              y: cursorImgPx.y + (NOMINAL / 2) * d.y,
            };
          }
          let res = null;
          try {
            res = snapSegmentToDarkBand({
              p1,
              p2,
              imageData,
              exclusionMask: stripDetectionExclusionMaskRef.current,
              band,
              zoom: smartZoomRef.current || 1,
              overlapPx,
              anchored: Boolean(anchorImgPx),
            });
          } catch (err) {
            console.warn("[segmentAdjust] failed", err);
          }
          if (res) candidates[axisKey] = res;
        }

        if (!candidates.H && !candidates.V) {
          clearSegmentAdjustDetection();
          return;
        }

        // Final pass: L / T junction repair vs the orthogonal segments of
        // existing POLYLINE / STRIP annotations (any point count, open or
        // closed). Axes are never moved — endpoints slide along their own
        // axis (candidate ends snap 1 cm inside the neighbor band; the L case
        // also slides a true end vertex of an open neighbor, persisted on
        // Space commit via pointEdits). Thresholds are
        // physical (14 cm max initial gap to the nearest band edge, 1 cm
        // overlap) → skipped when uncalibrated.
        if (meterByPx > 0) {
          const junctionNeighbors = buildJunctionNeighbors(
            annotationsRef.current,
            meterByPx,
          );
          if (junctionNeighbors.length) {
            const imageOffsetRepair =
              baseMapImageOffsetRef.current || { x: 0, y: 0 };
            const toRefPx = (p) => ({
              x: p.x * imageScale + imageOffsetRepair.x,
              y: p.y * imageScale + imageOffsetRepair.y,
            });
            const toImgPx = (p) => ({
              x: (p.x - imageOffsetRepair.x) / imageScale,
              y: (p.y - imageOffsetRepair.y) / imageScale,
            });
            const wRefPx = widthImgPx * imageScale;
            // q1/q2 are still the detected CENTERLINE here (the STRIP
            // centerline → control-edge conversion happens downstream in
            // showSegmentAdjustCandidate), so the physical band is always
            // symmetric around them.
            const candBand = { lo: -wRefPx / 2, hi: wRefPx / 2 };
            for (const axisKey of ["H", "V"]) {
              const cand = candidates[axisKey];
              if (!cand) continue;
              try {
                const rep = repairOrthoJunctions({
                  q1: toRefPx(cand.q1),
                  q2: toRefPx(cand.q2),
                  band: candBand,
                  anchoredStart: Boolean(anchorImgPx),
                  neighbors: junctionNeighbors,
                  maxGapPx: 0.14 / meterByPx,
                  overlapPx: 0.01 / meterByPx,
                });
                cand.q1 = toImgPx(rep.q1);
                cand.q2 = toImgPx(rep.q2);
                cand.pointEdits = rep.neighborEdits;
              } catch (err) {
                console.warn("[segmentAdjust] junction repair failed", err);
              }
            }
          }
        }

        // Direction mode: forced axis (V/H) or best dark coverage (auto).
        const axis = pickSegmentAdjustAxis(
          candidates,
          segmentAdjustPreferredAxisRef.current
        );
        segmentAdjustRef.current = { candidates, shownAxis: axis, widthImgPx };
        if (axis) {
          showSegmentAdjustCandidate(axis);
        } else {
          // Forced direction with no candidate on that axis → show nothing.
          detectedSimilarStripsRef.current = null;
          transientDetectedStripsRef.current?.clear();
          syncSmartDetectionPresent();
        }
      }, 120),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showSegmentAdjustCandidate, clearSegmentAdjustDetection]
  );

  // Direction mode changes (D key or panel click) re-pick the displayed
  // candidate at the current position without waiting for a mousemove.
  useEffect(() => {
    segmentAdjustPreferredAxisRef.current = segmentSnapDirection;
    const state = segmentAdjustRef.current;
    if (!state) return;
    const axis = pickSegmentAdjustAxis(state.candidates, segmentSnapDirection);
    state.shownAxis = axis;
    if (axis) {
      showSegmentAdjustCandidate(axis);
    } else {
      detectedSimilarStripsRef.current = null;
      transientDetectedStripsRef.current?.clear();
      syncSmartDetectionPresent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentSnapDirection, showSegmentAdjustCandidate]);

  // sourceImage for smart detect

  const [sourceImageEl, setSourceImageEl] = useState(null);


  // Latest annotations snapshot for STRIP_DETECTION (read at build time only).
  // Assigned in the render body (not via useEffect) so it's updated
  // synchronously as soon as the parent re-renders with the post-commit
  // annotations from useAnnotationsV2 — the previous useEffect-based sync
  // could lag one render behind when annotationsUpdatedAt fired before
  // useLiveQuery had re-emitted, causing buildExclusionMask to miss freshly
  // committed annotations.
  const annotationsRef = useRef(annotations);
  annotationsRef.current = annotations;
  // Bridge the Dexie live-query refresh after Space so a second press cannot
  // create the same wall again before the new annotation becomes visible.
  const recentPasteAnnotationsRef = useRef(new Map());
  for (const annotation of annotations || []) recentPasteAnnotationsRef.current.delete(annotation.id);

  // Use annotationsUpdatedAt (Redux) as the rebuild trigger. The effect
  // schedules buildCaches via setTimeout(0), which runs AFTER the current
  // tick's microtasks — by then useAnnotationsV2's useLiveQuery has
  // re-emitted and `annotationsRef.current` (updated synchronously in the
  // render body below) carries the fresh post-commit list.
  const annotationsUpdatedAt = useSelector((s) => s.annotations.annotationsUpdatedAt);

  // Build / clear STRIP_DETECTION / SEGMENT_DETECTION caches when the tool
  // activates / deactivates, or when the annotations list changes. Heavy
  // work (full-image getImageData + exclusion mask rasterize) is deferred
  // via setTimeout so the click activating the tool isn't blocked.
  useEffect(() => {
    const detectionTarget = getEffectiveDetectionMode({
      enabledDrawingMode,
      smartDetectEnabled,
    });
    const needsLoupeStripCaches =
      detectionTarget === "STRIP" ||
      detectionTarget === "SEGMENT" ||
      detectionTarget === "SEGMENT_SNAP";
    if (!needsLoupeStripCaches) {
      stripDetectionImageDataRef.current = null;
      stripDetectionExclusionMaskRef.current = null;
      lastStripDetectCursorRef.current = null;
      segmentAdjustRef.current = null;
      if (segmentAdjustPreferredAxisRef.current !== null) {
        segmentAdjustPreferredAxisRef.current = null;
        dispatch(setSegmentSnapDirection(null));
      }
      return;
    }
    if (!sourceImageEl) return;

    let cancelled = false;
    const buildCaches = () => {
      if (cancelled) return;
      try {
        const w = sourceImageEl.naturalWidth || sourceImageEl.width;
        const h = sourceImageEl.naturalHeight || sourceImageEl.height;
        if (!w || !h) return;
        // Build ImageData only if missing (it doesn't change unless source image changes).
        if (!stripDetectionImageDataRef.current) {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(sourceImageEl, 0, 0);
          if (cancelled) return;
          stripDetectionImageDataRef.current = ctx.getImageData(0, 0, w, h);
        }

        if (cancelled) return;
        const meterByPx = meterByPxRef.current ?? 0;
        stripDetectionExclusionMaskRef.current = buildExclusionMask(
          annotationsRef.current || [],
          { width: w, height: h },
          baseMapImageScaleRef.current,
          baseMapImageOffsetRef.current,
          meterByPx,
          null,
        );
      } catch (err) {
        console.error("[STRIP_DETECTION] failed to build caches:", err);
      }
    };
    const id = setTimeout(buildCaches, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [enabledDrawingMode, smartDetectEnabled, sourceImageEl, annotationsUpdatedAt]);

  // ROOM_CLICK (« Pièce » tool) — see buildWallLineMasks / detectRoomAtPoint.
  // The wall masks are NOT built for the whole image: each detection builds
  // them for the computation window around the cursor (a square of
  // `roomWindowSizeM` metres in the ortho frame), which is fast enough to
  // follow the mouse and needs no rebuild after a commit — the annotations
  // footprint (mask) is rasterized for the window at each detection too.
  const roomShape = useSelector((s) => s.smartDetect.roomShape);
  const roomIgnoreColoredLines = useSelector(
    (s) => s.smartDetect.roomIgnoreColoredLines
  );
  const roomWindowSizeM = useSelector((s) => s.smartDetect.roomWindowSizeM);
  // Latest masks ({ masks }), kept for the frame conversions of the manual
  // rectangle.
  const roomDetectionRef = useRef(null);
  // Source-image ImageData, read once per image: { sourceImageEl, imageData }.
  const roomImageDataRef = useRef(null);
  // Draft: first corner of the rectangle being drawn (local coords, null
  // before the first click), current candidate — { points } in local coords
  // or { points: null, reason } — committed with Space, last cursor position.
  const roomFirstPointRef = useRef(null);
  const roomCandidateRef = useRef(null);
  const roomLastLocalPosRef = useRef(null);
  const transientRoomWindowRef = useRef(null);

  useEffect(() => {
    // (the « Auto » tool — COLOR_DETECT_MODE — reads the same image data)
    if (
      enabledDrawingMode !== "ROOM_CLICK" &&
      enabledDrawingMode !== COLOR_DETECT_MODE
    ) {
      roomDetectionRef.current = null;
      roomImageDataRef.current = null;
      roomLastLocalPosRef.current = null;
      return;
    }
    if (!sourceImageEl || testIsWhitePageUrl(baseMapImageUrl)) return;
    if (roomImageDataRef.current?.sourceImageEl === sourceImageEl) return;

    let cancelled = false;
    const readImage = () => {
      if (cancelled) return;
      try {
        const w = sourceImageEl.naturalWidth || sourceImageEl.width;
        const h = sourceImageEl.naturalHeight || sourceImageEl.height;
        if (!w || !h) return;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(sourceImageEl, 0, 0);
        roomImageDataRef.current = {
          sourceImageEl,
          imageData: ctx.getImageData(0, 0, w, h),
        };
      } catch (err) {
        console.error("[ROOM_CLICK] failed to read the base map image:", err);
      }
    };
    const id = setTimeout(readImage, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [enabledDrawingMode, sourceImageEl, baseMapImageUrl]);

  // « Auto » tool (COLOR_DETECT_MODE): a click picks the colour under (or
  // right around) the cursor and detects every zone of that colour in the
  // WHOLE base map image — plain fills or hatched zones
  // (smartDetect.colorDetectHatched), see detectColorZones. The candidates
  // flash in green on the plan; Space creates one polygon per zone, Escape
  // (or another click) drops them. Zones matching an existing polygon (same
  // bounding box) are skipped, so the same colour never duplicates them.
  // The pixels under the cursor are pushed to the drawing helper
  // (colorDetectLoupeStore) at every mouse move.
  const colorDetectHatched = useSelector(
    (s) => s.smartDetect.colorDetectHatched
  );
  const colorDetectRooms = useSelector((s) => s.smartDetect.colorDetectRooms);
  const colorDetectBusyRef = useRef(false);
  const onCommitColorZonesRef = useRef(onCommitColorZones);
  onCommitColorZonesRef.current = onCommitColorZones;
  // { zones (local coords), skipped } waiting for Space, or null
  const colorDetectCandidatesRef = useRef(null);
  const notifyColorDetect = (message, severity = "info") =>
    dispatch(setToaster({ message, severity }));

  const clearColorDetectCandidates = () => {
    if (!colorDetectCandidatesRef.current) return;
    colorDetectCandidatesRef.current = null;
    transientDetectedPolygonRef.current?.clear();
    dispatch(setColorDetectCandidateCount(0));
  };
  const clearColorDetectCandidatesRef = useRef(clearColorDetectCandidates);
  clearColorDetectCandidatesRef.current = clearColorDetectCandidates;

  // Space: create the flashing candidates.
  const commitColorDetectCandidates = async () => {
    const candidates = colorDetectCandidatesRef.current;
    if (!candidates?.zones?.length) {
      notifyColorDetect(
        "Cliquez d'abord sur une couleur du fond de plan pour détecter des zones."
      );
      return;
    }
    if (colorDetectBusyRef.current) return;
    colorDetectBusyRef.current = true;
    const { zones, skipped } = candidates;
    clearColorDetectCandidates();
    try {
      await onCommitColorZonesRef.current?.({ zones });
      const skippedS =
        skipped > 0
          ? ` (${skipped} déjà dessinée${skipped > 1 ? "s" : ""}, ignorée${skipped > 1 ? "s" : ""})`
          : "";
      notifyColorDetect(
        `${zones.length} zone${zones.length > 1 ? "s" : ""} créée${zones.length > 1 ? "s" : ""}${skippedS}.`,
        "success"
      );
    } catch (err) {
      console.error("[COLOR_DETECT] commit failed:", err);
      notifyColorDetect("La création des zones a échoué.", "error");
    } finally {
      colorDetectBusyRef.current = false;
    }
  };

  // Leaving the tool: drop the candidates and the loupe.
  useEffect(() => {
    if (enabledDrawingMode !== COLOR_DETECT_MODE) return;
    return () => {
      clearColorDetectCandidatesRef.current();
      setColorDetectLoupe(null);
    };
  }, [enabledDrawingMode]);

  // An option changed: the candidates no longer match it.
  useEffect(() => {
    clearColorDetectCandidatesRef.current();
  }, [colorDetectHatched, colorDetectRooms]);

  // Image px under `localPos` and radius (image px) searched for a colour:
  // hatch strokes are thin, the colour is looked for within a few screen px.
  const getColorDetectSeed = (localPos) => {
    const scale = baseMapImageScaleRef.current || 1;
    const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const totalScale =
      (getTargetPose().k || 1) * (viewportRef.current?.getZoom() || 1);
    return {
      seed: {
        x: (localPos.x - offset.x) / scale,
        y: (localPos.y - offset.y) / scale,
      },
      pickRadius: Math.max(
        2,
        COLOR_DETECT_PICK_RADIUS_PX / totalScale / Math.abs(scale)
      ),
    };
  };

  // Mouse move: pixels around the cursor + colour a click would pick.
  const updateColorDetectLoupe = (localPos) => {
    const imageData = roomImageDataRef.current?.imageData;
    if (!imageData) {
      setColorDetectLoupe(null);
      return;
    }
    const { seed, pickRadius } = getColorDetectSeed(localPos);
    const cx = Math.floor(seed.x);
    const cy = Math.floor(seed.y);
    if (cx < 0 || cy < 0 || cx >= imageData.width || cy >= imageData.height) {
      setColorDetectLoupe(null);
      return;
    }
    setColorDetectLoupe({
      size: COLOR_DETECT_LOUPE_SIZE,
      pixels: readLoupePixels(imageData, cx, cy, COLOR_DETECT_LOUPE_SIZE),
      color: pickColorHex(imageData, seed, pickRadius),
    });
  };

  const runColorDetect = (localPos) => {
    if (colorDetectBusyRef.current) return;
    const notify = notifyColorDetect;
    // a new click replaces the candidates of the previous one
    clearColorDetectCandidates();
    if (testIsWhitePageUrl(baseMapImageUrl)) {
      notify("L'outil Auto a besoin d'un fond de plan avec une image.");
      return;
    }
    const imageData = roomImageDataRef.current?.imageData;
    if (!imageData) {
      notify("Analyse du fond de plan en cours : réessayez dans un instant.");
      return;
    }
    const scale = baseMapImageScaleRef.current || 1;
    const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const { seed, pickRadius } = getColorDetectSeed(localPos);
    const hatched = colorDetectHatched;
    const rooms = colorDetectRooms;
    // metres per source-image px (rooms: door width, smallest room)
    const meterByPx = (meterByPxRef.current ?? 0) * Math.abs(scale) || null;
    const existingBboxes = (annotationsRef.current || [])
      .filter((a) => a?.type === "POLYGON" && a.points?.length >= 3)
      .map((a) => getPointsBbox(a.points));

    colorDetectBusyRef.current = true;
    dispatch(setColorDetectRunning(true));
    // let the helper show « Détection en cours… » before the computation
    setTimeout(() => {
      try {
        const result = detectColorZones({
          imageData,
          seed,
          hatched,
          pickRadius,
          rooms,
          meterByPx,
        });
        if (result.color) dispatch(setColorDetectColor(result.color));
        if (result.zones.length === 0) {
          const messages = {
            NO_COLOR:
              "Aucune couleur sous le curseur : cliquez sur un trait ou un aplat de couleur.",
            NO_HATCH:
              "Aucune hachure de cette couleur : désactivez « Zones hachurées » pour détecter des aplats.",
            NO_ZONE: hatched
              ? "Aucune zone hachurée de cette couleur n'a été détectée."
              : "Aucun aplat de cette couleur : activez « Zones hachurées » si les zones sont hachurées.",
          };
          notify(messages[result.reason] ?? messages.NO_ZONE);
          return;
        }
        const toLocal = (p) => ({
          x: p.x * scale + offset.x,
          y: p.y * scale + offset.y,
        });
        const zones = result.zones.map((zone) => ({
          points: zone.points.map(toLocal),
          cuts: zone.cuts.map((cut) => ({ points: cut.points.map(toLocal) })),
        }));
        const newZones = zones.filter((zone) => {
          const bbox = getPointsBbox(zone.points);
          const tolerance =
            2 * Math.abs(scale) + 0.02 * Math.min(bbox.width, bbox.height);
          return !existingBboxes.some(
            (b) =>
              Math.abs(b.x - bbox.x) <= tolerance &&
              Math.abs(b.y - bbox.y) <= tolerance &&
              Math.abs(b.x + b.width - bbox.x - bbox.width) <= tolerance &&
              Math.abs(b.y + b.height - bbox.y - bbox.height) <= tolerance
          );
        });
        const skipped = zones.length - newZones.length;
        const skippedS =
          skipped > 0
            ? ` (${skipped} déjà dessinée${skipped > 1 ? "s" : ""}, ignorée${skipped > 1 ? "s" : ""})`
            : "";
        if (newZones.length === 0) {
          notify(`Aucune nouvelle zone${skippedS}.`);
          return;
        }
        // the tool was left during the computation
        if (enabledDrawingModeRef.current !== COLOR_DETECT_MODE) return;
        colorDetectCandidatesRef.current = { zones: newZones, skipped };
        transientDetectedPolygonRef.current?.updatePolygons(
          newZones.map((zone) => ({
            outerRing: zone.points,
            cuts: zone.cuts.map((cut) => cut.points),
          }))
        );
        dispatch(setColorDetectCandidateCount(newZones.length));
      } catch (err) {
        console.error("[COLOR_DETECT] detection failed:", err);
        notify("La détection automatique a échoué.", "error");
      } finally {
        colorDetectBusyRef.current = false;
        dispatch(setColorDetectRunning(false));
      }
    }, 50);
  };

  // Computation window around `localPos` (enlarged to hold the rectangle
  // being drawn): { center, width, height } in source-image px, in the ortho
  // frame of angle `angleRad`. null without scale.
  const getRoomWindow = (localPos, firstLocalPos = null) => {
    const scale = baseMapImageScaleRef.current || 1;
    const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const meterByImagePx = (meterByPxRef.current ?? 0) * Math.abs(scale);
    if (!(meterByImagePx > 0)) return null;
    const toImagePx = (p) => ({
      x: (p.x - offset.x) / scale,
      y: (p.y - offset.y) / scale,
    });
    // same sign convention as the strip detection frame (Y down)
    const angleRad = (-(orthoSnapAngleOffsetRef.current || 0) * Math.PI) / 180;
    const center = toImagePx(localPos);
    const size = roomWindowSizeM / meterByImagePx;
    let width = size;
    let height = size;
    if (firstLocalPos) {
      const first = toImagePx(firstLocalPos);
      const dx = first.x - center.x;
      const dy = first.y - center.y;
      const cos = Math.cos(angleRad);
      const sin = Math.sin(angleRad);
      const margin = 1 / meterByImagePx; // 1 m around the drawn rectangle
      width = Math.max(size, 2 * (Math.abs(dx * cos + dy * sin) + margin));
      height = Math.max(size, 2 * (Math.abs(-dx * sin + dy * cos) + margin));
    }
    return { center, width, height, angleRad, meterByImagePx, toImagePx };
  };

  // Corners of the computation window, local coords.
  const getRoomWindowCorners = (roomWindow) => {
    const scale = baseMapImageScaleRef.current || 1;
    const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const { center, width, height, angleRad } = roomWindow;
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sy]) => {
      const u = (sx * width) / 2;
      const v = (sy * height) / 2;
      return {
        x: (center.x + u * cos - v * sin) * scale + offset.x,
        y: (center.y + u * sin + v * cos) * scale + offset.y,
      };
    });
  };

  // Room candidate (local coords): around `localPos`, or — once a first
  // corner is placed — from the rectangle firstPoint → localPos.
  // { points } or { points: null, reason }.
  const detectRoomAtLocalPos = (localPos, firstLocalPos = null) => {
    const imageData = roomImageDataRef.current?.imageData;
    if (!imageData) return { points: null, reason: "NOT_READY" };
    const roomWindow = getRoomWindow(localPos, firstLocalPos);
    if (!roomWindow) return { points: null, reason: "NO_SCALE" };
    const { center, width, height, angleRad, meterByImagePx, toImagePx } =
      roomWindow;
    const scale = baseMapImageScaleRef.current || 1;
    const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };

    // existing annotations are a mask: a room never spreads under them.
    // Rasterized for the bounding box of the window only.
    const half =
      (Math.abs(width * Math.cos(angleRad)) +
        Math.abs(height * Math.sin(angleRad)) +
        Math.abs(width * Math.sin(angleRad)) +
        Math.abs(height * Math.cos(angleRad))) /
      2;
    const x0 = Math.max(0, Math.floor(center.x - half));
    const y0 = Math.max(0, Math.floor(center.y - half));
    const x1 = Math.min(imageData.width, Math.ceil(center.x + half));
    const y1 = Math.min(imageData.height, Math.ceil(center.y + half));
    if (x1 <= x0 || y1 <= y0) return { points: null, reason: "OUT_OF_IMAGE" };
    const exclusionRect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
    const exclusionMask = buildExclusionMask(
      annotationsRef.current || [],
      { width: exclusionRect.width, height: exclusionRect.height },
      scale,
      // image px of the rectangle origin, expressed as a local-coords offset
      { x: offset.x + x0 * scale, y: offset.y + y0 * scale },
      meterByPxRef.current ?? 0,
      null,
    );

    const masks = buildWallLineMasks({
      imageData,
      meterByImagePx,
      angleRad,
      frameWindow: { center, width, height },
      ignoreColoredLines: roomIgnoreColoredLines,
      exclusionMask,
      exclusionRect,
    });
    roomDetectionRef.current = { masks };

    const result = detectRoomAtPoint({
      masks,
      shape: roomShape,
      seed: center,
      baseRectangle: firstLocalPos
        ? { p1: toImagePx(firstLocalPos), p2: center }
        : null,
    });
    if (!result.points) return result;
    return {
      points: result.points.map((p) => ({
        x: p.x * scale + offset.x,
        y: p.y * scale + offset.y,
      })),
    };
  };
  const detectRoomAtLocalPosRef = useRef(detectRoomAtLocalPos);
  detectRoomAtLocalPosRef.current = detectRoomAtLocalPos;

  // Plain rectangle firstPoint → localPos (local coords), aligned on the
  // ortho frame when the wall masks are available.
  const getRoomManualRectangle = (firstLocalPos, localPos) => {
    const masks = roomDetectionRef.current?.masks;
    if (!masks) {
      return [
        { x: firstLocalPos.x, y: firstLocalPos.y },
        { x: localPos.x, y: firstLocalPos.y },
        { x: localPos.x, y: localPos.y },
        { x: firstLocalPos.x, y: localPos.y },
      ];
    }
    const scale = baseMapImageScaleRef.current || 1;
    const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const toImagePx = (p) => ({
      x: (p.x - offset.x) / scale,
      y: (p.y - offset.y) / scale,
    });
    return getFrameRectangle(
      masks,
      toImagePx(firstLocalPos),
      toImagePx(localPos)
    ).map((p) => ({ x: p.x * scale + offset.x, y: p.y * scale + offset.y }));
  };
  const getRoomManualRectangleRef = useRef(getRoomManualRectangle);
  getRoomManualRectangleRef.current = getRoomManualRectangle;

  const resetRoomDraft = () => {
    roomFirstPointRef.current = null;
    roomCandidateRef.current = null;
    transientDetectedPolygonRef.current?.clear();
    transientDetectedShapeLayerRef.current?.updateShape(null);
  };

  // Dashed outline of the computation window: follows the cursor at every
  // mouse move (the detection itself is throttled).
  const updateRoomWindowOutline = (localPos) => {
    const roomWindow = getRoomWindow(localPos, roomFirstPointRef.current);
    if (roomWindow) {
      transientRoomWindowRef.current?.update(getRoomWindowCorners(roomWindow));
    } else {
      transientRoomWindowRef.current?.clear();
    }
  };
  const updateRoomWindowOutlineRef = useRef(updateRoomWindowOutline);
  updateRoomWindowOutlineRef.current = updateRoomWindowOutline;

  // throttled preview: the candidate room (green), plus the rectangle being
  // drawn once the first corner is placed
  const runRoomDetection = useMemo(() => throttle((localPos) => {
    if (enabledDrawingModeRef.current !== "ROOM_CLICK") return;
    const firstPoint = roomFirstPointRef.current;
    const candidate = detectRoomAtLocalPosRef.current(localPos, firstPoint);
    roomCandidateRef.current = candidate;
    if (candidate.points) {
      transientDetectedPolygonRef.current?.updatePolygon({
        outerRing: candidate.points,
      });
    } else {
      transientDetectedPolygonRef.current?.clear();
    }
    if (firstPoint) {
      const corners = getRoomManualRectangleRef.current(firstPoint, localPos);
      transientDetectedShapeLayerRef.current?.updateShape({
        type: "POLYLINE",
        points: [...corners, corners[0]],
      });
    }
  }, 120), []);

  // Leaving the tool: drop the draft and the previews.
  useEffect(() => {
    if (enabledDrawingMode !== "ROOM_CLICK") return;
    return () => {
      resetRoomDraft();
      transientRoomWindowRef.current?.clear();
    };
  }, [enabledDrawingMode]);

  // Keep the candidate in sync without waiting for a mouse move: when the
  // annotations change (a room was just created — it now masks the plan) or
  // an option changes (shape, colours, window size, ortho frame).
  useEffect(() => {
    if (enabledDrawingMode !== "ROOM_CLICK") return;
    const localPos = roomLastLocalPosRef.current;
    if (!localPos) return;
    updateRoomWindowOutlineRef.current(localPos);
    runRoomDetection(localPos);
  }, [
    enabledDrawingMode,
    annotations,
    roomShape,
    roomIgnoreColoredLines,
    roomWindowSizeM,
    orthoSnapAngleOffset,
    runRoomDetection,
  ]);

  // Copy/paste pattern detection: build the full source-image ImageData once
  // when a paste detection sub-mode is active (cleared otherwise). Same lazy
  // setTimeout pattern as the STRIP cache so the keypress isn't blocked.
  useEffect(() => {
    if (
      pasteClipboard?.items?.length !== 1 ||
      !pasteDetectionMode ||
      !sourceImageEl
    ) {
      pasteDetectImageDataRef.current = null;
      patternPatchRef.current = null;
      return;
    }
    if (pasteDetectImageDataRef.current && pasteDetectSourceImageRef.current === sourceImageEl) return;
    let cancelled = false;
    const build = () => {
      if (cancelled) return;
      try {
        const w = sourceImageEl.naturalWidth || sourceImageEl.width;
        const h = sourceImageEl.naturalHeight || sourceImageEl.height;
        if (!w || !h) return;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(sourceImageEl, 0, 0);
        if (cancelled) return;
        pasteDetectImageDataRef.current = ctx.getImageData(0, 0, w, h);
        pasteDetectSourceImageRef.current = sourceImageEl;
      } catch (err) {
        console.error("[patternDetection] failed to build ImageData:", err);
      }
    };
    const id = setTimeout(build, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [pasteClipboard, pasteDetectionMode, sourceImageEl]);

  // The pattern exclusion mask ("visible annotations act as a screen") is
  // built lazily by ensureExclusionMask() and invalidated / pre-warmed by
  // an effect further down, next to its definition.

  // baseMap - rotation

  let rotation = 0;
  if (baseMapMainAngleInDeg) {
    let angle = baseMapMainAngleInDeg;
    if (typeof angle === "string") angle = parseFloat(angle.replace(",", "."));
    if (!isNaN(angle)) rotation = angle * Math.PI / 180;
  };

  // expose handlers

  const computeExternalDragSnapRef = useRef(null);
  const clearExternalDragSnapRef = useRef(null);
  useImperativeHandle(ref, () => ({
    setCameraMatrix: (cameraMatrix) => {
      if (viewportRef.current) {
        viewportRef.current.setCameraMatrix(cameraMatrix);
      }
    },
    getCameraMatrix: () => {
      if (viewportRef.current) {
        return viewportRef.current.getCameraMatrix();
      }
      return { x: 0, y: 0, k: 1 };
    },
    getViewportSize: () => {
      return viewportRef.current?.getViewportSize() ?? { width: 0, height: 0 };
    },
    getViewportRect: () => {
      return viewportRef.current?.getViewportRect() ?? null;
    },
    // External vertex drags (Features/anchorNetworks): the snap cascade of a
    // dragged polyline vertex, with its markers.
    computeExternalDragSnap: (args) => computeExternalDragSnapRef.current?.(args) ?? null,
    clearExternalDragSnap: () => clearExternalDragSnapRef.current?.(),
  }));

  // newAnnotation

  const resetNewAnnotation = useResetNewAnnotation();

  // selectedAnnotation

  const selectedAnnotationRef = useRef(null);

  const selectedAnnotation = useMemo(() => {
    if (selectedNode?.nodeId?.startsWith("label::")) {
      const annotationId = selectedNode?.nodeId.replace("label::", "");
      selectedAnnotationRef.current = getAnnotationLabelPropsFromAnnotation(annotations?.find((annotation) => annotation.id === annotationId));
      return selectedAnnotationRef.current;
    } else {
      selectedAnnotationRef.current = annotations?.find((annotation) => annotation.id === selectedNode?.nodeId);
      return selectedAnnotationRef.current;
    }
  }, [annotations, selectedNode?.nodeId]);

  useEffect(() => {
    selectedAnnotationForCopyRef.current = selectedAnnotation;
  }, [selectedAnnotation]);

  // Source of the revolution axis placement ghost (DrawingLayer's inverted T
  // under the cursor): the armed draft when dropping an axis on the base map
  // (REVOLUTION_AXIS_PLACEMENT, the draft carries the axis radius / height),
  // the selected placement when moving it (« Repositionner », the row is
  // resolved with those scalars by useAnnotationsV2). null otherwise.
  const revolutionPlacementGhostSource = useMemo(() => {
    if (enabledDrawingMode === "REVOLUTION_AXIS_PLACEMENT") return newAnnotation ?? null;
    if (
      enabledDrawingMode === "REPOSITION_REVOLUTION_PLACEMENT" &&
      selectedAnnotation?.type === "REVOLUTION_AXIS_PLACEMENT"
    )
      return selectedAnnotation;
    return null;
  }, [enabledDrawingMode, newAnnotation, selectedAnnotation]);

  // « Repositionner » a placement: only the ghost under the cursor shows —
  // the selected placement (drawn by EditedObjectLayer) is hidden while the
  // mode is armed, and shown again once it ends: at its new position after
  // the click, where it was on Escape (which disarms without writing).
  const repositionHidRef = useRef(false);
  useEffect(() => {
    const repositionedId =
      enabledDrawingMode === "REPOSITION_REVOLUTION_PLACEMENT"
        ? revolutionPlacementGhostSource?.id
        : null;
    if (repositionedId) {
      repositionHidRef.current = true;
      setHiddenAnnotationIds([repositionedId]);
    } else if (repositionHidRef.current) {
      repositionHidRef.current = false;
      setHiddenAnnotationIds([]);
    }
  }, [enabledDrawingMode, revolutionPlacementGhostSource?.id]);

  // Resolve the FULL set of selected annotations for Ctrl+C: multi-selection
  // items (shift-click / lasso) unioned with the single-selection fallback,
  // deduped by id. Drives multi-annotation copy.
  const selectedAnnotationsForCopy = useMemo(() => {
    const byId = new Map();
    // Resolve each selection item by its nodeId against annotations. This is
    // convention-agnostic: shift-click sets nodeType "ANNOTATION" while lasso
    // sets nodeType to the annotation's own type (e.g. "POLYGON") — resolving
    // by id catches both, and non-annotation nodes (base map, bg image) simply
    // won't match an annotation id.
    for (const item of selectedItems || []) {
      if (!item?.nodeId) continue;
      const ann = annotations?.find((a) => a.id === item.nodeId);
      if (ann) byId.set(ann.id, ann);
    }
    if (selectedAnnotation?.id && !byId.has(selectedAnnotation.id)) {
      byId.set(selectedAnnotation.id, selectedAnnotation);
    }
    return Array.from(byId.values());
  }, [selectedItems, annotations, selectedAnnotation]);

  useEffect(() => {
    selectedAnnotationsForCopyRef.current = selectedAnnotationsForCopy;
  }, [selectedAnnotationsForCopy]);

  // « Déplacer » / « Tourner » (coarse phase only: no re-render on cursor
  // moves). Once the carried annotations follow the cursor (move destination,
  // turning 3/3) they stop being snap targets and their stored rendering is
  // hidden — the tool's preview layer draws them at their live pose. Fixing
  // the reference axis (2/3) they still are targets: it is typically one of
  // their own edges.
  const transformPhase = useTransformPhase();
  const transformCarriedLive =
    transformPhase === "MOVE" || transformPhase === "ROTATE_TURN";
  const transformSnapExcludedIds = transformCarriedLive
    ? getTransformSession().carriedAnnotationIds
    : [];
  const transformHidRef = useRef(false);
  useEffect(() => {
    if (transformCarriedLive) {
      transformHidRef.current = true;
      setHiddenAnnotationIds(getTransformSession().carriedAnnotationIds);
    } else if (transformHidRef.current) {
      transformHidRef.current = false;
      setHiddenAnnotationIds([]);
    }
  }, [transformCarriedLive, transformPhase]);
  // Snap under the cursor as seen by the tool (currentSnapRef keeps a stale
  // snap when the cursor leaves every target).
  const transformToolSnapRef = useRef(null);
  const transformToolPreviewAnnotations = useMemo(
    () =>
      transformToolExtraAnnotations?.length
        ? [...(annotations ?? []), ...transformToolExtraAnnotations]
        : annotations,
    [annotations, transformToolExtraAnnotations]
  );
  // Last unsnapped cursor position (pixel frame) — the Shift ortho lock
  // constrains it, not the axis-locked click position.
  const transformToolRawPosRef = useRef(null);

  // annotations for Snap
  // When in point-editing mode, allow snapping to all annotations
  // Only restrict to selected annotation when actively drawing or moving the whole annotation

  let annotationsForSnap = annotations;
  if (isSnapOnDrawingMode(enabledDrawingMode)) {
    // Placing / repositioning an axis must snap onto the DRAWING, like any
    // other click tool. The restriction below would otherwise reduce the
    // candidates to the selected annotation — which, when repositioning, is the
    // placement being moved (and it has no vertices of its own to snap to).
    annotationsForSnap = (annotations ?? []).filter(
      (a) => a.id !== selectedAnnotation?.id
    );
  } else if (isTransformToolMode(enabledDrawingMode)) {
    // « Déplacer » / « Tourner »: any annotation offers its points to the
    // grab — the grab selects it, and the restriction below would then
    // reduce the candidates to the carried annotation itself.
    // A FREE_TEXT has no db.points: for these tools only, it offers the
    // centre of its box (labelPoint) and, with a connector, its target
    // (id-less `_snapPoints`, same channel as the revolution axes). The box
    // itself is also grabbable by a plain click (handleWorldClick).
    // An OBJECT_3D (imported GLB, bbox + rotation) offers its centre and
    // its four corners, turned about the centre like the node is drawn.
    annotationsForSnap = [
      ...(annotations ?? []),
      ...(transformToolExtraAnnotations ?? []),
    ]
      .filter(
        (a) =>
          !transformSnapExcludedIds.length ||
          !transformSnapExcludedIds.includes(a.id)
      )
      .map((a) => {
        // A block instance (zero-size anchor bbox) offers its insertion point.
        // A RECTANGLE (bbox + rotation) offers the same centre + corners.
        if (["OBJECT_3D", "BLOCK_INSTANCE", "RECTANGLE"].includes(a.type) && a.bbox) {
          const { x, y, width, height } = a.bbox;
          const cx = x + width / 2;
          const cy = y + height / 2;
          const rad = ((a.rotation || 0) * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          const corner = (dx, dy) => ({
            x: cx + dx * cos - dy * sin,
            y: cy + dx * sin + dy * cos,
          });
          return {
            ...a,
            _snapPoints: [
              { x: cx, y: cy },
              corner(-width / 2, -height / 2),
              corner(width / 2, -height / 2),
              corner(width / 2, height / 2),
              corner(-width / 2, height / 2),
            ],
          };
        }
        // A POINT offers its centre (« Déplacer » only carries it).
        if (a.type === "POINT" && a.point) {
          return { ...a, _snapPoints: [{ x: a.point.x, y: a.point.y }] };
        }
        // A TABLE (same storage) offers its top-left corner.
        if ((a.type !== "FREE_TEXT" && a.type !== "TABLE") || !a.labelPoint) return a;
        const snapPoints = [{ x: a.labelPoint.x, y: a.labelPoint.y }];
        if (a.hasConnector && a.targetPoint) {
          snapPoints.push({ x: a.targetPoint.x, y: a.targetPoint.y });
        }
        return { ...a, _snapPoints: snapPoints };
      });
  } else if (
    selectedAnnotation?.id &&
    !selectedPointId &&
    // A selected guideLine keeps the snap on its own annotation: selecting it
    // unlocks point insertion on THAT line, not on the neighbours.
    (!selectedPartId ||
      selectedPartId.startsWith(`${selectedAnnotation.id}::GUIDE_LINE::`))
  ) {
    annotationsForSnap = [selectedAnnotation];
  }
  // Reference points (Features/referencePoints): their projections on this
  // base map are snap targets of every tool, through a pseudo annotation
  // carrying id-less `_snapPoints` (snapping on one creates an independent
  // point, like the revolution axis anchors).
  if (referenceSnapPoints?.length > 0) {
    annotationsForSnap = [
      ...(annotationsForSnap ?? []),
      { id: REFERENCE_POINTS_SNAP_ID, _snapPoints: referenceSnapPoints },
    ];
  }

  // cameraZoom

  const cameraZoom = viewportRef.current?.getZoom() || 1;

  // Transient detected line
  const previewLineLayerRef = useRef(null);
  const transientDetectedCornerLayerRef = useRef(null);
  const transientDetectedShapeLayerRef = useRef(null);
  const smartCornerRef = useRef(null);


  const handleSmartShapeDetected = (shape) => {
    // shape: { type: 'POINT'|'LINE'|'RECTANGLE', points: [] } ou null
    detectedShapeRef.current = shape;
    syncSmartDetectionPresent();

    if (transientDetectedShapeLayerRef.current) {
      transientDetectedShapeLayerRef.current.updateShape(shape);
    }

    // Pour le "space", on stocke dans detectedShapeRef.
    // Pour le corner, on gardait smartCornerRef pour le snap...
    // SI le user demande de tout unifier, on unifie le storage.

    // Feedback visuel DONE par le layer.
  };

  // Legacy handlers placeholders if references exist elsewhere (can be removed if safe)
  // const handleSmartLineDetected = () => {};
  // const handleCornerDetected = () => {};


  // viewport culling (StaticMapContent) — debounced visibleViewBox updates.
  // The pushed box carries a ~1-viewport margin on each side; it is only
  // re-pushed when the raw viewport exits the previous margin (pan) or
  // shrinks well below the box it was computed from (zoom-in), so camera
  // ticks never trigger React state updates.
  const CULLING_MARGIN_FACTOR = 1;
  const CULLING_DEBOUNCE_MS = 200;
  const cullingTimeoutRef = useRef(null);
  const cullingPendingBoundsRef = useRef(null);
  const cullingLastBoxRef = useRef(null); // { margin, raw }
  useEffect(() => {
    return () => {
      if (cullingTimeoutRef.current) clearTimeout(cullingTimeoutRef.current);
    };
  }, []);

  function scheduleVisibleViewBoxUpdate(bounds) {
    const last = cullingLastBoxRef.current;
    if (last && !cullingTimeoutRef.current) {
      const { margin, raw } = last;
      const insideMargin =
        bounds.x >= margin.x &&
        bounds.y >= margin.y &&
        bounds.x + bounds.width <= margin.x + margin.width &&
        bounds.y + bounds.height <= margin.y + margin.height;
      const zoomedInALot =
        bounds.width < raw.width * 0.5 || bounds.height < raw.height * 0.5;
      if (insideMargin && !zoomedInALot) return; // hysteresis: still covered
    }
    cullingPendingBoundsRef.current = bounds;
    if (cullingTimeoutRef.current) clearTimeout(cullingTimeoutRef.current);
    cullingTimeoutRef.current = setTimeout(() => {
      cullingTimeoutRef.current = null;
      const raw = cullingPendingBoundsRef.current;
      if (!raw?.width || !raw?.height) return;
      const margin = {
        x: raw.x - raw.width * CULLING_MARGIN_FACTOR,
        y: raw.y - raw.height * CULLING_MARGIN_FACTOR,
        width: raw.width * (1 + 2 * CULLING_MARGIN_FACTOR),
        height: raw.height * (1 + 2 * CULLING_MARGIN_FACTOR),
      };
      cullingLastBoxRef.current = { margin, raw };
      setVisibleViewBox(margin);
    }, CULLING_DEBOUNCE_MS);
  }

  // update helper scale

  function handleCameraChange(cameraMatrix) {
    updateFreeTextGhostScale(cameraMatrix.k);
    helperScaleRef.current?.updateZoom(cameraMatrix.k);
    onCameraChangeExternal?.(cameraMatrix);

    // Highlighter tools: the disc keeps its screen size.
    if (isHighlightStrokeMode(enabledDrawingModeRef.current)) {
      renderHighlightStrokeRef.current?.(cameraMatrix.k);
    }

    // pour MAJ de l'image affichée dans la smart detect
    if (enabledDrawingModeRef.current === "SMART_DETECT" || showSmartDetectRef.current) {
      updateSmartDetect(lastMouseScreenPosRef.current);
    }

    // STRIP / SEGMENT auto-detection: re-run detection after a camera
    // change (arrow-key pan, drag pan, zoom). updateSmartDetect above has
    // refreshed lastSmartROI synchronously; we defer to the next frame so the
    // loupe preview has visually updated before the detection runs (the user
    // wants to "see" the new map content before the strips are recomputed).
    const _detTargetCam = getEffectiveDetectionMode({
      enabledDrawingMode: enabledDrawingModeRef.current,
      smartDetectEnabled: smartDetectEnabledRef.current,
    });
    if (_detTargetCam === "STRIP" || _detTargetCam === "SEGMENT") {
      requestAnimationFrame(() => {
        const roi = lastSmartROI.current;
        if (!roi) return;
        const cursorImgPx = {
          x: roi.x + roi.width / 2,
          y: roi.y + roi.height / 2,
        };
        lastStripDetectCursorRef.current = cursorImgPx;
        runStripDetectionFromLoupe(cursorImgPx, {
          x: roi.x, y: roi.y, width: roi.width, height: roi.height,
        });
      });
    } else if (_detTargetCam === "SEGMENT_SNAP") {
      // No loupe ROI in this mode — re-run at the last known cursor.
      requestAnimationFrame(() => {
        const cursorImgPx = lastStripDetectCursorRef.current;
        if (cursorImgPx) runSegmentAdjustDetection(cursorImgPx);
      });
    }

    // 2. Update Viewport Bounds in BaseMap Reference
    // On demande la taille directement au viewportRef
    const size = viewportRef.current?.getViewportSize();

    if (size && size.width > 0 && size.height > 0) {
      const { width: w, height: h } = size;

      // A. Screen -> World (Standard Viewport Math)
      // World = (Screen - CameraTrans) / CameraScale
      const worldLeft = (0 - cameraMatrix.x) / cameraMatrix.k;
      const worldTop = (0 - cameraMatrix.y) / cameraMatrix.k;
      const worldRight = (w - cameraMatrix.x) / cameraMatrix.k;
      const worldBottom = (h - cameraMatrix.y) / cameraMatrix.k;

      // B. World -> Local BaseMap (Inverse Transform)
      // Local = (World - BasePose) / BaseScale
      const pose = getTargetPose();

      // Sécurité pour éviter division par zéro
      const baseK = pose.k || 1;

      const localLeft = (worldLeft - pose.x) / baseK;
      const localTop = (worldTop - pose.y) / baseK;
      const localRight = (worldRight - pose.x) / baseK;
      const localBottom = (worldBottom - pose.y) / baseK;

      const bounds = {
        x: localLeft,
        y: localTop,
        width: localRight - localLeft,
        height: localBottom - localTop
      };

      // Mise à jour de l'objet global editor pour le service OpenCV
      if (editor) {
        editor.viewportInBase = { bounds };
      }

      // Viewport culling: debounced push of the visible box (base-map local
      // px) to InteractionContext for StaticMapContent. Only meaningful when
      // the target pose is the base map one (in BG_IMAGE context the bounds
      // above are in bg-image space, not annotation space).
      if (activeContext === "BASE_MAP") scheduleVisibleViewBoxUpdate(bounds);
    }

  }

  // tooltip

  const [tooltipData, setTooltipData] = useState(null);
  const tooltipRef = useRef(null);

  // target pose & scale

  const basePoseRef = useRef(basePose);
  useEffect(() => {
    basePoseRef.current = basePose;
    setBasePose(basePose);
  }, [basePose]);

  // Convergence DB : on attend que l'annotation ait réellement changé dans annotations[]
  // commitSnapshotRef stocke un snapshot léger de l'annotation avant le drag
  // On compare avec les données courantes pour détecter la convergence
  // Convergence DB — now managed by useAnnotationDrag (see above)

  const getTargetPose = () => {
    if (activeContext === "BG_IMAGE") return { x: 0, y: 0, k: 1 };
    return basePoseRef.current || { x: 0, y: 0, k: 1 };
  };

  // FREE_TEXT placement ghost (ScreenCursorV2, screen space): page pt →
  // screen px = page scale × base map pose × camera zoom. "SCREEN" px sizing
  // (« Vue impression » off): one pt is one screen px.
  const pxSizingMode = usePxSizingMode();
  const pxSizingModeRef = useRef(pxSizingMode);
  pxSizingModeRef.current = pxSizingMode;
  const updateFreeTextGhostScale = (cameraZoom) => {
    const draft = newAnnotationRef.current;
    if (draft?.type !== "FREE_TEXT") return;
    if (pxSizingModeRef.current === "SCREEN") {
      screenCursorRef.current?.setGhostScale(1);
      return;
    }
    const pageScale = getTextPageScale({
      pagePxPerPt,
      pageFormat: draft.pageFormat,
      imageLongSidePx: Math.max(baseMapImageSize?.width ?? 0, baseMapImageSize?.height ?? 0),
    });
    const zoom = cameraZoom || viewportRef.current?.getZoom() || 1;
    screenCursorRef.current?.setGhostScale(pageScale * (getTargetPose()?.k || 1) * zoom);
  };
  const getTargetScale = () => {
    return getTargetPose()?.k || 1;
  };
  // 2. Helper: World (Screen-Camera) -> Local (Image)
  const toLocalCoords = (worldPos) => {
    const pose = getTargetPose();
    // Reverse the transform: Local = (World - Translate) / Scale
    // Note: This assumes rotation is 0 for simplicity. 
    // If rotation exists, you need the matrixHelpers functions.
    return {
      x: (worldPos.x - pose.x) / pose.k,
      y: (worldPos.y - pose.y) / pose.k
    };
  };

  // Editor grid snap of a local point: the nearest grid node within the
  // usual snap radius (same dynamics as a vertex snap), on the grid currently
  // DISPLAYED (same cell size as LayerEditorGrid). null when the grid is off / hidden / too
  // far. See Features/editorGrid.
  const computeGridSnap = (localPos) => {
    const grid = editorGridRef.current;
    if (!grid?.enabled || activeContext !== "BASE_MAP") return null;
    const meterByPx = meterByPxRef.current;
    if (!(meterByPx > 0)) return null;
    const basePoseK = getTargetScale();
    const zoom = viewportRef.current?.getZoom() || 1;
    // Snap grid = every line drawn (secondary + main grid).
    const displayed = getDisplayedGrid({
      stepM: grid.stepM,
      dynamic: grid.dynamic,
      pxPerMeter: getPxPerMeter({ zoom, basePoseK, meterByPx }),
    });
    if (!displayed) return null;
    return getGridSnap({
      point: localPos,
      cellPx: displayed.stepM / meterByPx,
      // same rotation as the grid drawn: the ortho snap angle
      angleDeg: orthoSnapAngleOffsetRef.current || 0,
      imageSize: baseMapImageSize,
      threshold: SNAP_THRESHOLD_ABSOLUTE / (basePoseK * zoom),
    });
  };
  // Editor grid snap of a point already locked by the distant-point axis snap
  // (`axisSnap`, see computeAxisSnap): the point keeps its lock and slides
  // along the locked branch onto a grid node lying on that branch — the
  // usual case of a locked vertex that sits on a grid line. null when both
  // branches are locked (nothing left to slide), when no node is within the
  // snap radius, or when the nearest node is off the locked branch.
  const computeGridSnapOnAxisLock = (axisSnap) => {
    const locked = axisSnap?.local;
    const branches = axisSnap?.snappedBranches;
    if (!axisSnap?.hasLock || !locked || !branches) return null;
    if (branches.v && branches.h) return null;
    const node = computeGridSnap(locked);
    if (!node) return null;
    // Same frame as the crosshair branches and the grid (utils/gridAxes.js):
    // u along the horizontal branch, v along the vertical one.
    const a = ((orthoSnapAngleOffsetRef.current || 0) * Math.PI) / 180;
    const u = { x: Math.cos(a), y: -Math.sin(a) };
    const v = { x: Math.sin(a), y: Math.cos(a) };
    const dx = node.x - locked.x;
    const dy = node.y - locked.y;
    // vertical branch locked → slide along v; horizontal → along u
    const along = branches.v ? v : u;
    const across = branches.v ? u : v;
    const scale = getTargetScale() * (viewportRef.current?.getZoom() || 1);
    if (Math.abs(dx * across.x + dy * across.y) * scale > GRID_ON_AXIS_LOCK_TOLERANCE_PX) {
      return null;
    }
    const t = dx * along.x + dy * along.y;
    return { x: locked.x + t * along.x, y: locked.y + t * along.y };
  };
  // Shows the grid snap ring on a local point (null hides it).
  const showGridSnapMarker = (local) => {
    if (!local) {
      gridSnapMarkerRef.current?.update(null);
      return;
    }
    const pose = getTargetPose();
    gridSnapMarkerRef.current?.update(
      viewportRef.current?.worldToViewport(
        local.x * pose.k + pose.x,
        local.y * pose.k + pose.y
      ) ?? null
    );
  };

  // Distant-point axis snapping (issue #282).
  // Scans existing annotation points (+ the in-progress drawing points) and
  // returns an axis snap whose markers / X-Y locks are computed in screen space
  // (zoom-independent). `cursorScreen` is in viewport-pixel space.
  // Existing annotation points are viewport-culled by getAxisSnap. Two sets
  // are exempted (`ignoreBounds`) so the user can still align on them after
  // panning / zooming them off-screen: the in-progress drawing points, and
  // the points of the annotations listed in `unboundedAnnotationIds` (the
  // annotations owning the vertex being dragged).
  // `axisFrame` ({ angleDeg, crossBranch }) replaces the ortho-snap frame and
  // restricts the snap to one branch (Shift-constrained segment).
  const computeAxisSnap = (
    cursorScreen,
    { excludePointIds = null, annotationsList = null, unboundedAnnotationIds = null, axisFrame = null } = {}
  ) => {
    const vp = viewportRef.current;
    if (!vp || !cursorScreen) return null;
    const pose = getTargetPose();

    const excludeSet =
      excludePointIds instanceof Set
        ? excludePointIds
        : excludePointIds
          ? new Set([excludePointIds])
          : null;
    const anns = annotationsList || annotationsForSnap || [];
    const candidates = [];
    // Wrapper (not a mutation) when unbounded: point objects are reused by
    // the commit paths.
    const pushCandidate = (p, unbounded) => {
      if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return;
      candidates.push(unbounded ? { x: p.x, y: p.y, ignoreBounds: true } : p);
    };
    for (const ann of anns) {
      const unbounded = Boolean(unboundedAnnotationIds?.has(ann?.id));
      const pts = ann?.points;
      if (pts) {
        for (const p of pts) {
          if (excludeSet?.has(p?.id)) continue;
          pushCandidate(p, unbounded);
        }
      }
      // Cut (opening) vertices: dragging one must X/Y-align with the other
      // vertices of its own cut, of sibling cuts and of other annotations' cuts.
      for (const cut of ann?.cuts || []) {
        for (const p of cut?.points || []) {
          if (excludeSet?.has(p?.id)) continue;
          pushCandidate(p, unbounded);
        }
      }
      // A RECTANGLE is stored as bbox + rotation: it has no `points`, so its
      // four corners are derived here (same helper as the vertex snap in
      // getBestSnap). Skipped when `_snapPoints` already carries them
      // (transform tools).
      if (ann?.type === "RECTANGLE" && !ann._snapPoints) {
        for (const p of getRectangleCorners(ann) || []) {
          pushCandidate(p, unbounded);
        }
      }
      // isoHeightLines / profileLines points (resolved refs mirror `id` from
      // `pointId`) — dragging one endpoint must X/Y-align with the others.
      for (const l of [...(ann?.isoHeightLines || []), ...(ann?.profileLines || [])]) {
        for (const p of l?.points || []) {
          if (excludeSet?.has(p?.id) || excludeSet?.has(p?.pointId)) continue;
          pushCandidate(p, unbounded);
        }
      }
      // Revolution axis anchors (centre + both diameter ends). They are derived
      // from scalars rather than stored as points, so they live in
      // `_snapPoints` (resolved by useAnnotationsV2) and would otherwise be
      // invisible to the ortho lock — even though aligning a drawing on the
      // axis centre is one of the main reasons to draw one.
      for (const p of ann?._snapPoints || []) {
        pushCandidate(p, unbounded);
      }
    }
    for (const p of (drawingPointsRef.current || [])) {
      pushCandidate(p, true);
    }
    // « Déplacer » / « Tourner »: the clicked point (grab point / pivot) stays
    // an alignment target although its annotation is carried — a pure
    // horizontal / vertical move aligns on it.
    if (isTransformToolMode(enabledDrawingModeRef.current)) {
      pushCandidate(getTransformSession().anchor, true);
    }
    const angleDeg = axisFrame ? axisFrame.angleDeg : orthoSnapAngleOffsetRef.current || 0;
    const branches = axisFrame?.crossBranch || "BOTH";
    const bounds = vp.getViewportSize?.();

    // Vertices of the imported vectors of the base map (walls, outlines of a
    // DXF / SVG / PDF): only those lying along the crosshair branches are
    // read from the spatial index of the pack — a pack holds far too many
    // vertices to scan them all on every move.
    const vectorPicker = baseMapVectorPickerRef.current;
    if (vectorPicker) {
      const cam = vp.getCameraMatrix?.() || { x: 0, y: 0, k: 1 };
      const screenToLocal = (s) =>
        toLocalCoords({ x: (s.x - cam.x) / cam.k, y: (s.y - cam.y) / cam.k });
      const reach = Math.hypot(bounds?.width || 0, bounds?.height || 0);
      const a = (angleDeg * Math.PI) / 180;
      // same branch frame as getAxisSnap: u = horizontal branch, v = vertical
      const branchDirs = [];
      if (branches !== "H") branchDirs.push({ x: Math.sin(a), y: Math.cos(a) });
      if (branches !== "V") branchDirs.push({ x: Math.cos(a), y: -Math.sin(a) });
      for (const dir of reach > 0 ? branchDirs : []) {
        const start = screenToLocal({
          x: cursorScreen.x - dir.x * reach,
          y: cursorScreen.y - dir.y * reach,
        });
        const end = screenToLocal({
          x: cursorScreen.x + dir.x * reach,
          y: cursorScreen.y + dir.y * reach,
        });
        if (!start || !end) continue;
        // screen px → local px along the branch
        const localByScreen = Math.hypot(end.x - start.x, end.y - start.y) / (2 * reach);
        const vertices = vectorPicker.getVerticesNearLine(
          start,
          end,
          AXIS_SNAP_APPROACH_PX * localByScreen
        );
        for (const p of vertices) candidates.push(p);
      }
    }
    if (!candidates.length) return null;

    const result = getAxisSnap({
      candidates,
      cursorScreen,
      project: (p) => vp.worldToViewport(p.x * pose.k + pose.x, p.y * pose.k + pose.y),
      bounds,
      angleDeg,
      branches,
      snapPx: AXIS_SNAP_PX,
      approachPx: AXIS_SNAP_APPROACH_PX,
    });
    if (!result) return null;

    // Convert the corrected cursor (viewport px) back to LOCAL image coords so
    // the preview / commit can use it. With a rotated frame both x and y of the
    // locked point shift, so we keep the full point (not per-axis overrides).
    let local = null;
    if (result.hasLock) {
      const cam = vp.getCameraMatrix?.() || { x: 0, y: 0, k: 1 };
      const world = {
        x: (result.screen.x - cam.x) / cam.k,
        y: (result.screen.y - cam.y) / cam.k,
      };
      local = toLocalCoords(world);
    }
    return { ...result, local };
  };


  // Snap of a vertex dragged by a layer living OUTSIDE this component (the
  // anchor networks, Features/anchorNetworks): same cascade and same markers
  // as a dragged polyline vertex (A. DRAG POINT of handleWorldMouseMove) —
  // vertex / midpoint / projection, then the distant-point axis lock (+ grid
  // node on the locked branch), then the editor grid.
  // - `excludePointIds`: Set of db.points ids moving with the drag;
  // - `extraSnapPoints`: [{x, y}] id-less targets (local px).
  // Returns { x, y, type } in local (image) px, or null (free move).
  const computeExternalDragSnap = ({ clientX, clientY, excludePointIds = null, extraSnapPoints = null }) => {
    const vp = viewportRef.current;
    const worldPos = vp?.screenToWorld(clientX, clientY);
    if (!worldPos || !snappingEnabled) return null;
    const rect = vp.getViewportRect?.();
    const viewportPos = { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
    const scale = getTargetScale() * (vp.getZoom() || 1);
    const localPos = toLocalCoords(worldPos);
    const snapThreshold = SNAP_THRESHOLD_ABSOLUTE / scale;
    const excluded = excludePointIds?.size ? excludePointIds : null;
    const keep = (pt) => !excluded.has(pt?.id);
    const sources = (annotations ?? []).map((ann) =>
      excluded
        ? {
          ...ann,
          points: ann.points?.filter(keep),
          cuts: ann.cuts?.map((cut) => ({ ...cut, points: cut.points?.filter(keep) })),
        }
        : ann
    );
    if (extraSnapPoints?.length > 0) {
      sources.push({ id: "__EXTERNAL_DRAG_SNAP__", _snapPoints: extraSnapPoints });
    }
    const toViewport = (p) => {
      const pose = getTargetPose();
      return vp.worldToViewport(p.x * pose.k + pose.x, p.y * pose.k + pose.y);
    };

    showGridSnapMarker(null);
    const snapResult = withBaseMapVectorVertexSnap(
      getBestSnap(localPos, sources, snapThreshold, { vertex: true, midpoint: true, projection: true }),
      localPos,
      snapThreshold
    );
    if (snapResult) {
      const screenSnap = toViewport(snapResult);
      const screenDistance = screenSnap
        ? Math.hypot(screenSnap.x - viewportPos.x, screenSnap.y - viewportPos.y)
        : Infinity;
      // The projection has no threshold of its own (nearest segment wins).
      const tooFar = snapResult.type === "PROJECTION" && screenDistance > 10;
      if (!tooFar) {
        if (screenSnap) snappingLayerRef.current?.update({ ...screenSnap, type: snapResult.type, screenDistance });
        axisSnapLayerRef.current?.update(null);
        screenCursorRef.current?.setSnappedBranches(null);
        return { x: snapResult.x, y: snapResult.y, type: snapResult.type };
      }
    }
    snappingLayerRef.current?.update(null);

    const axisSnap = computeAxisSnap(viewportPos, {
      excludePointIds: excluded,
      annotationsList: sources,
    });
    axisSnapLayerRef.current?.update(axisSnap?.markers || null);
    screenCursorRef.current?.setSnappedBranches(axisSnap?.snappedBranches || null);
    if (axisSnap?.hasLock && axisSnap.local) {
      const onLock = computeGridSnapOnAxisLock(axisSnap);
      if (onLock) {
        showGridSnapMarker(onLock);
        return { x: onLock.x, y: onLock.y, type: "GRID" };
      }
      return { x: axisSnap.local.x, y: axisSnap.local.y, type: "AXIS" };
    }

    const gridSnap = computeGridSnap(localPos);
    if (gridSnap) {
      showGridSnapMarker(gridSnap);
      return { x: gridSnap.x, y: gridSnap.y, type: "GRID" };
    }
    return null;
  };
  const clearExternalDragSnap = () => {
    snappingLayerRef.current?.update(null);
    axisSnapLayerRef.current?.update(null);
    screenCursorRef.current?.setSnappedBranches(null);
    showGridSnapMarker(null);
  };
  computeExternalDragSnapRef.current = computeExternalDragSnap;
  clearExternalDragSnapRef.current = clearExternalDragSnap;

  // Reset logic is now handled by Redux updates.


  // updateSmartDetect

  // Drawing modes that only select existing geometry (no smart detect needed)
  const SEGMENT_SELECT_MODES = ["TECHNICAL_RETURN", "CUT_SEGMENT", "ISOLATE_SEGMENT"];
  // Drawing modes whose action is a single click on existing geometry — show a
  // pointer cursor and hide the ScreenCursor crosshair.
  // MESH_BRUSH: the « Pinceau » armed in 2D converts / duplicates the clicked
  // annotation (template brush) — same click-on-geometry interaction.
  // CHANGE_STYLE: « Changer de style » armed from the commands toolbar — a
  // click selects the annotation (shift toggles it), the helper panel applies
  // the template.
  // HIDE_ANNOTATION: « Masquer l'annotation » armed from the commands toolbar
  // — a click hides the annotation for the session (Features/hiddenAnnotations).
  // NOMENCLATURE_ITEM: « Ajouter un item » armed from the commands toolbar —
  // two clicks, the annotation to point at then the place of the disc
  // (Features/annotationNomenclatures, NomenclatureItemLayer).
  const POINTER_CLICK_MODES = [...SEGMENT_SELECT_MODES, "REASSIGN_TEMPLATE", "MESH_BRUSH", "CHANGE_STYLE", OFFSET_MODE, HIDE_ANNOTATION_MODE, NOMENCLATURE_ITEM_MODE, COPY_ANNOTATION_STYLE_MODE, AUTO_LINE_MODE, AUTO_OUTLINE_MODE];
  const NO_SMART_DETECT_MODES = [...SEGMENT_SELECT_MODES, "SPLIT_POLYLINE", "SPLIT_POLYLINE_CLICK", "COMPLETE_ANNOTATION", "JOIN_ANNOTATIONS", "CHAT_REPAIR", "MESH_BRUSH", "CHANGE_STYLE", OFFSET_MODE, "ROOM_CLICK", COLOR_DETECT_MODE, BOUNDARY_DETECT_MODE, HIGHLIGHT_VECTORIZE_MODE, POLYLINE_FREEHAND_MODE, POLYGON_FREEHAND_MODE, HIDE_ANNOTATION_MODE, NOMENCLATURE_ITEM_MODE, COPY_ANNOTATION_STYLE_MODE, AUTO_LINE_MODE, AUTO_OUTLINE_MODE, ...TRANSFORM_TOOL_MODES];

  const [showSmartDetect, setShowSmartDetect] = useState(false);
  const showSmartDetectRef = useRef(showSmartDetect);
  const smartZoomRef = useRef(SMART_ZOOM_DEFAULT);
  // Loupe aspect is now driven by Redux (s.mapEditor.loupeAspect). The ref
  // mirrors it for use inside hot paths (updateSmartDetect, getLoupeScreenSize).
  // The sync effect is declared further down — right after refreshSmartDetectZoom
  // is defined — so it can trigger a ROI rebuild on aspect change.
  const loupeAspectRef = useRef(loupeAspectRedux); // "SQUARE" | "LANDSCAPE" | "PORTRAIT"
  useEffect(() => {
    const show = Boolean(enabledDrawingMode) && !NO_SMART_DETECT_MODES.includes(enabledDrawingMode);
    //showSmartDetectRef.current = showSmartDetect;
    showSmartDetectRef.current = show;
  }, [showSmartDetect, enabledDrawingMode])

  const getLoupeScreenSize = () => {
    const a = loupeAspectRef.current;
    if (a === "LANDSCAPE") return { width: LOUPE_SIZE, height: LOUPE_SIZE / LOUPE_ASPECT_RATIO };
    if (a === "PORTRAIT") return { width: LOUPE_SIZE / LOUPE_ASPECT_RATIO, height: LOUPE_SIZE };
    return { width: LOUPE_SIZE, height: LOUPE_SIZE };
  };



  const updateSmartDetect = useCallback((positions) => {
    if (!positions) return;
    const { screenPos, viewportPos } = positions;

    // A. LOGIQUE : Calculer la position MONDE à partir de l'écran GLOBAL
    // screenToWorld attend clientX/clientY
    const worldPos = viewportRef.current?.screenToWorld(screenPos.x, screenPos.y);
    if (!worldPos) return;

    const targetPose = getTargetPose();
    const currentCameraZoom = viewportRef.current?.getZoom() || 1;
    const totalScale = (targetPose.k || 1) * currentCameraZoom;

    const smartZoom = smartZoomRef.current;
    const { width: loupeW, height: loupeH } = getLoupeScreenSize();
    const sourceWidthInImage = (loupeW / smartZoom) / totalScale;
    const sourceHeightInImage = (loupeH / smartZoom) / totalScale;

    // Zoom square is in screen/viewport pixels (staticOverlay is outside camera group).
    // Hide the helper rectangle when smart detect is off — we set size to 0 so
    // the SVG rect collapses and nothing is drawn on the map. SEGMENT_SNAP
    // detection doesn't use the loupe ROI at all, so no mask either.
    const _zoomSquareTarget = getEffectiveDetectionMode({
      enabledDrawingMode: enabledDrawingModeRef.current,
      smartDetectEnabled: smartDetectEnabledRef.current,
    });
    if (smartDetectEnabledRef.current && _zoomSquareTarget !== "SEGMENT_SNAP") {
      screenCursorRef.current?.setZoomSquareSize({ width: loupeW / smartZoom, height: loupeH / smartZoom });
    } else {
      screenCursorRef.current?.setZoomSquareSize({ width: 0, height: 0 });
    }

    const localPos = toLocalCoords(worldPos);

    // Same fallback as every other reader of these values: a camera change can
    // reach here while the baseMap is still loading (fresh editor instance),
    // and they are then undefined. Offset via its ref — it is a new object on
    // every render, so it can't be a dependency of this callback.
    const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const imageScale = baseMapImageScale || 1;

    const sourceROI = {
      x: (localPos.x - sourceWidthInImage / 2 - imageOffset.x) / imageScale,
      y: (localPos.y - sourceHeightInImage / 2 - imageOffset.y) / imageScale,
      width: sourceWidthInImage / imageScale,
      height: sourceHeightInImage / imageScale
    };

    // B. VISUEL : Positionner la loupe avec les coordonnées LOCALES (viewportPos)
    // car le composant SmartDetectLayer est rendu en 'absolute' dans cette Box
    if (smartDetectRef.current) {
      // Only run OpenCV analysis when the effective detection target is
      // RECTANGLE (STRIP / SEGMENT / SURFACE have their own pipelines).
      const detTarget = getEffectiveDetectionMode({
        enabledDrawingMode: enabledDrawingModeRef.current,
        smartDetectEnabled: smartDetectEnabledRef.current,
      });
      const runsOpenCV =
        detTarget === "RECTANGLE" ||
        enabledDrawingModeRef.current === "SMART_DETECT";
      const skipAnalysis = !runsOpenCV;
      smartDetectRef.current.update(viewportPos, sourceROI, { skipAnalysis });
    }

    lastSmartROI.current = { ...sourceROI, zoomFactor: smartZoom, totalScale };
  }, [toLocalCoords, getTargetPose, baseMapImageScale]);

  // Ref wrapper so the keyDown handler (registered once with [] deps) always
  // calls the latest closure — otherwise stale `baseMapImageScale` from the
  // first render would produce an incorrect ROI when P / M / F is pressed.
  const refreshSmartDetectZoomRef = useRef(() => { });
  refreshSmartDetectZoomRef.current = () => {
    const prev = lastSmartROI.current;
    if (!prev || !smartDetectRef.current) return;

    const newZoom = smartZoomRef.current;
    const { width: loupeWR, height: loupeHR } = getLoupeScreenSize();

    // Rebuild the ROI fresh from the current loupe size + zoom so both
    // zoom changes (P/M) and aspect-ratio changes (F) are handled.
    const imageScale = baseMapImageScaleRef.current || 1;
    const centerX = prev.x + prev.width / 2;
    const centerY = prev.y + prev.height / 2;
    const newWidth = (loupeWR / newZoom) / prev.totalScale / imageScale;
    const newHeight = (loupeHR / newZoom) / prev.totalScale / imageScale;

    const sourceROI = {
      x: centerX - newWidth / 2,
      y: centerY - newHeight / 2,
      width: newWidth,
      height: newHeight,
    };

    if (smartDetectEnabledRef.current) {
      screenCursorRef.current?.setZoomSquareSize({ width: loupeWR / newZoom, height: loupeHR / newZoom });
    } else {
      screenCursorRef.current?.setZoomSquareSize({ width: 0, height: 0 });
    }

    const viewportPos = lastMouseScreenPosRef.current?.viewportPos;
    if (viewportPos) {
      smartDetectRef.current.update(viewportPos, sourceROI, { skipAnalysis: false, forceAnalysis: true });
    }

    lastSmartROI.current = { ...sourceROI, zoomFactor: newZoom, totalScale: prev.totalScale };
  };
  const refreshSmartDetectZoom = (...args) => refreshSmartDetectZoomRef.current(...args);

  // Sync Redux loupe aspect → ref, and rebuild the ROI so the visual
  // updates immediately (card button click, F shortcut).
  useEffect(() => {
    loupeAspectRef.current = loupeAspectRedux;
    refreshSmartDetectZoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loupeAspectRedux]);

  // When smart detect is toggled, refresh the loupe ROI helper rectangle —
  // it must appear/disappear on the map without waiting for mouse movement.
  useEffect(() => {
    if (smartDetectEnabled) {
      refreshSmartDetectZoom();
    } else {
      screenCursorRef.current?.setZoomSquareSize({ width: 0, height: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smartDetectEnabled]);


  // Lasso selection
  function handleLassoSelection({ annotationIds: hitAnnotationIds, selectionBox, anchorPosition }) {
    // A generated annotation of a system instance stands for its source.
    const annotationIds = resolveSystemSelectionIds(hitAnnotationIds, annotations);
    const buildItem = (id) => {
      const ann = annotations.find((a) => a.id === id);
      return {
        id,
        nodeId: id,
        type: "NODE",
        nodeType: "ANNOTATION",
        annotationType: ann?.type,
        listingId: ann?.listingId,
        annotationTemplateId: ann?.annotationTemplateId,
        pointId: null,
        partId: null,
        partType: null,
      };
    };
    // Toggle the lasso hits against the current selection: annotations not yet
    // selected are added, those caught again are removed. Lets the user refine
    // a multi-selection by re-lassoing instead of starting from scratch.
    const hitSet = new Set(annotationIds);
    const kept = selectedItems.filter((i) => !hitSet.has(i.id));
    const added = annotationIds
      .filter((id) => !selectedItems.some((i) => i.id === id))
      .map(buildItem);
    const newItems = [...kept, ...added];
    dispatch(setSelectedItems(newItems));
    dispatch(setAnnotationsToolbarPosition(anchorPosition));
  }

  const { lassoRect, startLasso, updateLasso, endLasso } = useLassoSelection({
    annotations,
    viewportRef,
    toLocalCoords,
    onSelectionComplete: handleLassoSelection,
    meterByPx: baseMapMeterByPx,
  });

  // Point-level lasso when an annotation is already selected
  const getSelectedAnnotationPoints = useCallback(() => {
    if (!selectedNode?.nodeId) return [];
    const ann = annotations?.find((a) => a.id === selectedNode.nodeId);
    if (!ann) return [];
    return [
      ...(ann.points || []),
      ...(ann.cuts || []).flatMap((c) => c?.points || []),
      ...(ann.innerPoints || []),
      ...(ann.guideLines || []).flatMap((g) => g?.points || []),
      ...(ann.isoHeightLines || []).flatMap((l) => l?.points || []),
      ...(ann.profileLines || []).flatMap((l) => l?.points || []),
    ];
  }, [selectedNode?.nodeId, annotations]);

  const getSelectedAnnotationSegments = useCallback(() => {
    if (!selectedNode?.nodeId) return [];
    const ann = annotations?.find((a) => a.id === selectedNode.nodeId);
    if (!ann) return [];
    return getAnnotationLassoSegments(ann);
  }, [selectedNode?.nodeId, annotations]);

  const handlePointLassoSelection = useCallback(
    (pointIds, partIds) => {
      // Select BOTH the vertices and the segments the lasso catches, toggling
      // each against the current sub-selection (newly caught ones are added,
      // ones caught again are removed). The user then prunes points or segments
      // by shift+clicking / the panel to keep only what they want.
      const nextPointIds = toggleIds(selectedPointIds, pointIds || []);
      const nextPartIds = toggleIds(selectedPartIds, partIds || []);
      dispatch(setSelectedPointIds(nextPointIds));
      dispatch(setSelectedPartIds(nextPartIds));
      // Sync the single sub-selection slot with a representative of each kind so
      // the panels can branch (the combined panel reads the arrays directly).
      const firstPartId = nextPartIds[0] || null;
      const firstPartType = firstPartId
        ? firstPartId.includes("::CUT_SEG::")
          ? "CUT_SEG"
          : "SEG"
        : null;
      dispatch(
        setSubSelection({
          pointId: nextPointIds[0] || null,
          partId: firstPartId,
          partType: firstPartType,
        })
      );
    },
    [dispatch, selectedPointIds, selectedPartIds]
  );

  const {
    lassoRect: pointLassoRect,
    startLasso: startPointLasso,
    updateLasso: updatePointLasso,
    endLasso: endPointLasso,
  } = useLassoPointSelection({
    viewportRef,
    toLocalCoords,
    onSelectionComplete: handlePointLassoSelection,
    getSelectedAnnotationPoints,
    getSelectedAnnotationSegments,
  });

  const currentSnapRef = useRef(null); // Stocke le résultat du getBestSnap

  // Ortho snap angle offset ref (déclaré ici car consommé par usePointDrag ci-dessous)
  const orthoSnapAngleOffsetRef = useRef(orthoSnapAngleOffset);
  useEffect(() => {
    orthoSnapAngleOffsetRef.current = orthoSnapAngleOffset;
  }, [orthoSnapAngleOffset]);

  // Opening relations — used by the transient topology layer to reflow glued
  // openings in real time while a host vertex is dragged, and by usePointDrag
  // to hide their static render during the drag.
  const { rows: openingRelRows } = useAnnotationOpenings();

  // drag state — segment drag (EDIT mode: grab a segment of the selected
  // annotation; angle lock slides the endpoints along the adjacent edges)

  const segmentDragStateRef = useRef(null);
  const [segmentDragState, setSegmentDragState] = useState(null);

  // Post-commit freeze for the segment drag: the transient ghost stays until
  // the resolved annotations reflect the committed positions (same rule as
  // the vertex drag in usePointDrag) — a fixed delay lets the static node
  // flash the OLD geometry on large scopes where the post-write resolve is
  // slower. { annotationId, movesById, timeoutId } (timeout = safety net).
  const segmentFreezeRef = useRef(null);
  const releaseSegmentFreeze = () => {
    const f = segmentFreezeRef.current;
    if (!f) return;
    clearTimeout(f.timeoutId);
    segmentFreezeRef.current = null;
    setSegmentDragState(null);
    setHiddenAnnotationIds([]);
  };
  useEffect(() => {
    const f = segmentFreezeRef.current;
    if (!f) return;
    const ann = annotations?.find((a) => a.id === f.annotationId);
    const eps = 0.75; // px
    const byId = new Map((ann?.points ?? []).map((p) => [p?.id, p]));
    // Layout-line drag: the moved points are the line's own refs.
    (ann?.layoutLines ?? []).forEach((l) =>
      (l?.points ?? []).forEach((g) => byId.set(g?.pointId ?? g?.id, g))
    );
    const converged =
      !ann ||
      Object.entries(f.movesById).every(([pointId, pos]) => {
        const p = byId.get(pointId);
        return (
          p && Math.abs(p.x - pos.x) < eps && Math.abs(p.y - pos.y) < eps
        );
      });
    if (converged) releaseSegmentFreeze();
  }, [annotations]);

  // Sample bars of a layout line dragged along it: the live position stays
  // in layoutLineSampleDragStore after the commit, until the resolved
  // annotation carries it (same no-flash rule as the segment drag).
  // { annotationId, lineIndex, samplePosition, timeoutId }
  const layoutSampleFreezeRef = useRef(null);
  const releaseLayoutSampleFreeze = () => {
    const f = layoutSampleFreezeRef.current;
    if (!f) return;
    clearTimeout(f.timeoutId);
    layoutSampleFreezeRef.current = null;
    setLayoutLineSampleDrag(null);
  };
  useEffect(() => {
    const f = layoutSampleFreezeRef.current;
    if (!f) return;
    const ann = annotations?.find((a) => a.id === f.annotationId);
    const stored = ann?.layoutLines?.[f.lineIndex]?.samplePosition;
    if (!ann || stored === f.samplePosition) releaseLayoutSampleFreeze();
  }, [annotations]);
  useEffect(() => () => releaseLayoutSampleFreeze(), []);

  // Start data of a sample bars drag: the bars of the line (px, annotation
  // space), the bar under the cursor and the current first sample bar.
  // null when the line has fewer than 3 bars (nowhere to slide).
  const getLayoutSampleDragStart = (annotationId, lineIndex, localPos) => {
    const ann = annotations?.find((a) => a.id === annotationId);
    const rawLine = ann?.layoutLines?.[lineIndex];
    if (!rawLine) return null;
    const line = { ...LAYOUT_LINE_DEFAULTS, ...rawLine };
    const { outerRing, cutRings } = getLayoutLineRingsPx(ann);
    const { bars } = computeLayoutLineBars({
      linePoints: line.points,
      outerRing,
      cutRings,
      meterByPx: baseMapMeterByPx,
      densityMode: line.densityMode,
      densityValue: line.densityValue,
      layoutAlign: line.layoutAlign,
      coverWholeSurface: line.coverWholeSurface,
    });
    if (!bars || bars.length < 3) return null;
    const startBarIndex = getClosestLayoutLineBarIndex(bars, localPos);
    if (startBarIndex < 0) return null;
    return {
      bars,
      startBarIndex,
      startSampleStart: getLayoutLineSampleStart(
        bars.length,
        line.samplePosition
      ),
    };
  };

  // Angle-locked vertex drag: the two neighbours of the dragged vertex slide
  // along their other edge so every joint angle is preserved. Returns null
  // when the context does not apply (lock off, not EDIT / no-mode, vertex not
  // on the selected annotation's main contour) — callers fall back to the
  // regular single-point behaviour.
  const getAngleLockedVertexMoves = (pointId, targetPos) => {
    if (!anglesLocked || (interactionMode !== "EDIT" && !isNoMode)) return null;
    if (!pointId || !targetPos) return null;
    const ann = annotations?.find((a) => a.id === selectedNode?.nodeId);
    if (!ann || !["POLYLINE", "POLYGON", "STRIP", "LINEAR_LAYOUT", "BASE_MAP_LINK"].includes(ann.type))
      return null;
    const idx = ann.points?.findIndex((p) => p?.id === pointId);
    if (idx == null || idx < 0) return null;
    const closed = ann.closeLine || ann.type === "POLYGON";
    const moves = computeVertexDragMoves({
      points: ann.points,
      closed,
      pointIndex: idx,
      targetPos,
      anglesLocked: true,
    });
    if (moves.length <= 1) return null;
    const byId = {};
    const list = [];
    for (const m of moves) {
      const id = ann.points[m.index]?.id;
      if (!id) continue;
      byId[id] = { x: m.x, y: m.y };
      list.push({ pointId: id, x: m.x, y: m.y });
    }
    if (list.length <= 1) return null;
    return { annotation: ann, movesById: byId, moves: list };
  };

  // Route the vertex-drag commit: with the angle lock active the neighbours
  // move too, so the commit becomes a multi-point write; otherwise keep the
  // regular single-point path (which also owns the cut→contour reflow).
  const handlePointMoveCommitRouted = (pointId, newPos) => {
    const locked = getAngleLockedVertexMoves(pointId, newPos);
    if (locked && onPointsMoveCommit) {
      onPointsMoveCommit(locked.annotation, locked.moves);
      return;
    }
    onPointMoveCommit?.(pointId, newPos);
  };

  // Dragging a SHARED vertex of the SELECTED annotation goes through the fork
  // path (duplicateAndMovePoint mints a fresh id so shared neighbours keep the
  // original point); an exclusive vertex takes the plain move commit instead.
  // The angle lock composes with the fork: the dragged point keeps the fork
  // semantics, and the two contour neighbours slide IN PLACE (they keep their
  // ids — same junction semantics as the segment-length editor).
  const handleDuplicateAndMoveRouted = ({ originalPointId, annotationId, newPos }) => {
    onPointDuplicateAndMoveCommit?.({ originalPointId, annotationId, newPos });
    const locked = getAngleLockedVertexMoves(originalPointId, newPos);
    if (locked && onPointsMoveCommit) {
      const neighbourMoves = locked.moves.filter(
        (m) => m.pointId !== originalPointId
      );
      if (neighbourMoves.length)
        onPointsMoveCommit(locked.annotation, neighbourMoves);
    }
  };

  // drag state — point drag (extracted to usePointDrag)

  const {
    dragState,
    dragStateRef,
    virtualInsertion,
    pointInsertedAt,
    handleVertexOrProjectionMouseDown,
    handlePointDragMove,
    handlePointDragEnd,
  } = usePointDrag({
    annotations,
    selectedNode,
    selectedAnnotationRef,
    selectedAnnotationIdsRef,
    toLocalCoords,
    permissions,
    setHiddenAnnotationIds,
    openingRels: openingRelRows,
    onPointMoveCommit: handlePointMoveCommitRouted,
    onPointSnapReplace,
    onPointDuplicateAndMoveCommit: handleDuplicateAndMoveRouted,
    onMultiVertexMoveCommit,
    onSegmentSplit,
    onToggleAnnotationPointType,
    onProjectionSnapInsert,
    currentSnapRef,
    viewportRef,
    orthoSnapAngleOffsetRef,
    dispatch,
  });

  // Pulse animation when a point is inserted via click on snap helper
  useEffect(() => {
    if (pointInsertedAt) {
      const pose = getTargetPose();
      const worldX = pointInsertedAt.x * pose.k + pose.x;
      const worldY = pointInsertedAt.y * pose.k + pose.y;
      const screenPos = viewportRef.current?.worldToViewport(worldX, worldY);
      if (screenPos) {
        snappingLayerRef.current?.triggerPulse(screenPos.x, screenPos.y);
      }
    }
  }, [pointInsertedAt]);

  // drag state — annotation drag (extracted to useAnnotationDrag)

  const {
    dragAnnotationState,
    dragAnnotationStateRef,
    initAnnotationDrag,
    handleAnnotationDragMove,
    handleAnnotationDragEnd,
  } = useAnnotationDrag({
    annotations,
    permissions,
    toLocalCoords,
    viewportRef,
    pendingMovesRef,
    setPendingMovesVersion,
    commitPendingRef,
    onAnnotationMoveCommit,
  });

  // drag state — basemap drag (extracted to useBaseMapDrag)

  const {
    dragBaseMapState,
    initBaseMapDrag,
    handleBaseMapDragMove,
    handleBaseMapDragEnd,
  } = useBaseMapDrag({
    basePose,
    baseMapImageSize,
    bgPose,
    onBaseMapPoseChange,
    onBaseMapPoseCommit,
    viewportRef,
  });

  // drag state — version drag (extracted to useVersionDrag)

  const {
    versionDragState,
    versionTransformOverride,
    initVersionDrag,
    handleVersionDragMove,
    handleVersionDragEnd,
  } = useVersionDrag({
    basePose,
    viewportRef,
  });

  // drag state — calibration targets

  const calibrationBaseMap = useMainBaseMap();
  const {
    calibrationDragState,
    initCalibrationDrag,
    handleCalibrationDragMove,
    handleCalibrationDragEnd,
  } = useCalibrationDrag({
    basePose,
    viewportRef,
    baseMap: calibrationBaseMap,
  });

  // drag state — legend drag (extracted to useLegendDrag)

  const {
    dragLegendState,
    initLegendDrag,
    handleLegendDragMove,
    handleLegendDragEnd,
  } = useLegendDrag({
    bgPose,
    legendFormat,
    onLegendFormatChange,
    viewportRef,
  });

  const [dragTextState, setDragTextState] = useState(null);
  // { active: true, handleType: 'MOVE'|'SE'..., startMouseScreen: {x,y}, startText }

  // Split flash effect — transient circle at the split point
  const [splitFlashPoint, setSplitFlashPoint] = useState(null);
  useEffect(() => {
    if (!splitFlashPoint) return;
    const timer = setTimeout(() => setSplitFlashPoint(null), 600);
    return () => clearTimeout(timer);
  }, [splitFlashPoint]);

  // virtual insertion — now managed by usePointDrag (see above)

  // is closing
  const isClosingRef = useRef(false);

  // handleHoverFirstPoint / handleLeaveFirstPoint — replaced by screen-distance
  // check in handleWorldMouseMove (section F. CLOSING DETECTION)


  // syncRef

  const isActiveViewerRef = useRef(isActiveViewer);
  useEffect(() => {
    isActiveViewerRef.current = isActiveViewer;
  }, [isActiveViewer]);

  // A drawing with placed points owns Ctrl+Z (the keydown handler pops the
  // last point): the global db undo stays out until the draft is empty.
  useEffect(
    () =>
      registerUndoBlocker(
        () =>
          isActiveViewerRef.current &&
          Boolean(enabledDrawingModeRef.current) &&
          (drawingPointsRef.current?.length ?? 0) > 0
      ),
    []
  );

  // mesh editing is active → the Delete/Backspace handler must not delete the
  // parent annotation (MeshEditor handles removing the selected cut line).
  const meshEditing = useSelector((s) => s.mesh.editing);
  const meshEditingRef = useRef(meshEditing);
  useEffect(() => {
    meshEditingRef.current = meshEditing;
  }, [meshEditing]);

  const enabledDrawingModeRef = useRef(enabledDrawingMode);
  useEffect(() => {
    enabledDrawingModeRef.current = enabledDrawingMode;
  }, [enabledDrawingMode]);

  // Image-mode flags (read inside event handlers via refs so we don't
  // re-bind handlers on every redux change). Derived flag: also true in the
  // POV viewer, which forces the capture framing on (no editing there).
  const imageModeEnabled = useSelector(selectCaptureFramingActive);
  const imageModeEnabledRef = useRef(imageModeEnabled);
  useEffect(() => {
    imageModeEnabledRef.current = imageModeEnabled;
  }, [imageModeEnabled]);

  // --- Altimetry under the cursor (CursorAltitudeBadge) ---
  // Everything the per-move update needs is kept in refs: the flag, the
  // badge, an index of the annotations (by id) and the base map (altitude,
  // scan height map of a scan base map). The badge is driven imperatively
  // from handleWorldMouseMove — no React state per pointer move.
  const cursorAltitudeEnabled = useSelector(
    (s) => s.mapEditor.cursorAltitudeEnabled
  );
  const cursorAltitudeEnabledRef = useRef(cursorAltitudeEnabled);
  useEffect(() => {
    cursorAltitudeEnabledRef.current = cursorAltitudeEnabled;
  }, [cursorAltitudeEnabled]);
  const cursorAltitudeBadgeRef = useRef(null);
  // Length of the segment being drawn, next to the cursor (imperative, see
  // updateSegmentLengthMetrics)
  const segmentLengthBadgeRef = useRef(null);
  // Rectangle preview: X / Y side-length badges (imperative, see
  // handleRectanglePreview). The raw typed buffers are mirrored in a ref:
  // the badge text is written from the mouse-move path. Assigned during
  // render (not in an effect): the preview re-trigger effect on typed X / Y
  // is declared earlier, so an effect-based sync would run after it and the
  // badge would lag one keystroke behind.
  const rectDimBadgeRefs = useRef([]);
  const rectDimBadgesShownRef = useRef(false);
  const rectBuffersRef = useRef({ x: "", y: "" });
  rectBuffersRef.current = { x: rectXBuffer, y: rectYBuffer };
  const cursorAltitudeIndex = useMemo(() => {
    const byId = new Map();
    (annotations || []).forEach((a) => {
      if (!a?.id) return;
      byId.set(a.id, a);
    });
    return { byId };
  }, [annotations]);
  const cursorAltitudeIndexRef = useRef(cursorAltitudeIndex);
  cursorAltitudeIndexRef.current = cursorAltitudeIndex;

  const imageModeLegendSelected = useSelector(
    (s) => s.mapEditor.imageModeLegendSelected
  );
  const imageModeLegendSelectedRef = useRef(imageModeLegendSelected);
  useEffect(() => {
    imageModeLegendSelectedRef.current = imageModeLegendSelected;
  }, [imageModeLegendSelected]);

  const pasteClipboardRef = useRef(pasteClipboard);
  // Paste of ONE point: the ScreenCursor crosshair is shown, in the colour of
  // the point, to aim where it lands (the ghost is its real size).
  const pastedPointAnnotation =
    pasteClipboard?.items?.length === 1 &&
    pasteClipboard.items[0].annotation?.type === "POINT"
      ? pasteClipboard.items[0].annotation
      : null;
  useEffect(() => {
    pasteClipboardRef.current = pasteClipboard;
  }, [pasteClipboard]);

  const pasteTransformRef = useRef(pasteTransform);
  const pasteSegmentOptionsRef = useRef(pasteSegmentOptions);
  pasteSegmentOptionsRef.current = pasteSegmentOptions;
  useEffect(() => {
    pasteTransformRef.current = pasteTransform;
  }, [pasteTransform]);

  const pasteDetectionModeRef = useRef(pasteDetectionMode);
  useEffect(() => {
    pasteDetectionModeRef.current = pasteDetectionMode;
  }, [pasteDetectionMode]);

  // Refs mirroring values needed inside the once-bound keydown / mousemove
  // closures (the keydown effect has [] deps).
  const sourceImageElRef = useRef(null);
  const calibrationBaseMapRef = useRef(null);
  const activeLayerIdRef = useRef(activeLayerId);
  useEffect(() => {
    activeLayerIdRef.current = activeLayerId;
  }, [activeLayerId]);
  const hiddenLayerIdsRef = useRef(hiddenLayerIds);
  useEffect(() => {
    hiddenLayerIdsRef.current = hiddenLayerIds;
  }, [hiddenLayerIds]);
  const showAnnotationsWithoutLayerRef = useRef(showAnnotationsWithoutLayer);
  useEffect(() => {
    showAnnotationsWithoutLayerRef.current = showAnnotationsWithoutLayer;
  }, [showAnnotationsWithoutLayer]);

  const createAnnotationsFromDetectedMatches =
    useCreateAnnotationsFromDetectedMatches();
  const createAnnotationsFromDetectedMatchesRef = useRef(
    createAnnotationsFromDetectedMatches,
  );
  useEffect(() => {
    createAnnotationsFromDetectedMatchesRef.current =
      createAnnotationsFromDetectedMatches;
  }, [createAnnotationsFromDetectedMatches]);

  // Build the reference patch once per clipboard (transform-independent —
  // rotation/flip only affect placed geometry, not the template).
  const computePatternPatch = useCallback(() => {
    const clipboard = pasteClipboardRef.current;
    const sImg = sourceImageElRef.current;
    if (!clipboard || !sImg) return null;
    const cached = patternPatchRef.current;
    if (cached && cached.clipboard === clipboard && cached.image === sImg &&
      cached.scale === baseMapImageScaleRef.current && cached.offset === baseMapImageOffsetRef.current) return cached.patch;
    const patch = extractAnnotationImagePatch({
      clipboard,
      sourceImageEl: sImg,
      imageScale: baseMapImageScaleRef.current || 1,
      imageOffset: baseMapImageOffsetRef.current || { x: 0, y: 0 },
    });
    patternPatchRef.current = { clipboard, patch, image: sImg,
      scale: baseMapImageScaleRef.current, offset: baseMapImageOffsetRef.current };
    return patch;
  }, []);

  // Full source-image ImageData — built lazily & cached so the very first
  // GLOBAL scan (synchronous keypress) doesn't race the warm-up effect.
  const ensureFullImageData = useCallback(() => {
    const sImg = sourceImageElRef.current;
    if (pasteDetectImageDataRef.current && pasteDetectSourceImageRef.current === sImg) return pasteDetectImageDataRef.current;
    if (!sImg) return null;
    try {
      const w = sImg.naturalWidth || sImg.width;
      const h = sImg.naturalHeight || sImg.height;
      if (!w || !h) return null;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(sImg, 0, 0);
      pasteDetectImageDataRef.current = ctx.getImageData(0, 0, w, h);
      pasteDetectSourceImageRef.current = sImg;
      return pasteDetectImageDataRef.current;
    } catch (err) {
      console.error("[patternDetection] failed to build ImageData:", err);
      return null;
    }
  }, []);

  // Visible annotations act as a "screen": rasterize them into an
  // exclusion mask so detection skips already-covered areas. Built lazily
  // & cached (like ensureFullImageData) so the very first GLOBAL scan —
  // triggered synchronously on the "A" keypress, before any setTimeout
  // warm-up fires — already runs with the mask. POINT / MARKER copies are
  // masked as a disc sized to the copied motif's patch.
  const ensureExclusionMask = useCallback(() => {
    if (patternExclusionMaskRef.current) return patternExclusionMaskRef.current;
    const clipboard = pasteClipboardRef.current;
    const sImg = sourceImageElRef.current;
    if (!clipboard || !sImg) return null;
    try {
      const w = sImg.naturalWidth || sImg.width;
      const h = sImg.naturalHeight || sImg.height;
      if (!w || !h) return null;
      const patch = computePatternPatch();
      const pointRadiusImgPx = patch?.patternData
        ? Math.max(patch.patternData.width, patch.patternData.height) / 2
        : 0;
      patternExclusionMaskRef.current = buildExclusionMask(
        [...(annotationsRef.current || []), ...recentPasteAnnotationsRef.current.values()]
          .filter((ann) => ann.baseMapId === calibrationBaseMapRef.current?.id),
        { width: w, height: h },
        baseMapImageScaleRef.current || 1,
        baseMapImageOffsetRef.current || { x: 0, y: 0 },
        meterByPxRef.current ?? 0,
        {
          pointRadiusImgPx,
        },
      );
      return patternExclusionMaskRef.current;
    } catch (err) {
      console.error("[patternDetection] failed to build exclusion mask:", err);
      return null;
    }
  }, [computePatternPatch]);

  // Invalidate the mask whenever the annotations change
  // (annotationsUpdatedAt fires after every bulk commit — each validated
  // copy progressively masks the image) or the clipboard / sub-mode
  // changes, then pre-warm it off the keypress path. A scan racing the
  // warm-up rebuilds synchronously via ensureExclusionMask().
  useEffect(() => {
    patternExclusionMaskRef.current = null;
    if (
      pasteClipboard?.items?.length !== 1 ||
      !pasteDetectionMode ||
      !sourceImageEl
    ) {
      return;
    }
    const id = setTimeout(() => ensureExclusionMask(), 0);
    return () => clearTimeout(id);
  }, [
    pasteClipboard,
    pasteDetectionMode,
    sourceImageEl,
    annotationsUpdatedAt,
    ensureExclusionMask,
  ]);

  const lastPasteLocalPosRef = useRef(null);
  const patternRequestRef = useRef(0);
  const pasteDetectionCommitPendingRef = useRef(false);

  const runPatternDetect = useCallback(
    async ({ mode, cursorImgPx }) => {
      const clipboard = pasteClipboardRef.current;
      if (
        !clipboard ||
        pasteDetectionModeRef.current !== mode ||
        pasteDetectionCommitPendingRef.current
      )
        return;
      const requestId = ++patternRequestRef.current;
      const transform = pasteTransformRef.current;
      const sourceImage = sourceImageElRef.current;
      const fullImageData = ensureFullImageData();
      if (!fullImageData) return;
      const imageScale = baseMapImageScaleRef.current || 1;
      const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
      const exclusionMask = ensureExclusionMask();
      let result = null;
      let wallReferenceSupported = false;

      try {
        if (mode === "HOVER") {
          if (!cursorImgPx) return;
          // Learn the actual wall footprint before extracting a rigid patch:
          // an axis-aligned two-point annotation has a zero-area point bbox.
          result = detectWallHoverCandidate({
            clipboard,
            imageData: fullImageData,
            cursorImgPx,
            exclusionMask,
            imageScale,
            imageOffset,
            meterByPx: meterByPxRef.current ?? 0,
            smartZoom: smartZoomRef.current || 1,
            pasteTransform: transform,
            baseMapId: calibrationBaseMapRef.current?.id,
          });
          wallReferenceSupported = result !== null;
        }

        if (result === null) {
          const patch = computePatternPatch();
          if (patch?.patternData) {
            const patternData = transformImageData(
              patch.patternData,
              transform,
            );
            const side =
              (2 * Math.max(patternData.width, patternData.height)) /
              (smartZoomRef.current || 1);
            result = await runPatternDetection({
              patternData,
              fullImageData,
              window:
                mode === "HOVER"
                  ? {
                      x: cursorImgPx.x - side / 2,
                      y: cursorImgPx.y - side / 2,
                      width: side,
                      height: side,
                    }
                  : null,
              clipboard,
              pasteTransform: transform,
              imageScale,
              imageOffset,
              sourceImgBox: patch.bboxImgPx,
              exclusionMask,
              maskWidth: fullImageData.width,
              maskHeight: fullImageData.height,
            });
          }
        }
        if (
          mode === "HOVER" &&
          !wallReferenceSupported &&
          !result?.matches?.length &&
          isPasteAdjustEligible(clipboard)
        ) {
          const match = adjustPasteCandidate({
            clipboard,
            pasteTransform: transform,
            cursorRef: {
              x: cursorImgPx.x * imageScale + imageOffset.x,
              y: cursorImgPx.y * imageScale + imageOffset.y,
            },
            imageData: fullImageData,
            exclusionMask,
            imageScale,
            imageOffset,
            meterByPx: meterByPxRef.current ?? 0,
            smartZoom: smartZoomRef.current || 1,
            sourceBboxImgPx: computePatternPatch()?.bboxImgPx ?? null,
          });
          if (match) result = { matches: [match] };
        }
      } catch (err) {
        console.warn("[patternDetection] failed", err);
      }

      // An older asynchronous patch match must never replace a newer hover,
      // a rotated candidate, or a detection already validated with Space.
      if (
        patternRequestRef.current !== requestId ||
        pasteClipboardRef.current !== clipboard ||
        pasteTransformRef.current !== transform ||
        sourceImageElRef.current !== sourceImage ||
        pasteDetectionModeRef.current !== mode
      )
        return;
      const matches = result?.matches || [];
      detectedPatternMatchesRef.current = matches.length
        ? { matches, clipboard }
        : null;
      transientDetectedPatternRef.current?.updateMatches(matches);
      syncSmartDetectionPresent();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [computePatternPatch, ensureFullImageData, ensureExclusionMask],
  );

  const runPatternDetectHover = useMemo(
    () =>
      throttle((cursorImgPx) => {
        runPatternDetect({ mode: "HOVER", cursorImgPx });
      }, 250),
    [runPatternDetect],
  );

  const clearPatternDetection = useCallback(() => {
    patternRequestRef.current++;
    detectedPatternMatchesRef.current = null;
    patternPatchRef.current = null;
    transientDetectedPatternRef.current?.clear();
    syncSmartDetectionPresent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sourceImageElRef.current = sourceImageEl;
  }, [sourceImageEl]);
  useEffect(() => {
    calibrationBaseMapRef.current = calibrationBaseMap;
  }, [calibrationBaseMap]);

  // Panel and keyboard share one local mode, recomputed on rotation/flip.
  useEffect(() => {
    clearPatternDetection();
    if (pasteClipboard?.items?.length !== 1) return;
    if (pasteDetectionMode === "GLOBAL") {
      runPatternDetect({ mode: "GLOBAL" });
    } else if (pasteDetectionMode === "HOVER" && lastPasteLocalPosRef.current) {
      const scale = baseMapImageScaleRef.current || 1;
      const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
      const p = lastPasteLocalPosRef.current;
      runPatternDetect({
        mode: "HOVER",
        cursorImgPx: {
          x: (p.x - offset.x) / scale,
          y: (p.y - offset.y) / scale,
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pasteClipboard, pasteDetectionMode, pasteTransform]);

  const selectedAnnotationForCopyRef = useRef(null);
  const selectedAnnotationsForCopyRef = useRef([]);

  const newAnnotationRef = useRef(newAnnotation);
  // RECTANGLE annotation, 2-click tool: the corner opposite to the first
  // click, given the cursor — dimensions locked by the template (or typed)
  // keep their length, the sides follow the placement rotation. Same maths as
  // the live preview (DrawingLayer).
  const getRectangleSecondCorner = (firstPoint, cursorPos) =>
    getRectangleFromTwoPoints({
      p1: firstPoint,
      p2: cursorPos,
      rotation: getRectanglePlacementRotation(
        orthoSnapAngleOffsetRef.current,
        rectanglePlacementRotationRef?.current
      ),
      ...getRectangleDraftConstraints({
        newAnnotation: newAnnotationRef.current,
        meterByPx: meterByPxRef.current,
        metrics: rectMetricsRef.current,
        // « Texturer une zone »: the drawn rectangle is the zone, only its
        // typed X / Y constrain it (the padlocks size the rectangles).
        ignoreLocks: enabledDrawingModeRef.current === RECTANGLE_FILL_ZONE_MODE,
      }),
    }).corners[2];
  useEffect(() => {
    newAnnotationRef.current = newAnnotation;
  }, [newAnnotation]);

  // --- OPENING_SEGMENT placement state ---
  const openingSegmentStateRef = useRef(null); // last computed placement
  const openingLastCursorRef = useRef(null); // last cursor (image space)
  const openingAnchorEndRef = useRef("start"); // S key: which endpoint the mouse holds
  const openingFreeAngleRef = useRef(0); // R key: free-mode orientation, degrees
  const openingPreviewLayerRef = useRef(null);
  // Re-assigned each render so the once-bound keydown closure always runs the
  // preview computation with fresh scope (annotations, camera pose...).
  const updateOpeningPreviewRef = useRef(null);
  updateOpeningPreviewRef.current = (cursorLocal) => {
    const mbp = meterByPxRef.current;
    const na = newAnnotationRef.current;
    const widthM = Number(na?.width);
    if (!cursorLocal || !(mbp > 0) || !(widthM > 0)) {
      openingSegmentStateRef.current = null;
      openingPreviewLayerRef.current?.clear();
      snappingLayerRef.current?.update(null);
      return;
    }

    const scale = getTargetScale() * (viewportRef.current?.getZoom() || 1);
    const openingLengthPx = widthM / mbp;
    const anns = annotationsRef.current || [];

    const placement = computeOpeningSegmentPlacement({
      cursorPx: cursorLocal,
      annotations: anns,
      openingLengthPx,
      hoverThresholdPx: OPENING_HOVER_THRESHOLD_M / mbp,
      vertexSnapPx: SNAP_THRESHOLD_ABSOLUTE / scale,
      anchorEnd: openingAnchorEndRef.current,
      meterByPx: mbp, // STRIP hosts glue on their median line (band width / 2)
    });

    let state;
    if (placement) {
      state = { ...placement, free: false };
    } else {
      // Free placement: fixed-length segment, held endpoint under the cursor,
      // orientation controlled by the R key (45° steps).
      const theta = (openingFreeAngleRef.current * Math.PI) / 180;
      const dx = Math.cos(theta) * openingLengthPx;
      const dy = Math.sin(theta) * openingLengthPx;
      const holdEnd = openingAnchorEndRef.current === "end";
      const p1 = holdEnd
        ? { x: cursorLocal.x - dx, y: cursorLocal.y - dy }
        : { x: cursorLocal.x, y: cursorLocal.y };
      const p2 = holdEnd
        ? { x: cursorLocal.x, y: cursorLocal.y }
        : { x: cursorLocal.x + dx, y: cursorLocal.y + dy };
      state = { p1, p2, free: true, fits: true, snapped: null };
    }

    // Band thickness: the hovered host wall's (what the commit persists —
    // getOpeningStrokeFromHost), else the template's.
    const hostStroke = placement
      ? getOpeningStrokeFromHost(
          anns.find((a) => a.id === placement.hostAnnotationId),
          mbp
        )
      : null;
    const strokeWidth = Number(hostStroke?.strokeWidth ?? na?.strokeWidth) || 0;
    const strokeWidthUnit = hostStroke?.strokeWidthUnit ?? na?.strokeWidthUnit;
    const bandWidthPx =
      strokeWidthUnit === "CM" ? (strokeWidth * 0.01) / mbp : strokeWidth;

    openingSegmentStateRef.current = state;
    openingPreviewLayerRef.current?.update({
      ...state,
      bandWidthPx,
      strokeColor: na?.strokeColor,
      strokeOpacity: na?.strokeOpacity,
    });

    // Snap marker on the magnetized endpoint (screen coords).
    if (state.snapped) {
      const pose = getTargetPose();
      const worldX = state.snapped.x * pose.k + pose.x;
      const worldY = state.snapped.y * pose.k + pose.y;
      const screenSnap = viewportRef.current?.worldToViewport(worldX, worldY);
      if (screenSnap) {
        snappingLayerRef.current?.update({ ...screenSnap, type: "VERTEX" });
      }
    } else {
      snappingLayerRef.current?.update(null);
    }
  };

  // Reset the opening-placement state when leaving the OPENING_SEGMENT mode.
  useEffect(() => {
    if (enabledDrawingMode !== "OPENING_SEGMENT") {
      openingSegmentStateRef.current = null;
      openingLastCursorRef.current = null;
      openingAnchorEndRef.current = "start";
      openingFreeAngleRef.current = 0;
      openingPreviewLayerRef.current?.clear();
    }
  }, [enabledDrawingMode]);

  const mapEditorModeRef = useRef(mapEditorMode);
  useEffect(() => {
    mapEditorModeRef.current = mapEditorMode;
  }, [mapEditorMode]);

  const anchorSourceAnnotationIdRef = useRef(anchorSourceAnnotationId);
  useEffect(() => {
    anchorSourceAnnotationIdRef.current = anchorSourceAnnotationId;
  }, [anchorSourceAnnotationId]);

  const subtractSourceAnnotationIdRef = useRef(subtractSourceAnnotationId);
  useEffect(() => {
    subtractSourceAnnotationIdRef.current = subtractSourceAnnotationId;
  }, [subtractSourceAnnotationId]);

  const subtractTargetAnnotationIdRef = useRef(subtractTargetAnnotationId);
  useEffect(() => {
    subtractTargetAnnotationIdRef.current = subtractTargetAnnotationId;
  }, [subtractTargetAnnotationId]);

  const sweepProfileAnnotationIdRef = useRef(sweepProfileAnnotationId);
  useEffect(() => {
    sweepProfileAnnotationIdRef.current = sweepProfileAnnotationId;
  }, [sweepProfileAnnotationId]);

  const linkingBusinessObjectIdRef = useRef(linkingBusinessObjectId);
  useEffect(() => {
    linkingBusinessObjectIdRef.current = linkingBusinessObjectId;
  }, [linkingBusinessObjectId]);

  const linkingWorkPackageIdRef = useRef(linkingWorkPackageId);
  useEffect(() => {
    linkingWorkPackageIdRef.current = linkingWorkPackageId;
  }, [linkingWorkPackageId]);

  const stripDetectionOrientationRef = useRef(stripDetectionOrientation);
  useEffect(() => {
    stripDetectionOrientationRef.current = stripDetectionOrientation;
  }, [stripDetectionOrientation]);
  const stripDetectionMultipleRef = useRef(stripDetectionMultiple);
  useEffect(() => {
    stripDetectionMultipleRef.current = stripDetectionMultiple;
  }, [stripDetectionMultiple]);

  const smartDetectEnabledRef = useRef(smartDetectEnabled);
  useEffect(() => {
    smartDetectEnabledRef.current = smartDetectEnabled;
  }, [smartDetectEnabled]);

  const smartDetectModeRef = useRef(smartDetectMode);
  useEffect(() => {
    smartDetectModeRef.current = smartDetectMode;
  }, [smartDetectMode]);

  const globalDetectionRunningRef = useRef(globalDetectionRunning);
  useEffect(() => {
    globalDetectionRunningRef.current = globalDetectionRunning;
  }, [globalDetectionRunning]);

  // AbortController for the in-flight global-detection mock run. Created on
  // A press, aborted on Escape, cleared after resolve / abort.
  const globalDetectionAbortRef = useRef(null);

  const autoOffsetsOnCommitRef = useRef(autoOffsetsOnCommit);
  useEffect(() => {
    autoOffsetsOnCommitRef.current = autoOffsetsOnCommit;
  }, [autoOffsetsOnCommit]);

  const templateBrushDuplicateTargetRef = useRef(templateBrushDuplicateTarget);
  useEffect(() => {
    templateBrushDuplicateTargetRef.current = templateBrushDuplicateTarget;
  }, [templateBrushDuplicateTarget]);

  const onCommitDrawingRef = useRef(onCommitDrawing);
  useEffect(() => {
    onCommitDrawingRef.current = onCommitDrawing;
  }, [onCommitDrawing]);

  const onCommitGuideLineRef = useRef(onCommitGuideLine);
  useEffect(() => {
    onCommitGuideLineRef.current = onCommitGuideLine;
  }, [onCommitGuideLine]);

  const onCommitInnerLineRef = useRef(onCommitInnerLine);
  useEffect(() => {
    onCommitInnerLineRef.current = onCommitInnerLine;
  }, [onCommitInnerLine]);
  const onCommitIsoHeightLineRef = useRef(onCommitIsoHeightLine);
  useEffect(() => {
    onCommitIsoHeightLineRef.current = onCommitIsoHeightLine;
  }, [onCommitIsoHeightLine]);

  const onCommitProfileLineRef = useRef(onCommitProfileLine);
  useEffect(() => {
    onCommitProfileLineRef.current = onCommitProfileLine;
  }, [onCommitProfileLine]);

  const onCommitLayoutLineRef = useRef(onCommitLayoutLine);
  useEffect(() => {
    onCommitLayoutLineRef.current = onCommitLayoutLine;
  }, [onCommitLayoutLine]);

  const onCommitRampRef = useRef(onCommitRamp);
  useEffect(() => {
    onCommitRampRef.current = onCommitRamp;
  }, [onCommitRamp]);

  const onCommitSimilarStripsRef = useRef(onCommitSimilarStrips);
  useEffect(() => {
    onCommitSimilarStripsRef.current = onCommitSimilarStrips;
  }, [onCommitSimilarStrips]);

  const onCommitDetectedFeaturesRef = useRef(onCommitDetectedFeatures);
  useEffect(() => {
    onCommitDetectedFeaturesRef.current = onCommitDetectedFeatures;
  }, [onCommitDetectedFeatures]);

  const onCommitLocalizedRepairRef = useRef(onCommitLocalizedRepair);
  useEffect(() => {
    onCommitLocalizedRepairRef.current = onCommitLocalizedRepair;
  }, [onCommitLocalizedRepair]);

  // « Pinceau » armed in 2D (MESH_BRUSH): convert / duplicate the clicked
  // annotation (useTemplateBrushClick, wired by MainMapEditorV3).
  // ... or, with the « Partie » target, paint the hovered zone / segment of
  // a polygon (useHostPartBrushClick, Features/hostParts).
  const onHostPartBrushClickRef = useRef(onHostPartBrushClick);
  useEffect(() => {
    onHostPartBrushClickRef.current = onHostPartBrushClick;
  }, [onHostPartBrushClick]);
  const baseMapVectorPickerRef = useRef(baseMapVectorPicker);
  baseMapVectorPickerRef.current = baseMapVectorPicker;
  const onAutoLineHoverRef = useRef(onAutoLineHover);
  onAutoLineHoverRef.current = onAutoLineHover;
  const autoLineHoverEnabled = useSelector(
    (s) => s.mapEditor.autoLineHoverEnabled
  );
  const autoLineHoverEnabledRef = useRef(autoLineHoverEnabled);
  autoLineHoverEnabledRef.current = autoLineHoverEnabled;
  const onBaseMapVectorBrushClickRef = useRef(onBaseMapVectorBrushClick);
  useEffect(() => {
    onBaseMapVectorBrushClickRef.current = onBaseMapVectorBrushClick;
  }, [onBaseMapVectorBrushClick]);
  const onTemplateBrushClickRef = useRef(onTemplateBrushClick);
  useEffect(() => {
    onTemplateBrushClickRef.current = onTemplateBrushClick;
  }, [onTemplateBrushClick]);
  // « Copier le style » brush (COPY_ANNOTATION_STYLE): apply the copied
  // params to the clicked annotation (useApplyCopiedAnnotationStyle, wired
  // by MainMapEditorV3).
  const onCopyStyleClickRef = useRef(onCopyStyleClick);
  useEffect(() => {
    onCopyStyleClickRef.current = onCopyStyleClick;
  }, [onCopyStyleClick]);

  const onCommitPointsFromSurfaceDropRef = useRef(onCommitPointsFromSurfaceDrop);
  useEffect(() => {
    onCommitPointsFromSurfaceDropRef.current = onCommitPointsFromSurfaceDrop;
  }, [onCommitPointsFromSurfaceDrop]);

  const rawDetectionRef = useRef(rawDetection);
  useEffect(() => { rawDetectionRef.current = rawDetection; }, [rawDetection]);
  const convexHullEnabledRef = useRef(convexHullEnabled);
  useEffect(() => { convexHullEnabledRef.current = convexHullEnabled; }, [convexHullEnabled]);
  const useOutlinesRef = useRef(useOutlines);
  useEffect(() => { useOutlinesRef.current = useOutlines; }, [useOutlines]);

  // SURFACE_DROP "Utiliser les contours" mode: guard against re-triggering the
  // annotation-contour detection while a previous run is still in flight, plus
  // an AbortController so Escape can cancel it (see the Escape handler).
  const surfaceOutlineRunningRef = useRef(false);
  const surfaceOutlineAbortRef = useRef(null);

  const onCommitSplitAtVertexRef = useRef(onCommitSplitAtVertex);
  useEffect(() => {
    onCommitSplitAtVertexRef.current = onCommitSplitAtVertex;
  }, [onCommitSplitAtVertex]);

  const onSplitPolylineClickRef = useRef(onSplitPolylineClick);
  useEffect(() => {
    onSplitPolylineClickRef.current = onSplitPolylineClick;
  }, [onSplitPolylineClick]);

  const onSplitPolylineEnterRef = useRef(onSplitPolylineEnter);
  useEffect(() => {
    onSplitPolylineEnterRef.current = onSplitPolylineEnter;
  }, [onSplitPolylineEnter]);

  const onSplitPolylineResetRef = useRef(onSplitPolylineReset);
  useEffect(() => {
    onSplitPolylineResetRef.current = onSplitPolylineReset;
  }, [onSplitPolylineReset]);

  const onSplitPolylineClickPointRef = useRef(onSplitPolylineClickPoint);
  useEffect(() => {
    onSplitPolylineClickPointRef.current = onSplitPolylineClickPoint;
  }, [onSplitPolylineClickPoint]);

  // « Déplacer » / « Tourner » tools (Features/annotationTransform)
  const onTransformToolClickRef = useRef(onTransformToolClick);
  const onTransformToolMoveRef = useRef(onTransformToolMove);
  useEffect(() => {
    onTransformToolClickRef.current = onTransformToolClick;
    onTransformToolMoveRef.current = onTransformToolMove;
  }, [onTransformToolClick, onTransformToolMove]);

  const onJoinAnnotationsRectRef = useRef(onJoinAnnotationsRect);
  useEffect(() => {
    onJoinAnnotationsRectRef.current = onJoinAnnotationsRect;
  }, [onJoinAnnotationsRect]);

  const onChatRepairRectRef = useRef(onChatRepairRect);
  useEffect(() => {
    onChatRepairRectRef.current = onChatRepairRect;
  }, [onChatRepairRect]);

  // drawing state + commit (extracted to useDrawingCommit)

  // « Détection de frontière auto » (BOUNDARY_DETECT_MODE): turns the zone
  // highlighted by the user (strokes of the highlighter gesture below, local
  // coords) into the points of the polyline that follows the blank / inked
  // frontier of the base map inside it (local coords, arcs as "circle"
  // points). Null — with a toaster — when there is nothing to follow. Only
  // the bounding box of the strokes is read from the image.
  const resolveBoundaryDetectRef = useRef(null);
  resolveBoundaryDetectRef.current = (localStrokes) => {
    const fail = (message) => {
      dispatch(setToaster({ message, severity: "info" }));
      return null;
    };
    const image = sourceImageElRef.current;
    if (!image) return fail("Aucune image de fond de plan à analyser.");
    const imageScale = baseMapImageScaleRef.current || 1;
    const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const strokes = localStrokes.map(({ points, radius }) => ({
      radius: radius / imageScale,
      points: points.map((p) => ({
        x: (p.x - imageOffset.x) / imageScale,
        y: (p.y - imageOffset.y) / imageScale,
      })),
    }));

    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    // window read from the image: the strokes plus the blur margin of
    // detectRegionBoundary (which clamps to the data it is given)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const { points, radius } of strokes) {
      for (const p of points) {
        minX = Math.min(minX, p.x - radius);
        minY = Math.min(minY, p.y - radius);
        maxX = Math.max(maxX, p.x + radius);
        maxY = Math.max(maxY, p.y + radius);
      }
    }
    const margin = Math.ceil(Math.max(maxX - minX, maxY - minY) * 0.02) + 16;
    const x0 = Math.max(0, Math.floor(minX - margin));
    const y0 = Math.max(0, Math.floor(minY - margin));
    const x1 = Math.min(imageWidth, Math.ceil(maxX + margin));
    const y1 = Math.min(imageHeight, Math.ceil(maxY + margin));
    if (x1 - x0 < 2 || y1 - y0 < 2) {
      return fail("La zone est en dehors du fond de plan.");
    }

    let result;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = x1 - x0;
      canvas.height = y1 - y0;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
      result = detectRegionBoundary({
        imageData: ctx.getImageData(0, 0, x1 - x0, y1 - y0),
        strokes: strokes.map(({ points, radius }) => ({
          radius,
          points: points.map((p) => ({ x: p.x - x0, y: p.y - y0 })),
        })),
      });
    } catch (err) {
      console.error("[BOUNDARY_DETECT] failed to read the base map image:", err);
      return fail("Le fond de plan n’a pas pu être analysé.");
    }
    if (!result.points) {
      return fail("Aucune frontière détectée dans la zone.");
    }

    const points = boundaryChainToPolylinePoints(result.points, {
      tolerance: Math.max(2, (2 / 3) * result.blurRadiusPx),
    });
    if (points.length < 2) return fail("Aucune frontière détectée dans la zone.");
    return points.map((p) => ({
      ...p,
      x: (p.x + x0) * imageScale + imageOffset.x,
      y: (p.y + y0) * imageScale + imageOffset.y,
    }));
  };

  // --- HIGHLIGHTER GESTURE (isHighlightStrokeMode: « Vectoriser au
  // surligneur » and « Détection de frontière auto ») ---
  // A click starts a stroke: the mouse then highlights the pixels to follow
  // with a disc of fixed SCREEN size (Z / W, smartDetect.highlightBrushSizePx)
  // — no button held, so the left drag still pans. A second click ends the
  // stroke, the next one starts another. Enter / Escape commit: the shape
  // fitted through the inked pixels under all the strokes (F cycles it:
  // smartDetect.highlightVectorizeShape), or the blank / inked frontier
  // inside them (boundary detection). Shift held while highlighting locks
  // the disc on the current direction of the gesture.
  const highlightBrushSizePx = useSelector(
    (s) => s.smartDetect.highlightBrushSizePx
  );
  const highlightBrushSizePxRef = useRef(highlightBrushSizePx);
  highlightBrushSizePxRef.current = highlightBrushSizePx;
  const transientHighlightStrokeRef = useRef(null);
  // stroke being drawn, local coords: { points, radius, lock }
  //   radius: half-width, frozen at the first click (the zoom may change)
  //   lock: null | { x, y, ux, uy } — line the disc slides on (Shift)
  const highlightStrokeRef = useRef(null);
  const highlightStrokesRef = useRef([]); // ended strokes, not committed yet
  const highlightCursorRef = useRef(null); // disc centre, local coords

  // screen px per local unit
  const getHighlightScale = (cameraZoom) =>
    getTargetScale() * (cameraZoom || viewportRef.current?.getZoom() || 1);

  const renderHighlightStrokeRef = useRef(null);
  renderHighlightStrokeRef.current = (cameraZoom) => {
    const stroke = highlightStrokeRef.current;
    transientHighlightStrokeRef.current?.update({
      strokes: stroke
        ? [...highlightStrokesRef.current, stroke]
        : highlightStrokesRef.current,
      isHighlighting: Boolean(stroke),
      cursor: highlightCursorRef.current,
      cursorRadius:
        highlightBrushSizePxRef.current / 2 / getHighlightScale(cameraZoom),
    });
  };

  // Strokes (local coords) → points of the fitted polyline (local coords).
  // Null — with a toaster — when there is nothing to follow. Only the
  // bounding box of the strokes is read from the image.
  const resolveHighlightVectorizeRef = useRef(null);
  resolveHighlightVectorizeRef.current = (localStrokes) => {
    const fail = (message) => {
      dispatch(setToaster({ message, severity: "info" }));
      return null;
    };
    const image = sourceImageElRef.current;
    if (!image) return fail("Aucune image de fond de plan à analyser.");
    const imageScale = baseMapImageScaleRef.current || 1;
    const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
    const strokes = localStrokes.map(({ points, radius }) => ({
      radius: radius / imageScale,
      points: points.map((p) => ({
        x: (p.x - imageOffset.x) / imageScale,
        y: (p.y - imageOffset.y) / imageScale,
      })),
    }));
    const stroke = strokes.flatMap(({ points }) => points);
    const imageRadius = Math.max(...strokes.map(({ radius }) => radius));

    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    const xs = stroke.map((p) => p.x);
    const ys = stroke.map((p) => p.y);
    const margin = Math.ceil(imageRadius) + 2;
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - margin));
    const y0 = Math.max(0, Math.floor(Math.min(...ys) - margin));
    const x1 = Math.min(imageWidth, Math.ceil(Math.max(...xs) + margin));
    const y1 = Math.min(imageHeight, Math.ceil(Math.max(...ys) + margin));
    if (x1 - x0 < 2 || y1 - y0 < 2) {
      return fail("Le trait est en dehors du fond de plan.");
    }
    // a stroke drawn zoomed out covers a huge window: read it downscaled
    const MAX_READ_SIDE = 4096;
    const readScale = Math.min(1, MAX_READ_SIDE / Math.max(x1 - x0, y1 - y0));
    const readWidth = Math.max(1, Math.round((x1 - x0) * readScale));
    const readHeight = Math.max(1, Math.round((y1 - y0) * readScale));
    const scaleX = readWidth / (x1 - x0);
    const scaleY = readHeight / (y1 - y0);

    let result;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = readWidth;
      canvas.height = readHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0, 0, 0, readWidth, readHeight);
      result = vectorizeHighlightStroke({
        imageData: ctx.getImageData(0, 0, readWidth, readHeight),
        strokes: strokes.map(({ points, radius }) => ({
          radius: radius * readScale,
          points: points.map((p) => ({
            x: (p.x - x0) * scaleX,
            y: (p.y - y0) * scaleY,
          })),
        })),
        shape: store.getState().smartDetect.highlightVectorizeShape,
      });
    } catch (err) {
      console.error("[HIGHLIGHT_VECTORIZE] failed to read the base map image:", err);
      return fail("Le fond de plan n’a pas pu être analysé.");
    }
    if (!result.points) {
      return fail(
        result.reason === "INVALID_STROKE"
          ? "Trait trop court : surlignez les points à vectoriser."
          : "Aucun point détecté sous le trait."
      );
    }
    // arcs: square → circle → square points (`type` kept)
    return result.points.map((p) => ({
      ...p,
      x: (p.x / scaleX + x0) * imageScale + imageOffset.x,
      y: (p.y / scaleY + y0) * imageScale + imageOffset.y,
    }));
  };

  // Enter / Escape: commits the polyline resolved from the strokes by the
  // armed tool. Returns false when there was no stroke at all (the key keeps
  // its default role).
  const commitHighlightStrokesRef = useRef(null);
  commitHighlightStrokesRef.current = ({ commit = true } = {}) => {
    const active = highlightStrokeRef.current;
    const hadStrokes = Boolean(active) || highlightStrokesRef.current.length > 0;
    const strokes = [...highlightStrokesRef.current, active].filter(
      (stroke) => stroke?.points.length >= 2
    );
    highlightStrokeRef.current = null;
    highlightStrokesRef.current = [];
    renderHighlightStrokeRef.current();
    if (commit && strokes.length) {
      const resolveRef =
        enabledDrawingModeRef.current === BOUNDARY_DETECT_MODE
          ? resolveBoundaryDetectRef
          : resolveHighlightVectorizeRef;
      const points = resolveRef.current(strokes);
      if (points?.length >= 2) onCommitDrawingRef.current?.({ points });
    }
    return hadStrokes;
  };

  // Click: starts a stroke, or ends the one being drawn.
  const toggleHighlightStroke = (localPos) => {
    const active = highlightStrokeRef.current;
    if (active) {
      if (active.points.length >= 2) highlightStrokesRef.current.push(active);
      highlightStrokeRef.current = null;
    } else {
      highlightStrokeRef.current = {
        points: [localPos],
        radius: highlightBrushSizePxRef.current / 2 / getHighlightScale(),
        lock: null,
      };
    }
    highlightCursorRef.current = localPos;
    renderHighlightStrokeRef.current();
  };

  const moveHighlightStroke = (localPos, event, isPanning) => {
    // button held: a pan (or a click being made), not a highlight
    const stroke =
      isPanning || event.buttons ? null : highlightStrokeRef.current;
    let pos = localPos;
    if (stroke) {
      const scale = getHighlightScale();
      const points = stroke.points;
      const last = points[points.length - 1];
      if (!event.shiftKey) {
        stroke.lock = null;
      } else if (!stroke.lock) {
        // direction of the gesture: from the stroke point ~24 screen px
        // back to its tip. Shift held from the first click: from that click
        // to the cursor, once it has moved that far (free until then).
        const back = 24 / scale;
        let from = null;
        for (let i = points.length - 2; i >= 0; i--) {
          if (Math.hypot(last.x - points[i].x, last.y - points[i].y) >= back) {
            from = points[i];
            break;
          }
        }
        const to = from ? last : localPos;
        from = from ?? points[0];
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        if (length >= back) {
          stroke.lock = {
            x: last.x,
            y: last.y,
            ux: (to.x - from.x) / length,
            uy: (to.y - from.y) / length,
          };
        }
      }
      if (stroke.lock) {
        const { x, y, ux, uy } = stroke.lock;
        const t = (localPos.x - x) * ux + (localPos.y - y) * uy;
        pos = { x: x + t * ux, y: y + t * uy };
      }
      // one sample per screen px
      if (Math.hypot(pos.x - last.x, pos.y - last.y) >= 1 / scale) {
        points.push(pos);
      }
    }
    highlightCursorRef.current = pos;
    renderHighlightStrokeRef.current();
  };

  // Leaving the tool: drop the strokes and the disc.
  useEffect(() => {
    if (!isHighlightStrokeMode(enabledDrawingMode)) return;
    return () => {
      commitHighlightStrokesRef.current({ commit: false });
      highlightCursorRef.current = null;
      transientHighlightStrokeRef.current?.clear();
    };
  }, [enabledDrawingMode]);

  // Z / W: resize the disc without waiting for a mouse move.
  useEffect(() => {
    if (!isHighlightStrokeMode(enabledDrawingMode)) return;
    if (highlightCursorRef.current) renderHighlightStrokeRef.current();
  }, [enabledDrawingMode, highlightBrushSizePx]);

  // --- FREEHAND GESTURE (isFreehandDrawingMode: « Dessin libre ») ---
  // A click starts the trace: the mouse then draws it — no button held, so
  // the left drag still pans. A second click ends it and commits the shape
  // it is converted to (mapEditor.freehandShape, F cycles; curved runs of a
  // polyline as arcs with mapEditor.freehandDetectArcs — see
  // utils/fitFreehandShape.js). Escape drops the trace being drawn. No snap:
  // the trace is a sketch.
  const transientFreehandStrokeRef = useRef(null);
  const freehandStrokeRef = useRef(null); // trace being drawn, local coords

  const cancelFreehandStrokeRef = useRef(null);
  cancelFreehandStrokeRef.current = () => {
    const hadStroke = Boolean(freehandStrokeRef.current);
    freehandStrokeRef.current = null;
    transientFreehandStrokeRef.current?.clear();
    return hadStroke;
  };

  // Click: starts the trace, or ends and commits the one being drawn.
  const toggleFreehandStroke = (localPos) => {
    const stroke = freehandStrokeRef.current;
    if (!stroke) {
      freehandStrokeRef.current = [localPos];
      transientFreehandStrokeRef.current?.update(freehandStrokeRef.current);
      return;
    }
    cancelFreehandStrokeRef.current();
    const type = newAnnotationRef.current?.type;
    const { freehandShape, freehandDetectArcs } = store.getState().mapEditor;
    const result = fitFreehandShape({
      points: [...stroke, localPos],
      shape: freehandShape,
      detectArcs: freehandDetectArcs,
      unit: 1 / getHighlightScale(),
      frameAngleDeg: orthoSnapAngleOffsetRef.current || 0,
    });
    if (!result || result.points.length < (type === "POLYGON" ? 3 : 2)) {
      dispatch(
        setToaster({
          message: "Tracé trop court pour en faire une forme.",
          severity: "info",
        })
      );
      return;
    }
    onCommitDrawingRef.current?.({
      points: result.points,
      // a closed line; a surface is closed by nature
      options: type === "POLYLINE" ? { closeLine: result.closed } : {},
    });
  };

  const moveFreehandStroke = (localPos, event, isPanning) => {
    const stroke = freehandStrokeRef.current;
    // button held: a pan (or a click being made), not a trace
    if (!stroke || isPanning || event.buttons) return;
    const last = stroke[stroke.length - 1];
    // one sample per screen px
    if (
      Math.hypot(localPos.x - last.x, localPos.y - last.y) <
      1 / getHighlightScale()
    ) {
      return;
    }
    stroke.push(localPos);
    transientFreehandStrokeRef.current?.update(stroke);
  };

  // Leaving the tool: drop the trace.
  useEffect(() => {
    if (!isFreehandDrawingMode(enabledDrawingMode)) return;
    return () => cancelFreehandStrokeRef.current();
  }, [enabledDrawingMode]);

  const {
    drawingPoints, setDrawingPoints, drawingPointsRef,
    cutHostId, setCutHostId,
    brushPath, setBrushPath, brushPathRef,
    commitPoint, commitPolyline,
  } = useDrawingCommit({
    enabledDrawingModeRef,
    onCommitDrawingRef,
    brushLayerRef,
    smartDetectRef,
    lastSmartROI,
  });

  // « Gabarit » of the first click (drawing helper, G): the annotation under
  // the first point of a templateless draw gives its template to the draft.
  useDrawTemplatePick({
    drawingPointsCount: drawingPoints.length,
    drawingPointsRef,
    annotationsRef,
    isActiveViewer,
  });

  // --- « RÉPÉTITION DU MOTIF » (`*N` typed while drawing, utils/patternRepeat) ---

  const patternRepeatBuffer = useSelector((s) => s.mapEditor.patternRepeatBuffer);

  // Points a pending `*N` would append (null when none). Reads the store,
  // not a mirrored ref: the keydown / click handlers run right after a
  // dispatch, before the next render.
  const getPendingPatternRepeat = () => {
    const count = parsePatternRepeatCount(
      store.getState().mapEditor.patternRepeatBuffer
    );
    if (!count) return null;
    if (!PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingModeRef.current)) return null;
    const repeated = repeatDrawingPattern(drawingPointsRef.current, count);
    return repeated.length > 0 ? repeated : null;
  };

  // Click / Enter with a `*N` typed: append the repeated points (no point at
  // the cursor, the drawing goes on). True when a repetition was pending —
  // the click is then consumed, even when nothing repeats ("*0", closed
  // pattern).
  const applyPendingPatternRepeat = () => {
    if (!store.getState().mapEditor.patternRepeatBuffer) return false;
    const repeated = getPendingPatternRepeat();
    dispatch(clearPatternRepeatBuffer());
    drawingLayerRef.current?.setPatternRepeatPreview?.(null);
    if (!repeated) return true;
    const nextPoints = [...drawingPointsRef.current, ...repeated];
    setDrawingPoints(nextPoints);
    drawingPointsRef.current = nextPoints;
    // Bypasses the render cycle — the mousemove preview reads the ref.
    drawingLayerRef.current?.setPoints?.(nextPoints);
    return true;
  };

  // --- « MARCHES » (count typed in the drawing helper, utils/drawingSteps) ---

  const stepsBuffer = useSelector((s) => s.mapEditor.stepsBuffer);

  // Points a pending « Marches » count inserts between `lastPt` and
  // `target` ([] when none). Reads the store, as getPendingPatternRepeat.
  const getPendingStepPoints = (lastPt, target) => {
    if (!lastPt || !target) return [];
    const count = parseStepsCount(store.getState().mapEditor.stepsBuffer);
    if (!count) return [];
    if (!PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingModeRef.current)) return [];
    return getStepPoints2d(
      lastPt,
      target,
      count,
      orthoSnapAngleOffsetRef.current || 0
    ).map((p) => ({ ...p, type: "square" }));
  };

  // Click placing `target` after `lastPt`: the steps to insert before it,
  // the count being consumed (the next click draws a plain segment). A
  // first point consumes nothing: the count waits for the next click.
  const takePendingStepPoints = (lastPt, target) => {
    if (!lastPt || !store.getState().mapEditor.stepsBuffer) return [];
    if (!PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingModeRef.current)) return [];
    const stepPoints = getPendingStepPoints(lastPt, target);
    dispatch(clearStepsBuffer());
    drawingLayerRef.current?.setPatternRepeatPreview?.(null);
    return stepPoints;
  };

  // Ghost of the pending steps up to the previewed point (it replaces the
  // rubber band, as the `*N` ghost does). False when there is none.
  const updateStepsPreview = (lastPt, previewPos) => {
    const stepPoints = getPendingStepPoints(lastPt, previewPos);
    if (stepPoints.length === 0) return false;
    drawingLayerRef.current?.setPatternRepeatPreview?.([
      lastPt,
      ...stepPoints,
      previewPos,
    ]);
    return true;
  };

  // --- TYPED LENGTH ON THE RUBBER BAND + LIVE LENGTH NEXT TO THE CURSOR ---

  // Applies the typed length (constraintBuffer) to the preview candidate.
  // With a ";"-separated series the click places several segments at once,
  // so the rubber band spans their TOTAL — it shows the full extent the
  // click is about to create, not just the first segment.
  // COMPLETE_ANNOTATION is excluded as in the marker click: it must land
  // exactly on existing vertices, so the preview must not pretend otherwise.
  const applyLengthConstraintToPreview = (lastPt, candidate) => {
    if (!lastPt || !candidate) return candidate;
    if (enabledDrawingModeRef.current === "COMPLETE_ANNOTATION") return candidate;
    // Section mark located WITHOUT adapting the base map scale: the 2nd click
    // only gives the side, so the rubber band shows the mark as it will be
    // stored — horizontal, at its true length (the commit recomputes it from
    // the db anyway, see useHandleCommitDrawing).
    const sectionMarkDraft = newAnnotationRef.current;
    if (
      isBaseMapLinkLocateDraft(sectionMarkDraft) &&
      sectionMarkDraft.sourceLinkLengthM > 0 &&
      !store.getState().mapEditor.baseMapLinkAdaptScale
    ) {
      const kept = computeKeepScaleClonePoints({
        anchorPx: lastPt,
        directionPx: candidate,
        lengthM: sectionMarkDraft.sourceLinkLengthM,
        meterByPx: meterByPxRef.current,
      });
      if (kept) return kept.farPx;
    }
    const previewLengthMeters = fixedLengthsRef.current
      ? fixedLengthsRef.current.reduce((sum, v) => sum + v, 0)
      : fixedLengthRef.current;
    if (!previewLengthMeters) return candidate;
    const mbp = meterByPxRef.current;
    const hasScale = Number.isFinite(mbp) && mbp > 0;
    return applyFixedLengthConstraint({
      lastPointPx: lastPt,
      candidatePointPx: candidate,
      fixedLengthMeters: previewLengthMeters,
      meterPerPixel: hasScale ? mbp : 1, // no scale => value is in px
    });
  };

  // Live length of the segment being drawn: the bottom bar polls
  // segmentLengthPxRef, the badge next to the cursor is driven here. Locked
  // (typed value): the badge shows the raw buffer like the bottom bar, so
  // "2." stays readable while typing.
  const updateSegmentLengthMetrics = (lastPt, previewPos, viewportPos) => {
    const badge = segmentLengthBadgeRef.current;
    if (!lastPt || !previewPos) {
      if (segmentLengthPxRef) segmentLengthPxRef.current = 0;
      badge?.hide();
      return;
    }
    const px = Math.hypot(previewPos.x - lastPt.x, previewPos.y - lastPt.y);
    if (segmentLengthPxRef) segmentLengthPxRef.current = px;
    if (!badge || !viewportPos) return;
    const mode = enabledDrawingModeRef.current;
    if (!SEGMENT_DRAWING_MODES.includes(mode)) {
      badge.hide();
      return;
    }
    // Pending « Répétition du motif »: the badge shows the count instead.
    const repeatCount = parsePatternRepeatCount(
      store.getState().mapEditor.patternRepeatBuffer
    );
    if (repeatCount && PATTERN_REPEAT_DRAWING_MODES.includes(mode)) {
      badge.update({ x: viewportPos.x, y: viewportPos.y, text: `×${repeatCount}`, locked: true });
      return;
    }
    const locked =
      mode !== "COMPLETE_ANNOTATION" &&
      Boolean(fixedLengthRef.current || fixedLengthsRef.current);
    const { value, unit } = formatSegmentLengthDisplay({
      px,
      meterByPx: meterByPxRef.current,
    });
    const text = locked
      ? `${constraintBufferRef.current.split(";").join(" ; ")} ${unit}`
      : `${value} ${unit}`;
    badge.update({ x: viewportPos.x, y: viewportPos.y, text, locked });
  };

  // Rectangle preview (DrawingLayer.onRectanglePreview): one badge per side
  // adjacent to the cursor corner, at the side's midpoint pushed outside the
  // rectangle (away from its centre) by a fixed screen offset. Each badge is
  // prefixed with the key that locks that dimension (X / Y); a typed value
  // shows the raw buffer, locked, and the axis being typed is outlined.
  const RECT_DIM_BADGE_OFFSET_PX = 22;
  const hideRectDimBadges = () => {
    if (!rectDimBadgesShownRef.current) return;
    rectDimBadgesShownRef.current = false;
    rectDimBadgeRefs.current.forEach((b) => b?.hide());
  };
  const handleRectanglePreview = useCallback((info) => {
    if (!info) {
      hideRectDimBadges();
      return;
    }
    const viewport = viewportRef.current;
    if (!viewport?.worldToViewport) return;
    const pose = getTargetPose();
    const toVp = (p) =>
      viewport.worldToViewport(p.x * pose.k + pose.x, p.y * pose.k + pose.y);
    const center = toVp(info.center);
    const mbp = meterByPxRef.current;
    const buffers = rectBuffersRef.current;
    const activeAxis = rectCurrentAxisRef.current;
    info.sides.forEach((side, i) => {
      const badge = rectDimBadgeRefs.current[i];
      if (!badge) return;
      const lengthPx = Math.hypot(side.q.x - side.p.x, side.q.y - side.p.y);
      if (!center || lengthPx < 0.5) {
        badge.hide();
        return;
      }
      const mid = toVp({
        x: (side.p.x + side.q.x) / 2,
        y: (side.p.y + side.q.y) / 2,
      });
      if (!mid) {
        badge.hide();
        return;
      }
      const ox = mid.x - center.x;
      const oy = mid.y - center.y;
      const od = Math.hypot(ox, oy) || 1;
      const { value, unit } = formatSegmentLengthDisplay({
        px: lengthPx,
        meterByPx: mbp,
      });
      const buffer = buffers[side.axis] || "";
      const label = side.axis.toUpperCase();
      badge.update({
        x: mid.x + (ox / od) * RECT_DIM_BADGE_OFFSET_PX,
        y: mid.y + (oy / od) * RECT_DIM_BADGE_OFFSET_PX,
        text: buffer ? `${label} ${buffer} ${unit}` : `${label} ${value} ${unit}`,
        locked: buffer.length > 0,
        active: activeAxis === side.axis,
        anchor: "center",
      });
    });
    rectDimBadgesShownRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Typed length changed (digit / Backspace / release) without a mouse move:
  // re-apply the constraint to the last raw cursor position so the rubber
  // band and the badge follow the typing right away. Declared after the
  // [constraintBuffer] sync effect, so fixedLengthRef / fixedLengthsRef are
  // already fresh. Gated on the active viewer: this layer stays mounted under
  // the 3D editor, which types into the same buffer.
  useEffect(() => {
    if (!isActiveViewerRef.current) return;
    const raw = rawPreviewPosRef.current;
    const pts = drawingPointsRef.current;
    if (!raw || !pts?.length) return;
    if (!SEGMENT_DRAWING_MODES.includes(enabledDrawingModeRef.current)) return;
    const lastPt = pts[pts.length - 1];
    const previewPos = applyLengthConstraintToPreview(lastPt, raw);
    updateSegmentLengthMetrics(
      lastPt,
      previewPos,
      lastMouseScreenPosRef.current?.viewportPos
    );
    lastPreviewPosRef.current = previewPos;
    drawingLayerRef.current?.updatePreview(previewPos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [constraintBuffer]);

  // `*N` typed / erased / validated: ghost of the repeated points, the
  // badge shows the count; back to the rubber band once dropped. Gated on
  // the active viewer: the 3D editor types into the same buffer.
  useEffect(() => {
    const layer = drawingLayerRef.current;
    if (!layer?.setPatternRepeatPreview) return;
    const repeated = isActiveViewerRef.current ? getPendingPatternRepeat() : null;
    const pts = drawingPointsRef.current;
    layer.setPatternRepeatPreview(
      repeated ? [pts[pts.length - 1], ...repeated] : null
    );
    if (!isActiveViewerRef.current || !pts?.length) return;
    const previewPos = lastPreviewPosRef.current;
    if (!repeated && previewPos) layer.updatePreview(previewPos);
    updateSegmentLengthMetrics(
      pts[pts.length - 1],
      previewPos,
      lastMouseScreenPosRef.current?.viewportPos
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patternRepeatBuffer]);

  // « Marches » count typed / consumed / dropped: the steps ghost follows
  // without a mouse move; back to the rubber band once there is none.
  useEffect(() => {
    if (!isActiveViewerRef.current) return;
    const layer = drawingLayerRef.current;
    const pts = drawingPointsRef.current;
    const previewPos = lastPreviewPosRef.current;
    if (!layer?.setPatternRepeatPreview || !pts?.length || !previewPos) return;
    if (store.getState().mapEditor.patternRepeatBuffer) return;
    if (!updateStepsPreview(pts[pts.length - 1], previewPos)) {
      layer.setPatternRepeatPreview(null);
      layer.updatePreview(previewPos);
    }
  }, [stepsBuffer]);

  // No segment in progress (Enter / double-click / Escape commit, tool
  // change): the badge must not linger until the next mouse move.
  useEffect(() => {
    if (drawingPoints.length === 0) {
      segmentLengthBadgeRef.current?.hide();
      hideRectDimBadges();
      // A `*N` typed for the drawing just ended / dropped.
      if (isActiveViewerRef.current && store.getState().mapEditor.patternRepeatBuffer) {
        dispatch(clearPatternRepeatBuffer());
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawingPoints.length]);

  // ADD_GUIDE_LINE: self-contained multi-click capture (reuses the generic
  // drawingPoints/DrawingLayer preview in local pixel space). Enter commits
  // the polyline to the selected annotation's guideLine, Escape cancels.
  useEffect(() => {
    if (enabledDrawingMode !== "ADD_GUIDE_LINE") return;
    const clear = () => {
      setDrawingPoints([]);
      drawingPointsRef.current = [];
      drawingLayerRef.current?.setPoints?.([]);
    };
    const onKey = (e) => {
      // Hidden instance (another viewer, e.g. the 3D editor drawing the
      // same tool): its keys are not ours.
      if (!isActiveViewerRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const pts = drawingPointsRef.current || [];
        if (pts.length >= 2) onCommitGuideLineRef.current?.(pts);
        clear();
        dispatch(setEnabledDrawingMode(null));
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
        dispatch(setEnabledDrawingMode(null));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabledDrawingMode, dispatch, setDrawingPoints, drawingPointsRef]);

  // ADD_ISO_HEIGHT_LINE: same multi-click capture as ADD_GUIDE_LINE. Enter
  // commits the polyline as an isoHeightLine (constant-height contour line)
  // on the selected annotation, Escape cancels.
  useEffect(() => {
    if (enabledDrawingMode !== "ADD_ISO_HEIGHT_LINE") return;
    const clear = () => {
      setDrawingPoints([]);
      drawingPointsRef.current = [];
      drawingLayerRef.current?.setPoints?.([]);
    };
    const onKey = (e) => {
      // Hidden instance (another viewer, e.g. the 3D editor drawing the
      // same tool): its keys are not ours.
      if (!isActiveViewerRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const pts = drawingPointsRef.current || [];
        if (pts.length >= 2) onCommitIsoHeightLineRef.current?.(pts);
        clear();
        dispatch(setEnabledDrawingMode(null));
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
        dispatch(setEnabledDrawingMode(null));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabledDrawingMode, dispatch, setDrawingPoints, drawingPointsRef]);

  // ADD_INNER_LINE: same multi-click capture. Enter commits the polyline as
  // inner lines of the selected POLYGON and KEEPS the mode armed (a roof is
  // several strokes: ridge, then each hip); Enter on an empty stroke or
  // Escape leaves the mode.
  useEffect(() => {
    if (enabledDrawingMode !== "ADD_INNER_LINE") return;
    const clear = () => {
      setDrawingPoints([]);
      drawingPointsRef.current = [];
      drawingLayerRef.current?.setPoints?.([]);
    };
    const onKey = (e) => {
      if (!isActiveViewerRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const pts = drawingPointsRef.current || [];
        clear();
        if (pts.length >= 2) {
          // A click within ~4 screen px of a vertex / an edge is ON it.
          const zoom = viewportRef.current?.getZoom?.() || 1;
          onCommitInnerLineRef.current?.(pts, { tolerance: 4 / zoom });
        } else {
          dispatch(setEnabledDrawingMode(null));
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
        dispatch(setEnabledDrawingMode(null));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabledDrawingMode, dispatch, setDrawingPoints, drawingPointsRef]);

  // ADD_PROFILE_LINE: same multi-click capture as ADD_ISO_HEIGHT_LINE. Enter
  // commits the polyline as a profileLine (shell cross-section) on the
  // selected annotation, Escape cancels.
  useEffect(() => {
    if (enabledDrawingMode !== "ADD_PROFILE_LINE") return;
    const clear = () => {
      setDrawingPoints([]);
      drawingPointsRef.current = [];
      drawingLayerRef.current?.setPoints?.([]);
    };
    const onKey = (e) => {
      // Hidden instance (another viewer, e.g. the 3D editor drawing the
      // same tool): its keys are not ours.
      if (!isActiveViewerRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const pts = drawingPointsRef.current || [];
        if (pts.length >= 2) onCommitProfileLineRef.current?.(pts);
        clear();
        dispatch(setEnabledDrawingMode(null));
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
        dispatch(setEnabledDrawingMode(null));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabledDrawingMode, dispatch, setDrawingPoints, drawingPointsRef]);

  // ADD_LAYOUT_LINE: same multi-click capture as ADD_PROFILE_LINE. Enter
  // commits the polyline as a layoutLine (ligne de calepinage) on the
  // selected annotation, Escape cancels.
  useEffect(() => {
    if (enabledDrawingMode !== "ADD_LAYOUT_LINE") return;
    const clear = () => {
      setDrawingPoints([]);
      drawingPointsRef.current = [];
      drawingLayerRef.current?.setPoints?.([]);
    };
    const onKey = (e) => {
      // Hidden instance (another viewer, e.g. the 3D editor drawing the
      // same tool): its keys are not ours.
      if (!isActiveViewerRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const pts = drawingPointsRef.current || [];
        if (pts.length >= 2) onCommitLayoutLineRef.current?.(pts);
        clear();
        dispatch(setEnabledDrawingMode(null));
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
        dispatch(setEnabledDrawingMode(null));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabledDrawingMode, dispatch, setDrawingPoints, drawingPointsRef]);

  // RAMP: self-contained multi-click capture of the median line (reuses the
  // generic drawingPoints/DrawingLayer preview in local pixel space). Enter
  // commits the median line → a centered band POLYGON + guideLine slope,
  // Escape cancels.
  useEffect(() => {
    if (enabledDrawingMode !== "RAMP") return;
    const clear = () => {
      setDrawingPoints([]);
      drawingPointsRef.current = [];
      drawingLayerRef.current?.setPoints?.([]);
    };
    const onKey = (e) => {
      // Hidden instance (another viewer, e.g. the 3D editor drawing the
      // same tool): its keys are not ours.
      if (!isActiveViewerRef.current) return;
      if (e.key === "Enter") {
        e.preventDefault();
        const pts = drawingPointsRef.current || [];
        if (pts.length >= 2) onCommitRampRef.current?.(pts);
        clear();
        dispatch(setEnabledDrawingMode(null));
      } else if (e.key === "Escape") {
        e.preventDefault();
        clear();
        dispatch(setEnabledDrawingMode(null));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [enabledDrawingMode, dispatch, setDrawingPoints, drawingPointsRef]);

  // Track whether the first rectangle corner has been placed (for the
  // SectionRectangleDimsConstraint to switch between its prompt and its dimensions UI).
  // Placed here (after useDrawingCommit) so `drawingPoints` is in scope for the
  // dependency array — referencing it earlier would hit the const TDZ.
  useEffect(() => {
    const isRect = [
      "RECTANGLE",
      "POLYLINE_RECTANGLE",
      "POLYGON_RECTANGLE",
      "CUT_RECTANGLE",
      RECTANGLE_FILL_ZONE_MODE,
      "REVOLUTION_AXIS_SECTION",
    ].includes(enabledDrawingMode);
    setRectHasFirstPoint(isRect && drawingPoints.length === 1);
  }, [enabledDrawingMode, drawingPoints.length, setRectHasFirstPoint]);

  // Leaving a drawing tool drops the in-progress geometry. The tool itself is
  // dropped in redux (Escape handler, or the MODULE switch extraReducer in
  // mapEditorSlice), but the points live in this component's local state — so
  // without this the next tool would inherit a half-drawn polyline and its
  // preview would stay painted. Selection is deliberately untouched (only the
  // Escape handler clears it). The split-polyline session is dropped too, so
  // the drawing helper's X leaves the layer as clean as Escape.
  useEffect(() => {
    if (enabledDrawingMode) return;
    onSplitPolylineResetRef.current?.();
    if (!drawingPointsRef.current?.length && !brushPath.length) return;
    setDrawingPoints([]);
    drawingPointsRef.current = [];
    drawingLayerRef.current?.setPoints?.([]);
    drawingLayerRef.current?.clearPreview?.();
    segmentLengthBadgeRef.current?.hide();
    setBrushPath([]);
    setCutHostId(null);
  }, [enabledDrawingMode]);

  const saveTempAnnotations = useSaveTempAnnotations();

  // COMPLETE_ANNOTATION state
  const completeAnnotationRef = useRef(null); // { id, type } of the annotation being extended
  const completeStartPointRef = useRef(null); // starting vertex point ID

  const stateRef = useRef({
    selectedNode,
    selectedPointId,
    selectedPartId,
    selectedPointIds,
    selectedPartIds,
    enabledDrawingMode: enabledDrawingMode, // Si besoin dans le listener
    onDeletePoint,
    onDeletePoints,
    onHideSegment,
    onHideSegments,
    onRemoveCut,
    onDeleteGuideLine,
    onDeleteIsoHeightLine,
    onDeleteProfileLine,
    onDeleteLayoutLine,
    permissions,
  });
  useEffect(() => {
    stateRef.current = {
      selectedNode,
      selectedPointId,
      selectedPartId,
      selectedPointIds,
      selectedPartIds,
      onDeletePoint,
      onDeletePoints,
      onHideSegment,
      onHideSegments,
      onRemoveCut,
      onDeleteGuideLine,
      onDeleteIsoHeightLine,
      onDeleteProfileLine,
      onDeleteLayoutLine,
      enabledDrawingMode,
      permissions,
    };
  }, [selectedNode?.nodeId, selectedPointId, selectedPartId, selectedPointIds, selectedPartIds, onDeletePoint, onDeletePoints, onHideSegment, onHideSegments, onRemoveCut, onDeleteGuideLine, onDeleteIsoHeightLine, onDeleteProfileLine, onDeleteLayoutLine, enabledDrawingMode, permissions]);


  // 1. Calculer le style curseur du conteneur
  // FREE_TEXT placement: the native pointer is hidden, only the crosshair and
  // the provisional text box follow the mouse.
  const isFreeTextPlacementMode = enabledDrawingMode === "ONE_CLICK" && newAnnotation?.type === "FREE_TEXT";
  const getCursorStyle = () => {
    if (dragState?.active) return 'crosshair';
    // Marker-like axis drag: crosshair while it hunts for a snap target.
    if (dragAnnotationState?.active && dragAnnotationState?.anchorLocal)
      return 'crosshair';
    if (POINTER_CLICK_MODES.includes(enabledDrawingMode)) return 'pointer';
    if (isFreeTextPlacementMode) return 'none';
    if (enabledDrawingMode) return 'crosshair'; // Priorité 1           // Priorité 2
    return 'default';                           // Défaut
  };

  // commitPoint + commitPolyline — now provided by useDrawingCommit (see above)



  // AUTO SPAN
  const stopAutoPan = useCallback((reason = "USER_STOP") => {
    if (autoPanRef.current.active) {
      console.warn(`[AUTOPAN step stop] STOPPING. Reason: "${reason}". Total steps: ${autoPanCounter.current}`);
    }
    autoPanRef.current.active = false;
    autoPanRef.current.consecutiveFailures = 0;
    autoPanCounter.current = 0;
  }, []);

  const startAutoPan = useCallback(async (directionKey) => {
    // 1. Initialisation
    console.log(`[AUTOPAN] Starting sequence for ${directionKey}`);

    const sessionId = ++autoPanSessionRef.current;

    if (autoPanRef.current.active && autoPanRef.current.direction === directionKey) return;

    autoPanRef.current = { active: true, direction: directionKey, consecutiveFailures: 0 };
    autoPanCounter.current = 0;

    const step = async () => {
      try {
        // 2. Vérification Vitalité
        if (autoPanSessionRef.current !== sessionId) return;
        if (!autoPanRef.current.active) return;

        autoPanCounter.current += 1;

        // 3. Analyse (Async)
        let orientation = null;
        try {
          orientation = await smartDetectRef.current?.detectOrientationNow();
        } catch (err) {
          console.error("AutoPan CV Error:", err);
        }

        if (autoPanSessionRef.current !== sessionId || !autoPanRef.current.active) return;

        // 4. Décision d'alignement
        let isAligned = false;
        let mismatchReason = "";

        if (!orientation) {
          mismatchReason = "NO_LINE";
        } else {
          // Logique H / V
          if (orientation === 'H' && (directionKey === 'ArrowLeft' || directionKey === 'ArrowRight')) {
            isAligned = true;
          }
          else if (orientation === 'V' && (directionKey === 'ArrowUp' || directionKey === 'ArrowDown')) {
            isAligned = true;
          }
          // Logique ANGLE
          else if (orientation === 'ANGLE') {
            // Un angle n'est jamais "aligné" pour le mode auto, car on doit s'arrêter ou décider.
            isAligned = false;
            mismatchReason = "ANGLE_DETECTED";
          }
          else {
            mismatchReason = `MISMATCH (Dir:${directionKey} vs Line:${orientation})`;
          }
        }

        // 5. Calcul du vecteur de déplacement
        const PAN_STEP = 30; // Ou votre constante globale
        let dx = 0, dy = 0;

        if (directionKey === 'ArrowLeft') dx = PAN_STEP;
        if (directionKey === 'ArrowRight') dx = -PAN_STEP;
        if (directionKey === 'ArrowUp') dy = PAN_STEP;
        if (directionKey === 'ArrowDown') dy = -PAN_STEP;


        // --- BRANCHEMENT LOGIQUE ---

        if (isAligned) {
          // CAS A : SUCCÈS -> Mode Auto (Boucle)
          // ------------------------------------
          autoPanRef.current.consecutiveFailures = 0;

          viewportRef.current?.panBy(dx, dy);
          refreshLoupePosition();

          setTimeout(step, 60);
        }
        else if (
          autoPanCounter.current === 1 &&
          (mismatchReason === "NO_LINE" || mismatchReason === "ANGLE_DETECTED")
        ) {
          // CAS B : DÉMARRAGE MANUEL (Force un pas)
          // ---------------------------------------
          // Uniquement au premier tick (counter === 1).
          // Permet de démarrer dans le vide OU de sortir d'un angle.
          console.log(`[AutoPan] Manual Start Triggered: ${mismatchReason}`);

          viewportRef.current?.panBy(dx, dy);
          refreshLoupePosition();

          stopAutoPan("FALLBACK_MANUAL");
        }
        else if (mismatchReason === "ANGLE_DETECTED") {
          // CAS C : ARRÊT SUR OBSTACLE (Angle rencontré en route)
          // -----------------------------------------------------
          // Ici counter > 1. On vient de tomber sur un angle.
          // On s'arrête IMMÉDIATEMENT sans faire de panBy supplémentaire.
          console.log("[AutoPan] Angle detected during run -> Immediate Stop");
          stopAutoPan("ANGLE_HIT");
        }
        else {
          // CAS D : ECHEC / PERTE DE LIGNE (En cours de route)
          // --------------------------------------------------
          // Gestion de la tolérance pour les micro-coupures de détection
          autoPanRef.current.consecutiveFailures += 1;

          if (autoPanRef.current.consecutiveFailures < MAX_FAILURES) {
            console.log(`[AutoPan] Retry ${autoPanRef.current.consecutiveFailures}/${MAX_FAILURES}`);
            setTimeout(step, 100);
          } else {
            stopAutoPan(mismatchReason);
          }
        }

      } catch (e) {
        console.error("AutoPan Critical Error:", e);
        stopAutoPan("ERROR");
      }
    };

    // Helper interne
    const refreshLoupePosition = () => {
      let pos = lastMouseScreenPosRef.current;
      if (!pos || !pos.screenPos) {
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight / 2;
        pos = { screenPos: { x: cx, y: cy }, viewportPos: { x: cx, y: cy } };
        lastMouseScreenPosRef.current = pos;
      }
      updateSmartDetect(pos);
    };


    // Lancement
    step();

  }, [updateSmartDetect, stopAutoPan]);


  // --- PICK STACK (Tab cycles through the annotations under the click) ---
  // Identity of this editor instance in pickStackStore (two InteractionLayer
  // instances can be mounted, and the 3D editor records its own stack).
  const pickStackViewerRef = useRef({});

  // Plain selection click: remember every annotation stacked under the
  // cursor, topmost first. Must run BEFORE the selection is dispatched — the
  // selected annotation then moves to EditedObjectLayer, on top of the DOM.
  const recordPickStack = (event) => {
    const anns = annotationsRef.current || [];
    const items = collectAnnotationNodesAtClientPoint(event?.clientX, event?.clientY)
      .map((dataset) => {
        const annotation = anns.find((a) => a.id === dataset.nodeId);
        return {
          id: dataset.nodeId,
          type: "NODE",
          nodeId: dataset.nodeId,
          nodeType: dataset.nodeType,
          annotationType: dataset.annotationType,
          listingId: dataset.nodeListingId,
          annotationTemplateId: annotation?.annotationTemplateId,
          nodeContext: dataset.nodeContext,
          isMeshCell: annotation?.isMeshCell ?? false,
          parentAnnotationId: annotation?.parentAnnotationId ?? null,
          partId: null,
          partType: null,
        };
      });
    setPickStack({
      viewer: pickStackViewerRef.current,
      items,
      position: { x: event?.clientX, y: event?.clientY },
    });
  };

  // Tab / Shift+Tab: select the next annotation of the stack recorded by the
  // last click, when the single selected annotation is part of it. Returns
  // whether the key was consumed. Kept in a ref: the keydown listener below
  // is registered once.
  const cyclePickStackSelectionRef = useRef(null);
  cyclePickStackSelectionRef.current = (direction) => {
    if (selectedItems.length !== 1) return false;
    const current = selectedItems[0];
    if (current.type !== "NODE" || current.nodeType !== "ANNOTATION") return false;
    const next = getNextPickStackItem({
      viewer: pickStackViewerRef.current,
      currentId: current.id,
      direction,
    });
    if (!next) return false;

    const { item } = next;
    dispatch(setSelectedItem(item));
    dispatch(setShowAnnotationsProperties(true));

    // Toolbar anchored like a click on that annotation (local -> world -> screen).
    const annotation = (annotationsRef.current || []).find((a) => a.id === item.nodeId);
    const panelAnchor = annotation ? getAnnotationEditionPanelAnchor(annotation) : null;
    if (panelAnchor) {
      const pose = item.nodeContext === "BG_IMAGE" ? bgPose : getTargetPose();
      const screenPos = viewportRef.current?.worldToScreen(
        panelAnchor.x * pose.k + pose.x,
        panelAnchor.y * pose.k + pose.y
      );
      dispatch(setAnnotationToolbarPosition({ x: screenPos?.x, y: screenPos?.y }));
    }
    return true;
  };

  // --- A. GESTION DES CLAVIERS (Key Listeners) ---
  useEffect(() => {
    const handleKeyDown = async (e) => {
      // The PDF editor layer covers the editor: its keys (arrows, Delete,
      // letters...) must not act on the hidden map.
      if (selectPdfEditorOpen(store.getState())) return;
      // Hidden under the 3D editor while it draws: the 3D drawing owns the
      // keys (Escape would otherwise clear the selected face the line is cut
      // into, or leave the tool and clear the selection). Same in the
      // first-person walk: every key belongs to the walk controller (the
      // brush armed there sets no 3D drawing flag).
      if (
        !isActiveViewerRef.current &&
        (store.getState().threedEditor.drawingMode.active ||
          store.getState().threedEditor.walkMode?.active)
      )
        return;
      // Ctrl/Cmd+C from the text field of a selected FREE_TEXT with no text
      // selected: nothing to copy natively, so it copies the annotation
      // itself (NodeFreeTextStatic lets the event through in that case).
      const freeTextCopyAnnotationId =
        (e.ctrlKey || e.metaKey) &&
        (e.key === "c" || e.key === "C") &&
        e.target.tagName === "TEXTAREA" &&
        e.target.selectionStart === e.target.selectionEnd
          ? e.target.dataset?.freeTextAnnotationId
          : null;
      // Ignorer si l'utilisateur écrit dans un input texte
      if (!freeTextCopyAnnotationId && (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)) {
        console.log("Action: Key Pressed while typing");
        return;
      }
      const { selectedNode, selectedPointId, selectedPartId, selectedPointIds, selectedPartIds, onDeletePoint, onDeletePoints, onHideSegment, onHideSegments, onRemoveCut, permissions } = stateRef.current;
      const showSmartDetect = showSmartDetectRef.current;
      const enabledDrawingMode = enabledDrawingModeRef.current;

      // --- RECTANGLE placement: ← → rotate the rectangle being placed ---
      // (10° steps, Shift = 1°), instead of panning the camera; T turns it
      // by a quarter turn. Handled before the auto-repeat guard: holding an
      // arrow keeps turning it (T ignores the repeat).
      const isRectangleQuarterTurnKey =
        (e.key === "t" || e.key === "T") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey;
      if (
        isActiveViewerRef.current &&
        rectanglePlacementRotationRef &&
        (e.key === "ArrowLeft" ||
          e.key === "ArrowRight" ||
          isRectangleQuarterTurnKey) &&
        RECTANGLE_PLACEMENT_MODES.includes(enabledDrawingMode) &&
        newAnnotationRef.current?.type === "RECTANGLE"
      ) {
        e.preventDefault();
        if (isRectangleQuarterTurnKey && e.repeat) return;
        const step = isRectangleQuarterTurnKey
          ? RECTANGLE_QUARTER_TURN_DEG
          : e.shiftKey
            ? RECTANGLE_ROTATE_FINE_STEP_DEG
            : RECTANGLE_ROTATE_STEP_DEG;
        rectanglePlacementRotationRef.current =
          (rectanglePlacementRotationRef.current || 0) +
          (e.key === "ArrowLeft" ? -step : step);
        if (lastPreviewPosRef.current) {
          drawingLayerRef.current?.updatePreview(lastPreviewPosRef.current);
        }
        return;
      }

      if (e.repeat) return;

      // The single selected DOOR opening (drawingShape OPENING, openingType
      // DOOR) the Tab / S hotkeys act on, or null. Same guard cascade as the
      // "Évider" E shortcut: active viewer, no drawing tool, no paste mode,
      // exactly one selected annotation node, no sub-selected point, and
      // edit rights on it.
      const getSelectedDoorForHotkey = () => {
        if (!isActiveViewerRef.current) return null;
        if (e.ctrlKey || e.metaKey || e.altKey) return null;
        if (enabledDrawingModeRef.current) return null;
        if (pasteClipboardRef.current) return null;
        if (selectedNode?.nodeType !== "ANNOTATION") return null;
        if (selectedAnnotationsForCopyRef.current?.length !== 1) return null;
        if (selectedPointId) return null;
        const ann = selectedAnnotationRef.current;
        if (!ann?.id || ann.id !== selectedNode?.nodeId) return null;
        if (!isOpeningAnnotation(ann)) return null;
        if (getOpeningType(ann) !== "DOOR") return null;
        if (!permissions.canEditAnnotation(ann.id)) return null;
        return ann;
      };

      // Commits the in-progress drawing for the standard click/strip/brush
      // modes. Returns true when the mode was commit-capable — shared by the
      // Enter and Escape branches so both keys finish the drawing.
      const commitInProgressDrawing = () => {
        if (!["CLICK", "POLYLINE_CLICK", "POLYGON_CLICK", "CUT_CLICK", "SPLIT_CLICK", "STRIP", "BRUSH", "COMPLETE_ANNOTATION"].includes(enabledDrawingModeRef.current)) {
          return false;
        }
        if (enabledDrawingModeRef.current === "COMPLETE_ANNOTATION" && completeAnnotationRef.current) {
          commitPolyline(null, {
            completeAnnotationId: completeAnnotationRef.current.id,
            startPointId: completeStartPointRef.current,
            endPointId: null,
          });
          completeAnnotationRef.current = null;
          completeStartPointRef.current = null;
        } else {
          commitPolyline();
        }
        return true;
      };

      // --- LOCALIZED_REPAIR: A/L/T/S override the repair type. Handled before
      // the generic switch so it doesn't collide with the global 'a'/'s' detect
      // shortcuts. Recomputes the proposal on the current selection. ---
      if (enabledDrawingModeRef.current === "LOCALIZED_REPAIR") {
        const repairKey = e.key?.toLowerCase();
        const nextRepairMode = REPAIR_KEY_TO_MODE[repairKey];
        if (nextRepairMode) {
          e.preventDefault();
          dispatch(setRepairMode(nextRepairMode));
          repairModeRef.current = nextRepairMode;
          recomputeRepairProposal();
          return;
        }
      }

      // --- OPENING_SEGMENT: S swaps the endpoint held by the mouse, R rotates
      // the free-mode segment by 45°. Handled before the generic switch so the
      // global 's' (smart detect) shortcut doesn't collide. ---
      if (
        enabledDrawingMode === "OPENING_SEGMENT" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const openingKey = e.key?.toLowerCase();
        if (openingKey === "s" || openingKey === "r") {
          e.preventDefault();
          if (openingKey === "s") {
            openingAnchorEndRef.current =
              openingAnchorEndRef.current === "start" ? "end" : "start";
          } else {
            openingFreeAngleRef.current =
              (openingFreeAngleRef.current + 45) % 360;
          }
          if (openingLastCursorRef.current) {
            updateOpeningPreviewRef.current?.(openingLastCursorRef.current);
          }
          return;
        }
      }

      // Shift outside drawing starts a selection (lasso / shift+click). Hide
      // any visible snap helper so it can't intercept the next click.
      if (e.key === "Shift" && !enabledDrawingMode) {
        snappingLayerRef.current?.update(null);
      }

      // --- Ctrl/Cmd+Z while drawing: remove the LAST placed point instead of
      // running the global db undo (useUndo is suspended while a drawing tool
      // is active). Escape still drops the whole in-progress geometry. ---
      if (
        isActiveViewerRef.current &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        (e.key === "z" || e.key === "Z")
      ) {
        if (!enabledDrawingMode) return; // no tool → global undo handles it
        const pts = drawingPointsRef.current || [];
        // Nothing placed yet: the global undo handles it too (Ctrl+Z right
        // after a commit undoes the annotation just drawn — see the undo
        // blocker registered next to isActiveViewerRef).
        if (pts.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const next = pts.slice(0, -1);
        setDrawingPoints(next);
        drawingPointsRef.current = next;
        // Push fresh points to DrawingLayer so updatePreview reads them.
        drawingLayerRef.current?.setPoints?.(next);
        if (next.length === 0) {
          // Back to a clean click cycle — same cleanup as the mid-drawing
          // Escape branch, minus dropping the tool itself.
          clearRectBuffers();
          setCutHostId(null);
          completeAnnotationRef.current = null;
          completeStartPointRef.current = null;
          drawingLayerRef.current?.clearPreview?.();
          segmentLengthBadgeRef.current?.hide();
        } else if (lastPreviewPosRef.current) {
          requestAnimationFrame(() => {
            drawingLayerRef.current?.updatePreview(lastPreviewPosRef.current);
          });
        }
        return;
      }

      // --- Copy/paste: Ctrl/Cmd+C captures the selected annotation as a
      // paste-clipboard snapshot. Only fires on the active viewer.
      // Under the 3D editor the copy is the 3D one
      // (useCopyAnnotationHotkeyThreed).
      if (
        isActiveViewerRef.current &&
        !isThreedFamilyViewerKey(selectEffectiveViewerKey(store.getState())) &&
        (e.ctrlKey || e.metaKey) &&
        (e.key === "c" || e.key === "C")
      ) {
        // A read-only footprint (annotation of another base map shown on
        // this one, projection…) is copied as a plain annotation of this
        // base map: its markers must never reach the pasted row.
        const anns = (selectedAnnotationsForCopyRef.current || []).map((a) => {
          const source = prepareFootprintCloneSource(a, {
            baseMapId: a?.baseMapId,
          });
          // Text being typed (not saved yet): the copy takes what is on
          // screen, not the last saved value.
          return freeTextCopyAnnotationId && a?.id === freeTextCopyAnnotationId
            ? { ...source, textContent: e.target.value }
            : source;
        });
        if (!anns.length) return;
        const supportedAnns = anns.filter((a) =>
          PASTE_SUPPORTED_TYPES.includes(a?.type),
        );
        if (!supportedAnns.length) {
          dispatch(setToaster({
            message: `Copy/paste not yet supported for "${anns[0]?.type}"`,
            severity: "info",
          }));
          return;
        }
        e.preventDefault();

        // Geometry snapshot (pixel-image space) + group center + the scale
        // of the map the copy was taken on — see buildPasteClipboard.
        const pasteClipboard = buildPasteClipboard(
          supportedAnns,
          meterByPxRef.current,
        );
        if (!pasteClipboard) return;

        dispatch(setPasteClipboard(pasteClipboard));
        // The clipboard now holds a full snapshot — drop the live selection
        // so the copied annotations are no longer selected (mirrors Escape).
        dispatch(clearSelection());
        dispatch(setSelectedEntityId(null));
        return;
      }

      // --- Select all: Ctrl/Cmd+A selects every annotation currently visible
      // on the active viewer. Builds the same NODE/ANNOTATION items the lasso
      // produces. Skipped while drawing or in paste mode so it can't hijack
      // those flows; preventDefault stops the browser's native select-all.
      if (
        isActiveViewerRef.current &&
        !enabledDrawingMode &&
        !pasteClipboardRef.current &&
        (e.ctrlKey || e.metaKey) &&
        (e.key === "a" || e.key === "A")
      ) {
        e.preventDefault();
        // Keep only real user annotations: template-backed ones (carrying an
        // annotationTemplateId from the PopperMapListings) and templateless
        // draws (« Sans gabarit », isTemplateless). This drops any helper
        // overlay that isn't a user-selectable annotation.
        //
        // Also re-apply the layer-visibility filter so the selection can never
        // include annotations on a hidden layer. This mirrors useAnnotationsV2's
        // filter but WITHOUT its isBaseMapAnnotation bypass, so base-map
        // annotations sitting on a hidden layer are excluded from the selection
        // too (they would otherwise leak in via that bypass).
        const hiddenSet = new Set(hiddenLayerIdsRef.current);
        const visibleAnns = (annotationsRef.current || []).filter((ann) => {
          if (!ann?.annotationTemplateId && !isTemplatelessAnnotation(ann))
            return false;
          if (ann.hidden) return false;
          // generated by a system instance: selected through its source
          if (ann.systemSourceAnnotationId) return false;
          if (ann.layerId) return !hiddenSet.has(ann.layerId);
          return showAnnotationsWithoutLayerRef.current;
        });
        const items = visibleAnns.map((ann) => ({
          id: ann.id,
          nodeId: ann.id,
          type: "NODE",
          nodeType: "ANNOTATION",
          annotationType: ann?.type,
          listingId: ann?.listingId,
          annotationTemplateId: ann?.annotationTemplateId,
          pointId: null,
          partId: null,
          partType: null,
        }));
        dispatch(setSelectedItems(items));
        return;
      }

      // --- Paste mode: I = flip, R = rotate 90°. Only fires when a
      // paste-clipboard is active and the viewer is the active one.
      if (
        isActiveViewerRef.current &&
        pasteClipboardRef.current &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        if (e.key === " " && pasteDetectionCommitPendingRef.current) {
          e.preventDefault();
          return;
        }
        // Existing candidates take priority and reach the validation handlers
        // below. Only an empty result falls back to a fresh local search,
        // including when GLOBAL detection has not found a candidate.
        if (e.key === " " && isCopiedSegment(pasteClipboardRef.current) &&
          !detectedPatternMatchesRef.current?.matches?.length &&
          !detectedSimilarStripsRef.current?.strips?.length) {
          e.preventDefault();
          const clipboard = pasteClipboardRef.current;
          const pasteTransform = { ...pasteTransformRef.current };
          const baseMap = calibrationBaseMapRef.current;
          const screen = lastMouseScreenPosRef.current?.screenPos;
          const world = screen && viewportRef.current?.screenToWorld(screen.x, screen.y);
          const position = world ? toLocalCoords(world) : lastPasteLocalPosRef.current;
          if (!position || !baseMap) return;
          const imageScale = baseMapImageScaleRef.current || 1;
          const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
          const imageData = ensureFullImageData();
          if (!imageData) return;
          pasteDetectionCommitPendingRef.current = true;
          patternRequestRef.current++;
          detectedPatternMatchesRef.current = null;
          transientDetectedPatternRef.current?.clear();
          syncSmartDetectionPresent();
          try {
            // Rebuild from the current visible annotations, including writes
            // whose live-query refresh has not reached the renderer yet.
            // Only bands (segments already drawn) hide pixels: a surface
            // polygon along or over the wall must not blind the search.
            const baseMapAnnotations = [...(annotationsRef.current || []), ...recentPasteAnnotationsRef.current.values()]
              .filter((ann) => ann.baseMapId === baseMap.id);
            const debug = localStorage.getItem("debugSegmentPaste") === "1";
            const options = {
              clipboard, pasteTransform, imageData, imageScale, imageOffset,
              baseMapId: baseMap.id,
              meterByPx: meterByPxRef.current ?? 0,
              cursorImgPx: { x: (position.x - imageOffset.x) / imageScale,
                y: (position.y - imageOffset.y) / imageScale },
              exclusionMask: buildExclusionMask(
                baseMapAnnotations.filter((ann) => ann.type === "STRIP" || ann.type === "POLYLINE"),
                { width: imageData.width, height: imageData.height },
                imageScale, imageOffset, meterByPxRef.current ?? 0,
              ),
              debug,
            };
            const { merge, exactCopy } = pasteSegmentOptionsRef.current || {};
            const canEditAnnotation = (id) => permissions.canEditAnnotation(id, { silent: true });
            const plan = prepareCopiedSegmentCreation({
              ...options,
              exactCopy,
              merge,
              annotations: baseMapAnnotations,
              canEditAnnotation,
            });
            if (debug) {
              // Replayable under node: copy(JSON.stringify(window.__lastSegmentPasteCase))
              window.__lastSegmentPasteCase = buildSegmentPasteDebugCase(options, plan);
              console.info("[segmentPaste]", plan.reason ?? "created", plan.trace);
            }
            if (!plan.match) {
              const message = plan.reason === "UNSUPPORTED_REFERENCE"
                ? "Cette copie ne peut pas servir de référence ici (bande de moins de 2 px sur ce fond de plan, ou copiée depuis un autre fond de plan)."
                : plan.reason === "TOO_SHORT"
                  ? "Tronçon trop court à cet endroit pour créer un segment."
                  : plan.reason === "NO_SIGNATURE"
                    ? "Aucun dessin identique à la copie autour de la souris (R pour pivoter la copie)."
                  : "Aucune bande de cette largeur et de cette orientation autour de la souris (R pour pivoter la copie).";
              dispatch(setToaster({ message, severity: "info" }));
              return;
            }
            const created = await createAnnotationsFromDetectedMatchesRef.current({
              matches: [plan.match], junctionEdits: plan.junctionEdits,
              clipboard, pasteTransform, baseMap, activeLayerId: activeLayerIdRef.current,
            });
            for (const ann of created) recentPasteAnnotationsRef.current.set(ann.id, {
              ...ann, points: plan.match.placedPoints.map((p, i) => ({ ...p, id: ann.points[i].id })),
            });
            // « Fusionner »: the new segment is absorbed by the walls of the
            // same template and width whose end it touches.
            if (merge && created.length && plan.mergePartnerIds?.length) {
              const [ann] = created;
              const meterByPx = meterByPxRef.current ?? 0;
              const { survivor } = await mergeCreatedSegmentService({
                created: {
                  ...clipboard.items[0].annotation,
                  ...ann,
                  points: plan.match.placedPoints.map((p, i) => ({ ...ann.points[i], x: p.x, y: p.y })),
                },
                annotations: baseMapAnnotations.filter((other) => canEditAnnotation(other.id)),
                imageSize: baseMap.getImageSize(),
                meterByPx,
                reachPx: getSegmentMergeReachPx(clipboard.items[0].annotation, meterByPx),
                dispatch,
              });
              if (survivor) {
                recentPasteAnnotationsRef.current.delete(ann.id);
                recentPasteAnnotationsRef.current.set(survivor.id, survivor);
              }
            }
          } catch (error) {
            console.warn("[segmentPaste] creation failed", error);
            dispatch(setToaster({ message: "Le segment n’a pas pu être créé.", severity: "error" }));
          } finally {
            pasteDetectionCommitPendingRef.current = false;
            patternExclusionMaskRef.current = null;
          }
          return;
        }
        if (e.key === "i" || e.key === "I") {
          e.preventDefault();
          dispatch(flipPasteClipboardX());
          return;
        }
        if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          dispatch(rotatePasteClipboard());
          return;
        }
        // A / S — toggle the pattern detection sub-mode. The actual
        // detection run is centralized in a paste-detection effect so the
        // panel switches and the keyboard stay in sync. Pattern detection is
        // single-template only: ignore when multiple annotations are copied.
        const singleTemplate =
          pasteClipboardRef.current?.items?.length === 1;
        if (singleTemplate && (e.key === "a" || e.key === "A")) {
          e.preventDefault();
          dispatch(
            setPasteDetectionMode(
              pasteDetectionModeRef.current === "GLOBAL" ? null : "GLOBAL",
            ),
          );
          return;
        }
        if (singleTemplate && (e.key === "s" || e.key === "S")) {
          e.preventDefault();
          dispatch(
            setPasteDetectionMode(
              pasteDetectionModeRef.current === "HOVER" ? null : "HOVER",
            ),
          );
          return;
        }
        // Keep J as an alias for the unified hover option.
        if (
          (e.key === "j" || e.key === "J") &&
          isPasteAdjustEligible(pasteClipboardRef.current)
        ) {
          e.preventDefault();
          dispatch(
            setPasteDetectionMode(
              pasteDetectionModeRef.current === "HOVER" ? null : "HOVER",
            ),
          );
          return;
        }
      }

      // --- « Pinceau » armed in 2D (template brush): D toggles the
      // « Dupliquer l'annotation cible » switch of the drawing helper.
      // Before the switch below so the loupe D (case 'd') never runs for the
      // brush. Active viewer only: the hidden 2D layer under the 3D editor
      // must not react (there the brush paints parts).
      if (
        isActiveViewerRef.current &&
        !pasteClipboardRef.current &&
        (e.key === "d" || e.key === "D") &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        enabledDrawingModeRef.current === "MESH_BRUSH"
      ) {
        e.preventDefault();
        dispatch(
          setTemplateBrushDuplicateTarget(!templateBrushDuplicateTargetRef.current)
        );
        return;
      }

      // --- SEGMENT tool hover detection: D ("direction") cycles the
      // detection direction auto → vertical → horizontal → auto. The Redux
      // state drives both the panel row and the displayed candidate (via the
      // segmentSnapDirection effect). R is taken by the rectangle tool.
      if (
        isActiveViewerRef.current &&
        !pasteClipboardRef.current &&
        (e.key === "d" || e.key === "D") &&
        SEGMENT_SNAP_MODES.includes(enabledDrawingModeRef.current) &&
        smartDetectEnabledRef.current
      ) {
        e.preventDefault();
        const cur = segmentAdjustPreferredAxisRef.current;
        const next = cur === null ? "V" : cur === "V" ? "H" : null;
        segmentAdjustPreferredAxisRef.current = next;
        dispatch(setSegmentSnapDirection(next));
        return;
      }

      // --- Typed thickness / height entry: E → épaisseur (strokeWidth),
      // H → hauteur (height). Same keyboard mechanism as the rectangle X/Y dims
      // below, but the parsed value live-patches the draft (newAnnotation) instead
      // of moving geometry — so the existing Ep. / ht. toolbar fields double as the
      // live display. Only the active viewer reacts (window-scoped listener), and
      // the letters only capture when their field is actually shown, so this never
      // shadows the "Évider" E shortcut (which is gated on NOT drawing). ---
      if (
        isActiveViewerRef.current &&
        enabledDrawingMode &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const naDraft = newAnnotationRef.current;
        const { showThickness, showHeight } = getDraftFieldVisibility(
          naDraft,
          enabledDrawingMode,
        );
        // Enter capture on the field letter (only when that field is shown).
        if ((e.key === "e" || e.key === "E") && showThickness) {
          e.preventDefault();
          setMetricField("strokeWidth");
          return;
        }
        if ((e.key === "h" || e.key === "H") && showHeight) {
          e.preventDefault();
          setMetricField("height");
          return;
        }
        // Accumulate / commit while a metric field is being typed.
        const metricField = metricInputFieldRef.current;
        if (metricField) {
          const applyMetric = (val) => {
            dispatch(patchNewAnnotation({ [metricField]: val }));
            // Persist for the next draw of this template (mirrors the toolbar's
            // rememberDraftProps) so a typed width / height sticks across draws.
            const templateId = naDraft?.annotationTemplateId;
            if (templateId && val != null) {
              dispatch(
                setDraftPropsForTemplate({
                  templateId,
                  props: { [metricField]: val },
                }),
              );
            }
          };
          if (/^[0-9.,]$/.test(e.key)) {
            e.preventDefault();
            applyMetric(appendToMetricBuffer(e.key === "," ? "." : e.key));
            return;
          }
          if (e.key === "Backspace") {
            e.preventDefault();
            applyMetric(deleteFromMetricBuffer());
            return;
          }
          if (e.key === " ") {
            e.preventDefault();
            return;
          }
          // Enter / Escape leave capture (the value is already applied live)
          // WITHOUT committing / dropping the in-progress drawing.
          if (e.key === "Enter" || e.key === "Escape") {
            e.preventDefault();
            clearMetricInput();
            return;
          }
        }
      }

      // --- Rectangle typed X/Y dimensions (after first corner placed) ---
      // Window-scoped listener — only the active viewer should react,
      // otherwise duplicate viewers (e.g. main + BASE_MAPS) double-capture each key.
      const isRectangleSecondPhase =
        isActiveViewerRef.current &&
        ["RECTANGLE", "POLYLINE_RECTANGLE", "POLYGON_RECTANGLE", "CUT_RECTANGLE", RECTANGLE_FILL_ZONE_MODE, "REVOLUTION_AXIS_SECTION"].includes(enabledDrawingMode) &&
        drawingPointsRef.current?.length === 1;

      // --- RECTANGLE annotation placed in one click: the same X / Y typed
      // dimensions, available at once (nothing is placed before the click),
      // plus A = next anchor held by the cursor, R = quarter turn (Lx / Ly
      // swapped inside the placement frame).
      const isRectangleOneClickPhase =
        isActiveViewerRef.current &&
        isRectangleOneClickPlacement(enabledDrawingMode, newAnnotationRef.current);

      if (isRectangleOneClickPhase && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "a" || e.key === "A") {
          e.preventDefault();
          dispatch(setRectPlacementAnchor(
            getNextRectanglePlacementAnchorKey(store.getState().mapEditor.rectPlacementAnchor)
          ));
          return;
        }
        if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          dispatch(setRectPlacementQuarterTurned(
            !store.getState().mapEditor.rectPlacementQuarterTurned
          ));
          return;
        }
      }

      if ((isRectangleSecondPhase || isRectangleOneClickPhase) && e.key !== "Escape") {
        // RECTANGLE annotation: a dimension locked by the template cannot be
        // typed.
        // (not the zone of « Texturer une zone »: its sides are free)
        const rectLocks =
          newAnnotationRef.current?.type === "RECTANGLE" &&
          enabledDrawingMode !== RECTANGLE_FILL_ZONE_MODE
            ? getRectangleSizeLocks(newAnnotationRef.current)
            : null;
        // Axis switching (also resets the targeted buffer)
        if (e.key === "x" || e.key === "X") {
          e.preventDefault();
          if (!rectLocks?.lockedWidth) setRectAxis("x");
          return;
        }
        if (e.key === "y" || e.key === "Y") {
          e.preventDefault();
          if (!rectLocks?.lockedHeight) setRectAxis("y");
          return;
        }
        // The remaining keys only act when an axis is currently selected
        if (rectCurrentAxisRef.current) {
          // Sign toggle
          if (e.key === "-") {
            e.preventDefault();
            toggleRectBufferSign();
            return;
          }
          // Digit / dot / comma → append to current axis buffer
          if (/^[0-9.,]$/.test(e.key)) {
            e.preventDefault();
            appendToRectBuffer(e.key === "," ? "." : e.key);
            return;
          }
          // Backspace → erase last char of current axis buffer
          if (e.key === "Backspace") {
            e.preventDefault();
            deleteFromRectBuffer();
            return;
          }
          // Space → silent separator
          if (e.key === " ") {
            e.preventDefault();
            return;
          }
        }
        // 1-click tool: Enter only ends the entry (the click places).
        if (isRectangleOneClickPhase) {
          if (e.key === "Enter" && rectCurrentAxisRef.current) {
            e.preventDefault();
            setRectAxis(null);
            return;
          }
        }
        // Enter → commit with typed dims (missing axis falls back to mouse)
        else if (e.key === "Enter") {
          const metrics = rectMetricsRef.current || {};
          if (metrics.rectX != null || metrics.rectY != null) {
            e.preventDefault();
            const lastPoint = drawingPointsRef.current[0];
            const mbp = meterByPxRef.current;
            const hasScale = Number.isFinite(mbp) && mbp > 0;
            const mPerPx = hasScale ? mbp : 1;
            const fallbackPos = lastPreviewPosRef.current || lastPoint;
            // Section axis: X / Y are the half base / height, never rotated.
            const angleDeg =
              enabledDrawingMode === "REVOLUTION_AXIS_SECTION"
                ? 0
                : orthoSnapAngleOffsetRef.current || 0;
            let finalPos;
            if (newAnnotationRef.current?.type === "RECTANGLE") {
              finalPos = getRectangleSecondCorner(lastPoint, fallbackPos);
            } else if (enabledDrawingMode !== "REVOLUTION_AXIS_SECTION") {
              // POLYGON / POLYLINE / CUT: typed dims are magnitudes, the
              // cursor picks the quadrant (same maths as the preview).
              finalPos = getDrawnRectangleFromTwoPoints({
                p1: lastPoint,
                p2: fallbackPos,
                orthoSnapAngleOffset: orthoSnapAngleOffsetRef.current,
                meterByPx: mbp,
                metrics,
              }).corners[2];
            } else if (angleDeg === 0) {
              finalPos = {
                x: metrics.rectX != null ? lastPoint.x + metrics.rectX / mPerPx : fallbackPos.x,
                y: metrics.rectY != null ? lastPoint.y + metrics.rectY / mPerPx : fallbackPos.y,
              };
            } else {
              const theta = (-angleDeg * Math.PI) / 180;
              const cos = Math.cos(theta);
              const sin = Math.sin(theta);
              const fdx = fallbackPos.x - lastPoint.x;
              const fdy = fallbackPos.y - lastPoint.y;
              const projX = fdx * cos + fdy * sin;
              const projY = -fdx * sin + fdy * cos;
              const dx_local = metrics.rectX != null ? metrics.rectX / mPerPx : projX;
              const dy_local = metrics.rectY != null ? metrics.rectY / mPerPx : projY;
              finalPos = {
                x: lastPoint.x + dx_local * cos - dy_local * sin,
                y: lastPoint.y + dx_local * sin + dy_local * cos,
              };
            }
            const nextPoints = [lastPoint, finalPos];
            setDrawingPoints(nextPoints);
            drawingPointsRef.current = nextPoints;
            commitPolyline();
            clearRectBuffers();
            return;
          }
        }
      }

      switch (e.key) {
        // 1. ESCAPE : Reset Selection
        case 'Escape':
          console.log("Action: Reset Selection & Tool");

          // « Pièce » tool: Escape first cancels the rectangle being drawn.
          if (roomFirstPointRef.current) {
            resetRoomDraft();
            e.stopPropagation();
            return;
          }

          // Paste mode trumps everything: just exit cleanly without resetting
          // unrelated drawing/selection state.
          if (pasteClipboardRef.current) {
            dispatch(clearPasteClipboard());
            pastePreviewLayerRef.current?.clearPreview();
            pasteDetectionModeRef.current = null;
            pasteDetectImageDataRef.current = null;
            clearPatternDetection();
            e.stopPropagation();
            return;
          }

          // Pending « Répétition du motif »: Escape only drops it.
          if (enabledDrawingMode && store.getState().mapEditor.patternRepeatBuffer) {
            dispatch(clearPatternRepeatBuffer());
            e.stopPropagation();
            return;
          }

          if (selectedPartId) {
            dispatch(setSubSelection({ partId: null }));
            e.stopPropagation();
            return;
          }

          if (selectedPointId && selectedNode?.nodeId) {
            console.log("Action: Deselect Point");
            dispatch(setSubSelection({ pointId: null }));
            e.stopPropagation(); // Empêcher le resetNewAnnotation
            return;
          }

          // Cancel anchor pick mode if active
          if (anchorSourceAnnotationIdRef.current) {
            dispatch(setAnchorSourceAnnotationId(null));
            e.stopPropagation();
            return;
          }

          // Cancel subtraction pick mode if active
          if (subtractSourceAnnotationIdRef.current) {
            dispatch(setSubtractSourceAnnotationId(null));
            e.stopPropagation();
            return;
          }

          // Cancel reverse subtraction pick mode if active
          if (subtractTargetAnnotationIdRef.current) {
            dispatch(setSubtractTargetAnnotationId(null));
            e.stopPropagation();
            return;
          }

          // Cancel the « Extruder le long d'une ligne » pick mode if active
          if (sweepProfileAnnotationIdRef.current) {
            dispatch(setSweepProfileAnnotationId(null));
            e.stopPropagation();
            return;
          }

          // « Dessin libre »: Escape drops the trace being drawn (with no
          // trace, it quits the tool as usual).
          if (
            isFreehandDrawingMode(enabledDrawingModeRef.current) &&
            cancelFreehandStrokeRef.current()
          ) {
            e.stopPropagation();
            return;
          }

          // Highlighter tools: Escape commits the strokes, same as Enter
          // (with no stroke, it quits the tool as usual).
          if (
            isHighlightStrokeMode(enabledDrawingModeRef.current) &&
            commitHighlightStrokesRef.current()
          ) {
            e.stopPropagation();
            return;
          }

          // Cancel business-object link mode if active
          if (linkingBusinessObjectIdRef.current) {
            dispatch(setLinkingBusinessObjectId(null));
            e.stopPropagation();
            return;
          }

          // Cancel work-package link mode if active
          if (linkingWorkPackageIdRef.current) {
            dispatch(setLinkingWorkPackageId(null));
            e.stopPropagation();
            return;
          }

          // Abort an in-flight GLOBAL smart-detect run (spinner phase) without
          // clearing the rest of the drawing state.
          if (globalDetectionAbortRef.current) {
            globalDetectionAbortRef.current.abort();
            globalDetectionAbortRef.current = null;
            screenCursorRef.current?.hideSpinner();
            dispatch(setGlobalDetectionRunning(false));
            e.stopPropagation();
            return;
          }

          // Abort an in-flight SURFACE_DROP "Utiliser les contours" run.
          if (surfaceOutlineAbortRef.current) {
            surfaceOutlineAbortRef.current.abort();
            surfaceOutlineAbortRef.current = null;
            surfaceOutlineRunningRef.current = false;
            screenCursorRef.current?.hideSpinner();
            e.stopPropagation();
            return;
          }

          // Dismiss a pending GLOBAL feature set (post-run, awaiting Space)
          // without leaving the drawing tool.
          if (detectedGlobalFeaturesRef.current) {
            detectedGlobalFeaturesRef.current = null;
            transientDetectedStripsRef.current?.clear();
            syncSmartDetectionPresent();
            e.stopPropagation();
            return;
          }

          // Dismiss a pending localized-repair proposal without leaving the
          // tool (so the user can draw another selection rectangle).
          if (repairProposalRef.current || repairSelectionRef.current) {
            clearRepairProposal();
            e.stopPropagation();
            return;
          }

          // Mid-drawing: Escape commits the in-progress annotation, same as
          // Enter, for the standard click/strip/brush modes. Other modes
          // (rectangle, segment, circle…) keep the old behavior: reset the
          // in-progress points and stay in the tool.
          {
            const isBrushing =
              enabledDrawingModeRef.current === "BRUSH" &&
              brushPathRef.current?.length > 0;
            if (enabledDrawingMode && (drawingPointsRef.current?.length > 0 || isBrushing)) {
              // A surface cut trace is dropped, never cut (Enter cuts).
              const committed =
                !isSurfaceCutDraft(newAnnotationRef.current) &&
                commitInProgressDrawing();
              if (!committed) {
                setDrawingPoints([]);
                drawingPointsRef.current = [];
                clearRectBuffers();
              }
              e.stopPropagation();
              return;
            }
          }

          // CHANGE_STYLE: Escape only leaves the mode, the selection it
          // built is kept (same contract as the X of the helper panel,
          // useExitDrawingMode).
          if (enabledDrawingMode === "CHANGE_STYLE") {
            dispatch(setEnabledDrawingMode(null));
            e.stopPropagation();
            return;
          }

          // OFFSET (« Offset » command): Escape leaves the mode — with a
          // line picked, OffsetLayer2d consumed the key and went back to the
          // pick step instead.
          if (enabledDrawingMode === OFFSET_MODE) {
            dispatch(setEnabledDrawingMode(null));
            e.stopPropagation();
            return;
          }

          // HIDE_ANNOTATION: Escape only leaves the mode — the registry of
          // hidden items is kept (it is emptied from the command's dropdown).
          if (enabledDrawingMode === HIDE_ANNOTATION_MODE) {
            dispatch(setEnabledDrawingMode(null));
            e.stopPropagation();
            return;
          }

          // NOMENCLATURE_ITEM: Escape first drops the pending 1st click
          // (the annotation to point at), then leaves the mode.
          if (enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
            if (!cancelNomenclatureItemStep()) {
              dispatch(setEnabledDrawingMode(null));
            }
            e.stopPropagation();
            return;
          }

          // AUTO_LINE (« Ligne auto »): Escape first drops the flashing
          // candidates, then leaves the mode.
          if (isAutoWallMode(enabledDrawingMode)) {
            if (detectedSimilarStripsRef.current) {
              detectedSimilarStripsRef.current = null;
              transientDetectedStripsRef.current?.clear();
              syncSmartDetectionPresent();
            } else {
              dispatch(setEnabledDrawingMode(null));
            }
            e.stopPropagation();
            return;
          }

          // COPY_ANNOTATION_STYLE: Escape only leaves the brush, the
          // selection (its source annotation) is kept.
          if (enabledDrawingMode === COPY_ANNOTATION_STYLE_MODE) {
            dispatch(setEnabledDrawingMode(null));
            e.stopPropagation();
            return;
          }

          // Reset split polyline state if active
          onSplitPolylineResetRef.current?.();

          // setSelectedPointId(null); // Removed
          resetNewAnnotation();
          clearRectBuffers();
          dispatch(setEnabledDrawingMode(null));
          dispatch(clearSelection()); // Replaces setSelectedNode(null) etc.
          clearPickStack();
          // dispatch(setSelectedNode(null)); 
          // dispatch(setSelectedNodes([])); 

          dispatch(setTempAnnotations([]));
          dispatch(setSelectedEntityId(null));

          setHiddenAnnotationIds([]);
          setDrawingPoints([]);
          setBrushPath([]);
          setCutHostId(null);
          completeAnnotationRef.current = null;
          completeStartPointRef.current = null;

          setShowSmartDetect(false);

          if (transientDetectedShapeLayerRef.current) {
            transientDetectedShapeLayerRef.current.updateShape(null);
          }
          // Clear ortho paths detection
          detectedOrthoPathsRef.current = null;
          committedOrthoSegmentsRef.current = [];
          transientOrthoPathsRef.current?.clear();
          // Clear polygon detection
          detectedPolygonRef.current = null;
          // Clear detected similar strips + global features (share the
          // same transient layer for the green flash preview).
          detectedSimilarStripsRef.current = null;
          detectedGlobalFeaturesRef.current = null;
          segmentAdjustRef.current = null;
          if (segmentAdjustPreferredAxisRef.current !== null) {
            segmentAdjustPreferredAxisRef.current = null;
            dispatch(setSegmentSnapDirection(null));
          }
          transientDetectedStripsRef.current?.clear();
          cachedDetectImageUrlRef.current = null;
          transientDetectedPolygonRef.current?.clear();
          // « Auto » tool: drop the candidates waiting for Space
          clearColorDetectCandidatesRef.current();
          detectedShapeRef.current = null;
          // Clear localized-repair selection + proposal.
          repairSelectionRef.current = null;
          repairProposalRef.current = null;
          transientRepairProposalRef.current?.clear();
          syncSmartDetectionPresent();
          break;

        case 'd':
          // SEGMENT tool: D is the direction toggle (handled upstream when a
          // candidate exists) — never open the loupe overlay in that mode.
          if (SEGMENT_SNAP_MODES.includes(enabledDrawingModeRef.current)) break;

          const mousePos = lastMouseScreenPosRef.current;
          setShowSmartDetect(true);
          updateSmartDetect(mousePos);
          break;

        case 'o':
        case 'O':
          if (enabledDrawingModeRef.current === "POLYGON_CLICK") {
            e.preventDefault();
            dispatch(setAutoOffsetsOnCommit(!autoOffsetsOnCommitRef.current));
          }
          break;

        case ' ':
          // --- COLOR_DETECT (« Auto »): create the flashing candidates ---
          if (enabledDrawingModeRef.current === COLOR_DETECT_MODE) {
            e.preventDefault();
            commitColorDetectCandidates();
            return;
          }

          // --- ROOM_CLICK (« Pièce »): commit the candidate room ---
          if (enabledDrawingModeRef.current === "ROOM_CLICK") {
            e.preventDefault();
            const candidate = roomCandidateRef.current;
            if (candidate?.points?.length >= 3) {
              const points = candidate.points;
              resetRoomDraft();
              onCommitDrawingRef.current({
                points,
                options: { closeLine: true },
              });
            } else {
              const messages = {
                NOT_READY:
                  "Analyse du fond de plan en cours (ou fond de plan sans image) : réessayez dans un instant.",
                NO_SCALE:
                  "L'outil Pièce a besoin de l'échelle du fond de plan : définissez-la d'abord.",
                SEED_ON_WALL:
                  "Placez le curseur à l'intérieur de la pièce, pas sur une paroi.",
                SEED_ON_ANNOTATION:
                  "Cette zone est déjà couverte par une annotation.",
                TOO_SMALL: "Le rectangle tracé est trop petit.",
              };
              dispatch(
                setToaster({
                  message:
                    messages[candidate?.reason] ??
                    "Aucune pièce détectée : les parois autour du curseur ne se referment pas.",
                  isError: true,
                })
              );
            }
            return;
          }

          // --- LOCALIZED_REPAIR: commit the current repair proposal ---
          if (repairProposalRef.current?.plan) {
            e.preventDefault();
            onCommitLocalizedRepairRef.current?.({
              plan: repairProposalRef.current.plan,
            });
            clearRepairProposal();
            return;
          }

          // --- Copy/paste pattern detection: bulk-create at all matches ---
          if (detectedPatternMatchesRef.current?.matches?.length) {
            e.preventDefault();
            patternRequestRef.current++;
            pasteDetectionCommitPendingRef.current = true;
            const { matches, clipboard } = detectedPatternMatchesRef.current;
            createAnnotationsFromDetectedMatchesRef
              .current?.({
                matches,
                clipboard,
                pasteTransform: pasteTransformRef.current,
                baseMap: calibrationBaseMapRef.current,
                activeLayerId: activeLayerIdRef.current,
              })
              .catch((err) => {
                console.warn("[patternDetection] bulk create failed", err);
                dispatch(
                  setToaster({
                    message: "Bulk paste failed — see console for details.",
                    severity: "error",
                  }),
                );
              })
              .finally(() => {
                pasteDetectionCommitPendingRef.current = false;
                patternExclusionMaskRef.current = null;
              });
            detectedPatternMatchesRef.current = null;
            transientDetectedPatternRef.current?.clear();
            syncSmartDetectionPresent();
            return;
          }

          // --- DETECT_SIMILAR_STRIPS: commit all detected strips ---
          if (detectedSimilarStripsRef.current) {
            e.preventDefault();
            const { strips, sourceAnnotation, pointEdits } =
              detectedSimilarStripsRef.current;
            if (strips?.length > 0 && onCommitSimilarStripsRef.current) {
              console.log("[DETECT_SIMILAR_STRIPS] Committing", strips.length, "strips");
              onCommitSimilarStripsRef.current({
                strips,
                sourceAnnotation,
                pointEdits,
              });
            }
            detectedSimilarStripsRef.current = null;
            syncSmartDetectionPresent();
            transientDetectedStripsRef.current?.clear();
            // Anchored segment-snap: the committed candidate absorbs the
            // in-progress first point — reset the elastic drawing (points
            // state + DrawingLayer's imperative preview, which setPoints
            // alone doesn't hide).
            if (
              !sourceAnnotation?.isAutoLineHover &&
              SEGMENT_SNAP_MODES.includes(enabledDrawingModeRef.current) &&
              drawingPointsRef.current?.length
            ) {
              setDrawingPoints([]);
              drawingPointsRef.current = [];
              drawingLayerRef.current?.setPoints?.([]);
              drawingLayerRef.current?.clearPreview?.();
              segmentLengthBadgeRef.current?.hide();
              dispatch(clearConstraintBuffer());
            }
            return;
          }

          // --- GLOBAL FLOOR-PLAN DETECTION: commit all detected features ---
          if (detectedGlobalFeaturesRef.current) {
            e.preventDefault();
            const { features, sourceAnnotation } = detectedGlobalFeaturesRef.current;
            if (features?.length > 0 && onCommitDetectedFeaturesRef.current) {
              console.log(
                "[GLOBAL_DETECTION] Committing",
                features.length,
                "features",
              );
              onCommitDetectedFeaturesRef.current({ features, sourceAnnotation });
            }
            detectedGlobalFeaturesRef.current = null;
            syncSmartDetectionPresent();
            transientDetectedStripsRef.current?.clear();
            return;
          }

          // --- POLYGON DETECTION: commit detected polygon ---
          if (detectedPolygonRef.current) {
            e.preventDefault();
            const { outerRing, cuts } = detectedPolygonRef.current;
            if (outerRing && outerRing.length >= 3) {
              // Commit the detected polygon with cuts
              onCommitDrawingRef.current({
                points: outerRing,
                options: { closeLine: true, detectedCuts: cuts },
              });
              // Reset drawing state
              setDrawingPoints([]);
              drawingPointsRef.current = [];
              drawingLayerRef.current?.setPoints?.([]);
              // Clear detection
              detectedPolygonRef.current = null;
              syncSmartDetectionPresent();
              transientDetectedPolygonRef.current?.clear();
            }
            return;
          }

          // --- RECTANGLE (and other loupe shape detection): commit current shape ---
          if (detectedShapeRef.current) {
            e.preventDefault();
            const shape = detectedShapeRef.current;
            if (shape?.points?.length >= 2 && onCommitDrawingRef.current) {
              const closeLine = shape.type === "RECTANGLE";
              onCommitDrawingRef.current({
                points: shape.points,
                options: closeLine ? { closeLine: true } : undefined,
              });
              setDrawingPoints([]);
              drawingPointsRef.current = [];
              drawingLayerRef.current?.setPoints?.([]);
            }
            detectedShapeRef.current = null;
            syncSmartDetectionPresent();
            transientDetectedShapeLayerRef.current?.updateShape(null);
            return;
          }

          // --- ORTHO_PATHS: add detected path to drawing points ---
          if (detectedOrthoPathsRef.current) {
            e.preventDefault();
            const { imageCoords, localCoords } = detectedOrthoPathsRef.current;

            if (localCoords.length > 0 && localCoords[0].length >= 2) {
              const newPoints = mergeDetectedPolyIntoDrawing(
                drawingPointsRef.current,
                localCoords[0],
              );
              setDrawingPoints(newPoints);
              drawingPointsRef.current = newPoints;
              // Force DrawingLayer to use new points immediately (bypasses render cycle)
              drawingLayerRef.current?.setPoints?.(newPoints);
            }

            // Accumulate committed segments (in image coords) for exclusion on next click
            committedOrthoSegmentsRef.current = [
              ...committedOrthoSegmentsRef.current,
              ...imageCoords,
            ];
            // Clear detection display
            detectedOrthoPathsRef.current = null;
            transientOrthoPathsRef.current?.clear();
            return;
          }

          if (detectedShapeRef.current) {
            e.preventDefault();

            const shape = detectedShapeRef.current;

            // A. POINT (CORNER)
            if (shape.type === 'POINT' && shape.points && shape.points.length > 0) {
              const point = shape.points[0];
              const newPoints = [...drawingPointsRef.current, point];
              setDrawingPoints(newPoints);
              drawingPointsRef.current = newPoints;

              if (enabledDrawingMode === "ONE_CLICK") {
                commitPoint();
              }

              else if (["RECTANGLE", "POLYLINE_RECTANGLE", "POLYGON_RECTANGLE", "CUT_RECTANGLE", "REVOLUTION_AXIS_SECTION"].includes(enabledDrawingMode) && newPoints.length === 2) {
                commitPolyline();
              }


              console.log("Space pressed: Smart Point added", point);
            }

            // B. LINE / RECTANGLE (Multiple points)
            else if (['LINE', 'RECTANGLE', 'POLYLINE', "STRIP"].includes(shape.type) && shape.points && shape.points.length > 0) {
              // Si on n'a rien dessiné, on peut prendre la shape entière
              if (drawingPointsRef.current.length === 0) {
                setDrawingPoints(shape.points);
                drawingPointsRef.current = shape.points;
                // On commit direct si rectangle
                if (shape.type === 'RECTANGLE') {
                  commitPolyline(e, { closeLine: true });
                }
                //onCommitDrawingRef.current({ points: shape.points });
                //setDrawingPoints([]);
              } else {
                // Si on a déjà des points, on ajoute ? (Cas continuation)
                const newPoints = [...drawingPointsRef.current, ...shape.points];
                setDrawingPoints(newPoints);
                drawingPointsRef.current = newPoints;
              }
              console.log("Space pressed: Smart Shape added", shape);
            }

            return;
          }
          break;

        case "a":
          // GLOBAL smart-detect: runs the OpenCV wall + pillar detector
          // (see runGlobalFloorPlanDetection) over the whole baseMap image
          // with the existing-annotations exclusion mask applied. Spinner
          // shows on the cursor during the worker run, results flash green
          // via transientDetectedStripsRef, Space commits them all as new
          // POLYLINE annotations, Escape aborts.
          // Not applicable to surface drawing: POLYGON_CLICK only uses hover
          // polygon detection (detectPolygonFromAnnotations), not line detection.
          if (enabledDrawingModeRef.current === "POLYGON_CLICK") break;
          // Only where the helper shows the « Détection auto » card.
          if (!SMART_DETECT_UI_MODES.includes(enabledDrawingModeRef.current)) break;
          if (showSmartDetectRef.current && !globalDetectionRunningRef.current) {
            e.preventDefault();
            const meterByPx = meterByPxRef.current ?? 0;
            const imageScale = baseMapImageScaleRef.current || 1;
            const imageOffset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
            const baseMap = calibrationBaseMapRef.current;
            const na = newAnnotationRef.current;
            if (!baseMap || !(meterByPx > 0) || !na) {
              console.warn(
                "[smartDetect] global run skipped — missing baseMap / scale / annotation template",
              );
              break;
            }
            dispatch(setSmartDetectMode("GLOBAL"));
            dispatch(setGlobalDetectionRunning(true));
            screenCursorRef.current?.showSpinner();
            const controller = new AbortController();
            globalDetectionAbortRef.current = controller;
            runGlobalFloorPlanDetection({
              signal: controller.signal,
              baseMap,
              annotations: annotationsRef.current || [],
              newAnnotation: na,
              imageScale,
              imageOffset,
              meterByPx,
            })
              .then(({ features }) => {
                if (controller.signal.aborted) return;
                screenCursorRef.current?.hideSpinner();
                globalDetectionAbortRef.current = null;
                dispatch(setGlobalDetectionRunning(false));
                if (!features?.length) {
                  console.log("[smartDetect] global run: no features detected");
                  detectedGlobalFeaturesRef.current = null;
                  transientDetectedStripsRef.current?.clear();
                  syncSmartDetectionPresent();
                  return;
                }
                detectedGlobalFeaturesRef.current = {
                  features,
                  sourceAnnotation: na,
                };
                transientDetectedStripsRef.current?.updateStrips(
                  features.map((f) => ({ polygon: f.polygon })),
                );
                syncSmartDetectionPresent();
              })
              .catch((err) => {
                if (err?.name === "AbortError") return;
                console.warn("[smartDetect] global run failed", err);
                screenCursorRef.current?.hideSpinner();
                globalDetectionAbortRef.current = null;
                dispatch(setGlobalDetectionRunning(false));
              });
          }
          break;

        case "f":
          if (showSmartDetect && smartDetectEnabledRef.current) {
            dispatch(cycleLoupeAspect());
            // Ref/visual refresh is handled by the loupeAspectRedux sync effect.
          }
          break;

        case "p":
          // "Augmenter la taille" — larger sampled ROI → lower magnification.
          if (showSmartDetect) {
            smartZoomRef.current = smartZoomRef.current * 0.9;
            refreshSmartDetectZoom();
          }
          break;

        case "M": { // Shift+M → toggle quick point editing mode
          if (!isActiveViewerRef.current) break;
          const newMode = mapEditorModeRef.current === "QUICK_POINTS_CHANGE" ? null : "QUICK_POINTS_CHANGE";
          dispatch(setMapEditorMode(newMode));
          break;
        }

        case "m":
          // « Marches »: focuses the count field of the drawing helper
          // (click-drawn paths; the loupe keeps its M while it is enabled —
          // `showSmartDetect` alone is true for every drawing mode).
          if (
            !(showSmartDetect && smartDetectEnabledRef.current) &&
            isActiveViewerRef.current &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey &&
            PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode)
          ) {
            e.preventDefault();
            dispatch(requestStepsFocus());
            break;
          }
          // "Diminuer la taille" — smaller sampled ROI → higher magnification.
          if (showSmartDetect) {
            smartZoomRef.current = smartZoomRef.current * 1.1;
            refreshSmartDetectZoom();
          }
          break;

        case "g":
        case "G": {
          // « Gabarit » switch of the drawing helper: the draft takes the
          // template of the annotation under the first click, or goes back
          // to its default props.
          if (!isActiveViewerRef.current) break;
          if (e.ctrlKey || e.metaKey || e.altKey) break;
          const state = store.getState();
          if (!selectTemplatePickOffered(state)) break;
          e.preventDefault();
          dispatch(
            setTemplatePickEnabled(!state.mapEditor.templatePickEnabled)
          );
          break;
        }

        case "s": {
          if (!isActiveViewerRef.current) break;
          const na = newAnnotationRef.current;
          // « Ligne auto » switch of the line drawing tools (base map with
          // vectors): same toggle as the drawing helper. A band keeps S for
          // its side once its first point is placed.
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            const state = store.getState();
            const stripStarted =
              na?.type === "STRIP" && drawingPointsRef.current?.length > 0;
            if (
              !stripStarted &&
              selectAutoLineHoverOffered(state) &&
              baseMapVectorPickerRef.current
            ) {
              dispatch(
                setAutoLineHoverEnabled(!state.mapEditor.autoLineHoverEnabled)
              );
              break;
            }
          }
          if (enabledDrawingMode && na?.type === "STRIP") {
            const newOrientation = (na.stripOrientation ?? 1) * -1;
            dispatch(setNewAnnotation({
              ...na,
              stripOrientation: newOrientation,
            }));
            // The ref only syncs via useEffect one render later — the
            // candidate refresh below needs the new side immediately.
            newAnnotationRef.current = {
              ...na,
              stripOrientation: newOrientation,
            };
            // Force redraw with last cursor position
            if (lastPreviewPosRef.current) {
              requestAnimationFrame(() => {
                drawingLayerRef.current?.updatePreview(lastPreviewPosRef.current);
              });
            }
            // Dark-band snap candidate: flip its control edge too. Hover
            // keeps the same band (only the published edge switches side);
            // anchored re-detects since the centerline probe depends on
            // the side of the clicked edge point.
            if (segmentAdjustRef.current?.shownAxis) {
              if (drawingPointsRef.current?.length === 1) {
                const cur = lastStripDetectCursorRef.current;
                if (cur) runSegmentAdjustDetection(cur);
              } else {
                showSegmentAdjustCandidate(segmentAdjustRef.current.shownAxis);
              }
            }
            break;
          }
          // Selected DOOR opening (no drawing tool): S flips the side of the
          // wall the leaf swings to. Persisted as a scalar field — the
          // liveQuery re-renders the symbol (see NodeOpeningStatic).
          {
            const door = getSelectedDoorForHotkey();
            if (door) {
              e.preventDefault();
              db.annotations.update(door.id, {
                doorSide: (door.doorSide === -1 ? -1 : 1) * -1,
              });
              break;
            }
          }
          // SEGMENT tool: the dark-band hover snapping is on J (see below) —
          // keep S inert so the two hotkey sets stay distinct.
          if (SEGMENT_SNAP_MODES.includes(enabledDrawingModeRef.current)) break;
          // HOVER smart-detect (formerly bound to A): toggle the loupe-based
          // detection that runs as the cursor moves — only where the helper
          // shows the « Détection auto » card.
          if (!SMART_DETECT_UI_MODES.includes(enabledDrawingModeRef.current)) break;
          if (showSmartDetectRef.current) {
            dispatch(setSmartDetectMode("HOVER"));
            dispatch(toggleSmartDetectEnabled());
          }
          break;
        }

        case "j":
        case "J":
          // SEGMENT tool: toggle the dark-band hover snapping (same J as the
          // paste "Ajuster" mode) — no loupe required, no on-screen mask.
          if (!isActiveViewerRef.current) break;
          if (SEGMENT_SNAP_MODES.includes(enabledDrawingModeRef.current)) {
            dispatch(setSmartDetectMode("HOVER"));
            dispatch(toggleSmartDetectEnabled());
          }
          break;

        // Selected DOOR opening (no drawing tool): Tab swaps the hinge end
        // (p1 ⇄ p2, i.e. left ⇄ right jamb). preventDefault keeps the
        // browser's focus traversal out of the editor. While a drawing tool
        // is active, Tab is owned by useDrawingToolHotkeys (capture phase).
        case "Tab": {
          const door = getSelectedDoorForHotkey();
          if (!door) {
            // No door: Tab / Shift+Tab walks the selection through the
            // annotations stacked under the last click (pickStackStore).
            if (!isActiveViewerRef.current) break;
            if (e.ctrlKey || e.metaKey || e.altKey) break;
            if (enabledDrawingModeRef.current) break;
            if (pasteClipboardRef.current) break;
            if (selectedPointId) break;
            if (cyclePickStackSelectionRef.current?.(e.shiftKey ? -1 : 1)) {
              e.preventDefault();
            }
            break;
          }
          e.preventDefault();
          db.annotations.update(door.id, {
            doorHinge: door.doorHinge === "END" ? "START" : "END",
          });
          break;
        }

        // Toggle the type (square <-> circle) of the LAST placed drawing point.
        // A trailing "circle" forms a live arc with its previous square point and
        // the cursor, so the curve adapts on mouseMove. POLYLINE/POLYGON/STRIP only.
        case "t":
        case "T": {
          if (!isActiveViewerRef.current) break;
          const mode = enabledDrawingModeRef.current;
          if (
            [
              "POLYLINE_CLICK",
              "POLYGON_CLICK",
              "STRIP",
              "CUT_CLICK",
              "ADD_GUIDE_LINE",
              "RAMP",
            ].includes(mode) &&
            // A surface cut trace is a straight polyline (no arcs).
            !isSurfaceCutDraft(newAnnotationRef.current)
          ) {
            const pts = drawingPointsRef.current || [];
            if (pts.length === 0) break;
            const lastIdx = pts.length - 1;
            const next = pts.map((p, idx) =>
              idx === lastIdx
                ? { ...p, type: p.type === "circle" ? "square" : "circle" }
                : p
            );
            setDrawingPoints(next);
            drawingPointsRef.current = next;
            // Push fresh points to DrawingLayer so updatePreview reads them.
            drawingLayerRef.current?.setPoints?.(next);
            if (lastPreviewPosRef.current) {
              requestAnimationFrame(() => {
                drawingLayerRef.current?.updatePreview(lastPreviewPosRef.current);
              });
            }
          }
          break;
        }

        case "Enter":
          // Highlighter tools: commits the strokes.
          if (isHighlightStrokeMode(enabledDrawingModeRef.current)) {
            commitHighlightStrokesRef.current();
            break;
          }
          if (enabledDrawingModeRef.current === "SPLIT_POLYLINE") {
            const splitResult = await onSplitPolylineEnterRef.current?.();
            if (splitResult?.status === "split_done") {
              setDrawingPoints([]);
              drawingPointsRef.current = [];
            }
            break;
          }
          // CIRCLE_RADIUS: with the center placed and a locked radius typed,
          // Enter commits a circle of that radius (direction is irrelevant).
          if (
            ["POLYLINE_CIRCLE_RADIUS", "POLYGON_CIRCLE_RADIUS", "REVOLUTION_AXIS_PLAN"].includes(enabledDrawingModeRef.current) &&
            drawingPointsRef.current.length === 1 &&
            fixedLengthRef.current
          ) {
            const center = drawingPointsRef.current[0];
            const mbp = meterByPxRef.current;
            const hasScale = Number.isFinite(mbp) && mbp > 0;
            const radiusPx = fixedLengthRef.current / (hasScale ? mbp : 1);
            const edge = { x: center.x + radiusPx, y: center.y };
            const nextPoints = [center, edge];
            setDrawingPoints(nextPoints);
            drawingPointsRef.current = nextPoints;
            commitPolyline();
            break;
          }
          // A pending `*N` is appended first, then the drawing ends.
          applyPendingPatternRepeat();
          commitInProgressDrawing();

          if (enabledDrawingModeRef.current === "SMART_DETECT") {
            const localPoints = smartDetectRef.current?.getDetectedPoints();
            const roiData = lastSmartROI.current; // On récupère ce qu'on a stocké

            if (localPoints && roiData) {
              const { width: lw, height: lh } = getLoupeScreenSize();
              const ratioX = roiData.width / lw;
              const ratioY = roiData.height / lh;
              const finalPoints = localPoints.map(p => ({
                x: roiData.x + (p.x * ratioX),
                y: roiData.y + (p.y * ratioY)
              }));

              // Commit...
            }
          }
          break;

        // 2. DELETE / BACKSPACE : Supprimer
        case 'Delete':
        case 'Backspace':
          // Don't intercept when user is typing in an input field
          if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) break;
          // Don't intercept while the mesh tool is editing — MeshEditor removes
          // the selected cut line; deleting the parent annotation here would be
          // a destructive side-effect.
          if (meshEditingRef.current) break;
          // Only the active viewer should react — this listener is window-scoped
          // and InteractionLayer stays mounted while other viewers (e.g. THREED)
          // are visible (PanelShowable just translates panels off-screen).
          if (!isActiveViewerRef.current) break;
          // When drawing with a constraint buffer, Backspace erases from buffer
          if (enabledDrawingMode && e.key === 'Backspace') {
            if (store.getState().mapEditor.patternRepeatBuffer) {
              dispatch(deleteLastPatternRepeatBuffer());
            } else {
              deleteFromBuffer();
            }
            break;
          }
          console.log("Action: Delete Selected");
          // 1a. Multi-point selection: bulk delete (no confirmation dialog)
          if (selectedPointIds?.length > 0 && selectedNode?.nodeId && onDeletePoints) {
            if (!permissions.canEditAnnotation(selectedNode?.nodeId)) break;
            console.log("Action: Delete Points (bulk)", selectedPointIds, selectedNode?.nodeId);
            onDeletePoints({ pointIds: [...selectedPointIds], annotationId: selectedNode?.nodeId });
            dispatch(clearSelectedPointIds());
            dispatch(setSubSelection({ pointId: null }));
            e.stopPropagation();
            return;
          }
          // 1b. Single point selection (legacy)
          if (selectedPointId && onDeletePoint) {
            // PERMISSION GUARD : bloquer si pas propriétaire de l'annotation
            if (!permissions.canEditAnnotation(selectedNode?.nodeId)) break;
            console.log("Action: Delete Point", selectedPointId, selectedNode?.nodeId);
            onDeletePoint({ pointId: selectedPointId, annotationId: selectedNode?.nodeId });
            dispatch(setSubSelection({ pointId: null }));
            e.stopPropagation();
            return;
          }
          // 1c. Multi-segment selection: hide/toggle all selected segments,
          // keeping the selection so successive Delete presses toggle them.
          else if (selectedPartIds?.length > 0 && selectedNode?.nodeId && onHideSegments) {
            // PERMISSION GUARD : bloquer si pas propriétaire de l'annotation
            if (!permissions.canEditAnnotation(selectedNode?.nodeId)) break;
            onHideSegments({ partIds: [...selectedPartIds] });
            e.stopPropagation();
            return; // do NOT clear selectedPartIds — successive Delete toggles
          }
          else if (selectedPartId && selectedNode?.nodeId) {
            // PERMISSION GUARD : bloquer si pas propriétaire de l'annotation
            if (!permissions.canEditAnnotation(selectedNode?.nodeId)) break;
            const parts = selectedPartId.split('::'); // annotationId::TYPE::index[::subIndex]
            const type = parts[1];
            const index = parseInt(parts[2], 10);

            // A. Suppression de SEGMENT du contour principal (Cacher)
            // Keep the segment selected so successive Delete presses toggle its
            // hidden state on/off (instead of falling through to the delete
            // annotation dialog).
            if (type === 'SEG' && onHideSegment) {
              onHideSegment({
                annotationId: selectedNode.nodeId,
                segmentIndex: index
              });
              e.stopPropagation();
              return;
            }

            // B. Suppression de SEGMENT d'un cut (Cacher)
            // Keep the segment selected — see note above.
            if (type === 'CUT_SEG' && onHideSegment) {
              const cutIndex = index;
              const segmentIndex = parseInt(parts[3], 10);
              onHideSegment({
                annotationId: selectedNode.nodeId,
                cutIndex,
                segmentIndex
              });
              e.stopPropagation();
              return;
            }

            // C. Suppression de CUT (Trou)
            if (type === 'CUT' && onRemoveCut) {
              onRemoveCut({
                annotationId: selectedNode.nodeId,
                cutIndex: index
              });
              dispatch(setSubSelection({ partId: null }));
              e.stopPropagation();
              return;
            }

            // C'. Height cuts: a trace, or a face (the closed shape around
            // it / its own delta — see removeHeightFacePartService).
            if (type === HEIGHT_CUT_PART_TYPE || type === HEIGHT_FACE_PART_TYPE) {
              removeHeightFacePartService({
                annotation: annotationsRef.current?.find((a) => a.id === selectedNode.nodeId),
                partId: selectedPartId,
              });
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }

            // C'bis. Inner zone of a POLYGON: derived from the inner lines,
            // there is no zone to delete — Suppr puts a zone moved as a
            // block back to its level (its seed entry is removed), then drops
            // the sub-selection (never the annotation deletion).
            if (type === INNER_ZONE_PART_TYPE) {
              const zoneKey = parseInnerZonePartId(selectedPartId);
              const zone = annotationsRef.current
                ?.find((a) => a.id === selectedNode.nodeId)
                ?.innerLineZones?.find((z) => z.key === zoneKey);
              if (zone?.faceEntryId) {
                removeInnerZoneFaceService({
                  annotationId: selectedNode.nodeId,
                  faceEntryId: zone.faceEntryId,
                });
              }
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }

            // C''. Inner line of a POLYGON (keyed by its id).
            if (type === INNER_LINE_PART_TYPE) {
              deleteInnerLinesService({
                annotationId: selectedNode.nodeId,
                lineIds: [parseInnerLinePartId(selectedPartId)],
              });
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }

            // D. Suppression de la guideLine
            const { onDeleteGuideLine } = stateRef.current;
            if (type === 'GUIDE_LINE' && onDeleteGuideLine) {
              onDeleteGuideLine({ annotationId: selectedNode.nodeId, index });
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }

            // E. Suppression de la isoHeightLine
            const { onDeleteIsoHeightLine } = stateRef.current;
            if (type === 'ISO_HEIGHT_LINE' && onDeleteIsoHeightLine) {
              onDeleteIsoHeightLine({ annotationId: selectedNode.nodeId, index });
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }

            // F. Suppression de la profileLine
            const { onDeleteProfileLine } = stateRef.current;
            if (type === 'PROFILE_LINE' && onDeleteProfileLine) {
              onDeleteProfileLine({ annotationId: selectedNode.nodeId, index });
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }

            // G. Suppression de la layoutLine (ligne de calepinage)
            const { onDeleteLayoutLine } = stateRef.current;
            if (type === 'LAYOUT_LINE' && onDeleteLayoutLine) {
              onDeleteLayoutLine({ annotationId: selectedNode.nodeId, index });
              dispatch(setSubSelection({ partId: null, partType: null }));
              e.stopPropagation();
              return;
            }
          }
          else if (selectedNode?.type === "ANNOTATION_LABEL") {
            // Selected LABEL: Delete hides the label (never deletes the
            // parent annotation), then the selection falls back on it.
            const labelAnnotationId = selectedNode.annotationId;
            if (!labelAnnotationId || !permissions.canEditAnnotation(labelAnnotationId)) break;
            e.stopPropagation();
            db.annotations
              .update(labelAnnotationId, { showLabel: false })
              .then(() => {
                dispatch(triggerAnnotationsUpdate());
                dispatch(triggerSelectionBack());
              })
              .catch((err) => console.error(err));
          }
          else if (selectedNode?.nodeId) {
            // PERMISSION GUARD : bloquer si pas propriétaire de l'annotation
            if (!permissions.canEditAnnotation(selectedNode?.nodeId)) break;
            // No confirmation: Ctrl+Z restores the whole selection.
            deleteSelectedAnnotations();
            e.stopPropagation();
          }

          break;

        // 3. FLÈCHES : Pan Caméra (Délégué au Viewport)
        case 'ArrowLeft':
        case 'ArrowRight':
        case 'ArrowUp':
        case 'ArrowDown':
          if (enabledDrawingModeRef.current === 'SMART_DETECT') {
            e.preventDefault();
            // Si c'est déjà actif dans la même direction, on ne fait rien
            if (autoPanRef.current?.active && autoPanRef.current?.direction === e.key) {
              return;
            }
            // Si c'est actif dans une AUTRE direction, on change de direction (le startAutoPan gère le reset)
            startAutoPan(e.key);
            return;
          }

          const step = e.shiftKey ? 2 : 50;

          const panByXMap = {
            "ArrowRight": -step,
            "ArrowLeft": step,
            "ArrowUp": 0,
            "ArrowDown": 0
          }
          const panByYMap = {
            "ArrowRight": 0,
            "ArrowLeft": 0,
            "ArrowUp": step,
            "ArrowDown": -step
          }
          viewportRef.current?.panBy(panByXMap[e.key], panByYMap[e.key]);
          break;

        default: {
          // « Répétition du motif »: "*" opens the count (only with a pattern
          // to repeat: one segment at least, not closed), digits then feed
          // it — not the length.
          const repeatBuffer = store.getState().mapEditor.patternRepeatBuffer;
          if (
            PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode) &&
            (e.key === "*"
              ? getPatternSegmentCount(drawingPointsRef.current) > 0
              : Boolean(repeatBuffer))
          ) {
            if (e.key === "*" || /^[0-9]$/.test(e.key)) {
              dispatch(appendToPatternRepeatBuffer(e.key));
            }
            break;
          }
          // Digit / dot / comma / semicolon → append to constraint buffer while
          // drawing. ";" chains several lengths ("6;0.2;2"): one click then
          // places that many collinear segments (see parseConstraintLengths).
          if (enabledDrawingMode && CONSTRAINT_BUFFER_CHAR_RE.test(e.key)) {
            const char = e.key === "," ? "." : e.key;
            appendToBuffer(char);
          }
          break;
        }
      }
    };

    const handleKeyUp = (e) => {
      if (e.key === "Escape" || e.key === " ") {
        stopAutoPan("USER_CANCEL");
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    }
  }, []);


  // --- GESTION DES CLICS (Ajout de point) ---
  // Touch pending point (phone layout): client position of the snap shown
  // for the aimed point (clientX, clientY), null when the cursor is free.
  // Read right after the hover of that point, with the precedence of the
  // click: point snap, else distant-point axis lock, else editor grid.
  const getTouchSnappedPoint = (clientX, clientY) => {
    const viewport = viewportRef.current;
    if (!viewport || !enabledDrawingModeRef.current) return null;
    const pose = getTargetPose();
    const toClient = (local) =>
      viewport.worldToScreen(local.x * pose.k + pose.x, local.y * pose.k + pose.y);
    const isLocalPoint = (local) =>
      Number.isFinite(local?.x) && Number.isFinite(local?.y);

    // currentSnapRef may hold a stale snap: only honoured near the aim
    const snap = currentSnapRef.current;
    if (isLocalPoint(snap)) {
      const client = toClient(snap);
      const maxDistance =
        snap.type === "PROJECTION"
          ? TRANSFORM_PROJECTION_SNAP_MAX_PX
          : SNAP_THRESHOLD_ABSOLUTE;
      if (Math.hypot(client.x - clientX, client.y - clientY) <= maxDistance) {
        return client;
      }
    }
    if (isLocalPoint(axisSnapRef.current)) return toClient(axisSnapRef.current);
    if (isLocalPoint(gridSnapRef.current)) return toClient(gridSnapRef.current);
    return null;
  };

  const handleWorldClick = async ({ worldPos, viewportPos, event }) => {

    // CAPTURE / image mode: all annotation interactions are disabled.
    // Pan/zoom remain available because they live in MapEditorViewport.
    if (imageModeEnabledRef.current) return;

    // Highlighter tools: a click starts a stroke or ends the one being
    // drawn (Enter / Escape commit).
    if (isHighlightStrokeMode(enabledDrawingModeRef.current)) {
      toggleHighlightStroke(toLocalCoords(worldPos));
      return;
    }

    // « Dessin libre »: a click starts the trace or ends and commits it.
    if (isFreehandDrawingMode(enabledDrawingModeRef.current)) {
      toggleFreehandStroke(toLocalCoords(worldPos));
      return;
    }

    // --- DISTANT-POINT AXIS SNAP (issue #282) ---
    // If a crosshair branch is locked onto a distant point, override the click's
    // world X/Y so the committed point lands on the aligned coordinate. Applied
    // as a baseline before the per-mode ortho / fixed-length constraints, which
    // all derive from worldPos via toLocalCoords.
    // A lock computed on a Shift-constrained segment only holds while Shift is
    // still held at click time.
    const isAxisLockStale =
      axisSnapRef.current?.shiftConstrained &&
      !(event.shiftKey || event.evt?.shiftKey);
    if (enabledDrawingMode && axisSnapRef.current && !isAxisLockStale) {
      const local = axisSnapRef.current;
      if (Number.isFinite(local.x) && Number.isFinite(local.y)) {
        const pose = getTargetPose();
        worldPos = {
          ...worldPos,
          x: local.x * pose.k + pose.x,
          y: local.y * pose.k + pose.y,
        };
      }
    } else if (
      enabledDrawingMode &&
      gridSnapRef.current &&
      !(event.shiftKey || event.evt?.shiftKey)
    ) {
      // --- EDITOR GRID SNAP: same baseline, lowest priority (computed on the
      // last mouse move, only when no point snap / axis lock applied).
      const local = gridSnapRef.current;
      const pose = getTargetPose();
      worldPos = {
        ...worldPos,
        x: local.x * pose.k + pose.x,
        y: local.y * pose.k + pose.y,
      };
    }

    // --- Paste mode: a click places a copy at the cursor. Normal copy/paste
    // keeps the mode active so multiple copies can be placed (Esc exits); an
    // import paste (`once`) places a single time then exits automatically.
    if (pasteClipboardRef.current) {
      const clipboard = pasteClipboardRef.current;
      const targetCenter = toLocalCoords(worldPos);
      // Fire-and-forget so the click feels instant; service writes points +
      // annotation + mapping rows in a single Dexie transaction, then
      // dispatches one liveQuery refresh.
      pasteAnnotationService({
        pasteClipboard: clipboard,
        pasteTransform: pasteTransformRef.current,
        targetCenter,
        baseMap: calibrationBaseMap,
        targetMeterByPx: meterByPxRef.current,
        activeLayerId,
        scopeId: selectedScopeIdRef.current,
        dispatch,
        triggerAnnotationsUpdate,
      }).catch((err) => {
        console.warn("[paste] failed", err);
        dispatch(setToaster({
          message: "Paste failed — see console for details.",
          severity: "error",
        }));
      });
      if (clipboard.once) {
        dispatch(clearPasteClipboard());
        pastePreviewLayerRef.current?.clearPreview();
      }
      return;
    }

    // Cross-tab navigation: in pure SELECT mode (no drawing tool, no anchor
    // pick), forward the click world position to the parent so it can
    // broadcast a 3D-camera pan event to other tabs.
    if (!enabledDrawingMode && !anchorSourceAnnotationId && !subtractSourceAnnotationId && !subtractTargetAnnotationId && !sweepProfileAnnotationId && !linkingBusinessObjectId && !linkingWorkPackageId) {
      onMapClickInSelectMode?.({ worldPos, event });
    }

    //Déclencher le flash visuel au clic
    if (enabledDrawingMode) {
      screenCursorRef.current?.triggerFlash();
    }

    if (newAnnotation.type === "CUT" && enabledDrawingMode) {
      const target = event.target;
      const hit = target.closest?.("[data-node-type]");
      if (hit) {
        const { nodeId, annotationType, offsetZoneOutline } =
          hit.dataset;
        // DISC hosts openings like a POLYGON (holes in db.points rings).
        // The outline of an unselected offset zone is never a host: only a
        // selected zone (rendered as a filled polygon) is cut.
        if (["POLYGON", "DISC"].includes(annotationType) && !cutHostId && !offsetZoneOutline) {
          setCutHostId(nodeId)
        }
      }
    }

    // Anchor pick mode: click selects the target annotation
    if (anchorSourceAnnotationId && !enabledDrawingMode) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      if (hit) {
        const targetId = hit.dataset.nodeId;
        if (targetId !== anchorSourceAnnotationId) {
          await anchorAnnotationToTarget(anchorSourceAnnotationId, targetId);
          dispatch(setAnchorSourceAnnotationId(null));
        }
      } else {
        // Click on empty space cancels anchor mode
        dispatch(setAnchorSourceAnnotationId(null));
      }
      return;
    }

    // « Extruder le long d'une ligne » pick mode: the clicked annotation is
    // the guide, the armed polyline the profile — one shot: the swept
    // annotation is created and selected, the mode exits. A click on empty
    // space cancels the mode (like the anchor pick).
    if (sweepProfileAnnotationId && !enabledDrawingMode) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      const guideId = hit?.dataset?.nodeId;
      if (!guideId || isForeignFootprintId(guideId)) {
        dispatch(setSweepProfileAnnotationId(null));
        return;
      }
      const result = await createSweepAlongLineService({
        profileAnnotationId: sweepProfileAnnotationId,
        guideAnnotationId: guideId,
        // Created on the base map selected in the Dessin module (the main
        // one in 2D), whatever base maps the profile and the guide live on.
        targetBaseMapId: calibrationBaseMap?.id ?? null,
        // Helper switch « Créer une nouvelle annotation pour l'extrusion »
        // off (default): the extrusion replaces the drawn profile.
        replaceProfile: !sweepCreateNewAnnotation,
        dispatch,
      });
      if (result?.error) {
        dispatch(
          setToaster({
            message: SWEEP_ERROR_MESSAGES[result.error] ?? "Extrusion impossible",
            severity: "warning",
          })
        );
        // Stay armed on a wrong target so the user can pick another guide.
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
      return;
    }

    // Subtraction pick mode: each click on an annotation adds it to the
    // subtraction list. The mode stays active (multi-pick) until the user
    // presses Escape — so empty-space clicks do nothing here.
    if (subtractSourceAnnotationId && !enabledDrawingMode) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      // A footprint is a projection, not an annotation: it can neither be
      // subtracted nor be subtracted from.
      if (hit && !isForeignFootprintId(hit.dataset.nodeId)) {
        const targetId = hit.dataset.nodeId;
        if (targetId === subtractSourceAnnotationId) {
          dispatch(
            setToaster({
              message: "Une annotation ne peut pas se soustraire elle-même",
              severity: "warning",
            })
          );
        } else if (subtractPermanently) {
          // Baked right away: no relation is created.
          await bakeSubtractionPickService({
            pivot: annotations?.find((a) => a.id === subtractSourceAnnotationId),
            picked: [annotations?.find((a) => a.id === targetId)],
            isReverse: false,
            baseMapsById: { [calibrationBaseMap?.id]: calibrationBaseMap },
            dispatch,
          });
        } else {
          const relId = await addAnnotationSubtraction({
            projectId: selectedProjectId,
            sourceAnnotationId: subtractSourceAnnotationId,
            targetAnnotationId: targetId,
          });
          dispatch(
            setToaster(
              relId
                ? {
                  message: "Annotation ajoutée à la soustraction",
                  severity: "success",
                }
                : {
                  message: "Annotation déjà soustraite",
                  severity: "info",
                }
            )
          );
        }
      }
      // Stay in subtraction mode; only Escape exits it.
      return;
    }

    // Reverse subtraction pick mode: the armed annotation is the one being
    // SUBTRACTED, so each click carves the annotations under the cursor with
    // it. Uses elementsFromPoint (not closest) so every stacked annotation is
    // reachable — that is what lets one click carve all the layers of a wall
    // with the same opening. Multi-pick: only Escape exits.
    if (subtractTargetAnnotationId && !enabledDrawingMode) {
      const els = document.elementsFromPoint(event.clientX, event.clientY);
      // Several leaf shapes can belong to the same annotation -> dedupe by id.
      const sourceIds = [];
      for (const el of els) {
        const node = el.closest?.('[data-node-type="ANNOTATION"]');
        const id = node?.dataset?.nodeId;
        if (
          id &&
          id !== subtractTargetAnnotationId &&
          !sourceIds.includes(id) &&
          // A footprint is a projection, not a carvable annotation.
          !isForeignFootprintId(id)
        ) {
          sourceIds.push(id);
        }
      }
      // Empty-space clicks do nothing, like the forward mode.
      if (sourceIds.length > 0 && subtractPermanently) {
        // Baked right away: no relation is created.
        await bakeSubtractionPickService({
          pivot: annotations?.find((a) => a.id === subtractTargetAnnotationId),
          picked: sourceIds.map((id) => annotations?.find((a) => a.id === id)),
          isReverse: true,
          baseMapsById: { [calibrationBaseMap?.id]: calibrationBaseMap },
          dispatch,
        });
      } else if (sourceIds.length > 0) {
        const { addedIds } = await addAnnotationSubtractions({
          projectId: selectedProjectId,
          pairs: sourceIds.map((sourceAnnotationId) => ({
            sourceAnnotationId,
            targetAnnotationId: subtractTargetAnnotationId,
          })),
        });
        dispatch(
          setToaster(
            addedIds.length > 0
              ? {
                message: `${addedIds.length} annotation(s) creusée(s) par cette annotation`,
                severity: "success",
              }
              : {
                message: "Annotation(s) déjà soustraite(s)",
                severity: "info",
              }
          )
        );
      }
      // Stay in reverse subtraction mode; only Escape exits it.
      return;
    }

    // Business-object link mode ("Ouvrages"): each click on an annotation
    // toggles its N-N link to the armed object — or, in the EXCLUDE flavour,
    // its exclusion from the object's "Lien par gabarit". Multi-pick:
    // empty-space clicks do nothing, only Escape exits.
    if (linkingBusinessObjectId && !enabledDrawingMode) {
      // "Pinceau" tool: the click links the zone / segment under the cursor
      // (outlined by BusinessObjectPartLinksLayer2d), not the annotation.
      if (store.getState().businessObjects.linkingPartType) {
        await pickHostPartForBusinessObjectLinkService({
          getState: store.getState,
          dispatch,
        });
        return;
      }
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      // A footprint is a projection, not a linkable annotation.
      if (hit && !isForeignFootprintId(hit.dataset.nodeId)) {
        // shared with the 3D editor (toggle + Dexie mirrors + toast)
        await pickAnnotationForBusinessObjectLinkService({
          annotationId: hit.dataset.nodeId,
          linkingBusinessObjectId,
          linkingMode,
          linkingByTemplate,
          dispatch,
        });
      }
      // Stay in link mode; only Escape exits it.
      return;
    }

    // Work-package link mode (PLANNING): each click on an annotation moves it
    // into the armed package (or out of it on a second click). Multi-pick:
    // empty-space clicks do nothing, only Escape exits.
    if (linkingWorkPackageId && !enabledDrawingMode) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      if (hit && !isForeignFootprintId(hit.dataset.nodeId)) {
        const annotationId = hit.dataset.nodeId;
        const workPackage = await db.workPackages.get(linkingWorkPackageId);
        if (workPackage && !workPackage.deletedAt) {
          const result = await toggleAnnotationWorkPackageLinkService({
            workPackage,
            annotationId,
          });
          dispatch(triggerRelsWorkPackageAnnotationUpdate());
          dispatch(
            setToaster(
              result === "linked"
                ? {
                  message: `Annotation liée à "${workPackage.label}"`,
                  severity: "success",
                }
                : {
                  message: `Annotation retirée de "${workPackage.label}"`,
                  severity: "info",
                }
            )
          );
        }
      }
      // Stay in link mode; only Escape exits it.
      return;
    }

    // --- CUT_SEGMENT: click on a segment to cut the polyline ---
    if (enabledDrawingMode === "CUT_SEGMENT") {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hitPart = nativeTarget.closest?.("[data-part-id]");
      if (hitPart) {
        const { partId, nodeId, partType: dataPartType } = hitPart.dataset;
        if (partId) {
          const parts = partId.split("::"); // annotationId::SEG::index
          const partType = dataPartType || parts[1];
          const segmentIndex = parseInt(parts[2], 10);
          if (partType === "SEG" && onCutSegment && !isNaN(segmentIndex)) {
            onCutSegment(nodeId, segmentIndex);
          }
        }
      }
      return;
    }

    // --- REASSIGN_TEMPLATE: click on an annotation to replace its template
    // with the currently selected ANNOTATION_TEMPLATE (sticky cursor).
    if (enabledDrawingMode === "REASSIGN_TEMPLATE") {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      if (hit) {
        const annotation = annotations?.find((a) => a.id === hit.dataset?.nodeId);
        const editTarget = selectedItems[0];
        if (
          editTarget?.type === "ANNOTATION_TEMPLATE" &&
          editTarget.id &&
          annotation &&
          annotation.annotationTemplateId !== editTarget.id
        ) {
          await updateAnnotationService({
            id: annotation.id,
            annotationTemplateId: editTarget.id,
          });
        }
      }
      return;
    }

    // --- CHANGE_STYLE (« Changer de style » armed from the commands
    // toolbar): a click selects the annotation, shift toggles it in the
    // selection, a click on empty does nothing — the helper panel applies the
    // template to the selection. Draggable nodes (disc, cote, label…) never
    // reach here: handleMouseDownCapture absorbs them and handleMouseUp's
    // pending-click path selects them (clickOnly in this mode).
    if (enabledDrawingMode === "CHANGE_STYLE") {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      const nodeId = hit?.dataset?.nodeId;
      if (!nodeId || isForeignFootprintId(nodeId) || isAnnotationLabelNodeId(nodeId)) return;
      const annotation = annotations?.find((a) => a.id === nodeId);
      const newItem = {
        id: nodeId,
        nodeId,
        type: "NODE",
        nodeType: "ANNOTATION",
        annotationType: hit.dataset.annotationType,
        listingId: hit.dataset.nodeListingId,
        annotationTemplateId: annotation?.annotationTemplateId,
        nodeContext: hit.dataset.nodeContext,
        partId: null,
        partType: null,
      };
      if (event.shiftKey) {
        dispatch(toggleItemSelection(newItem));
      } else {
        dispatch(setSelectedItem(newItem));
        dispatch(setShowAnnotationsProperties(true));
      }
      return;
    }

    // --- HIDE_ANNOTATION (« Masquer l'annotation » armed from the commands
    // toolbar): a click hides the annotation under the cursor for the session
    // (its label chip hides it too), a click on empty does nothing; the mode
    // stays armed. Draggable nodes never reach here: handleMouseUp's
    // pending-click path hides them (clickOnly in this mode).
    // --- AUTO_LINE (« Ligne auto »): the detection is launched from the
    // drawing helper, a click on the plan does nothing.
    if (isAutoWallMode(enabledDrawingMode)) return;
    // --- NOMENCLATURE_ITEM (« Ajouter un item » armed from the commands
    // toolbar): the 1st click picks the annotation glowing under the cursor,
    // the 2nd one places the disc — both resolved by NomenclatureItemLayer.
    // Draggable nodes never reach here: handleMouseUp's pending-click path
    // fires the same click (clickOnly in this mode).
    if (enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
      fireNomenclatureItemClick();
      return;
    }
    if (enabledDrawingMode === HIDE_ANNOTATION_MODE) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      const nodeId = getAnnotationIdFromLabelNodeId(hit?.dataset?.nodeId);
      if (!nodeId || isForeignFootprintId(nodeId)) return;
      dispatch(hideAnnotations([nodeId]));
      return;
    }

    // --- COPY_ANNOTATION_STYLE (« Copier le style » brush armed from
    // ToolbarEditAnnotation): a click applies the copied params to the
    // annotation under the cursor (its label chip too), a click on empty
    // does nothing; the mode stays armed. Draggable nodes never reach here:
    // handleMouseUp's pending-click path handles them (clickOnly).
    if (enabledDrawingMode === COPY_ANNOTATION_STYLE_MODE) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      const nodeId = getAnnotationIdFromLabelNodeId(hit?.dataset?.nodeId);
      if (!nodeId || isForeignFootprintId(nodeId)) return;
      if (!permissions.canEditAnnotation(nodeId)) return;
      onCopyStyleClickRef.current?.(nodeId);
      return;
    }

    // --- OFFSET (« Offset » command, Features/offset): the click picks the
    // line outlined by OffsetLayer2d, then validates the offset — never a
    // selection.
    if (enabledDrawingMode === OFFSET_MODE) {
      fireOffsetClick();
      return;
    }

    // --- MESH_BRUSH in the 2D editor (template brush): click on an
    // annotation to convert it to the armed template, or (switch « Dupliquer
    // l'annotation cible », D) to duplicate it with that template —
    // useTemplateBrushClick (rules + toaster). Edit rights on the target are
    // needed to convert it only; a duplicate leaves it untouched.
    if (enabledDrawingMode === "MESH_BRUSH") {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
      const nodeId = hit?.dataset?.nodeId;
      const annotation = nodeId
        ? annotations?.find((a) => a.id === nodeId)
        : null;
      // Imported vector of the base map (DXF / SVG…) outlined under the
      // cursor by LayerBaseMapVectorBrushHover: reference data, never
      // converted — the click creates the annotation(s) of the armed template
      // on it, in both target modes (false = no vector under the cursor, or a
      // part of an annotation is outlined in « Partie » mode: that part is
      // the target). An annotation under the cursor keeps the priority.
      if (!annotation && onBaseMapVectorBrushClickRef.current?.()) return;
      // « Partie » target: the click paints the part outlined by
      // HostPartBrushHoverLayer (true = handled, whatever is under it).
      if (
        onHostPartBrushClickRef.current?.({
          canEditAnnotation: permissions.canEditAnnotation,
        })
      )
        return;
      if (!nodeId || isForeignFootprintId(nodeId)) return;
      if (!annotation) return;
      if (
        !templateBrushDuplicateTargetRef.current &&
        !permissions.canEditAnnotation(annotation.id)
      )
        return;
      onTemplateBrushClickRef.current?.(annotation);
      return;
    }

    // --- ISOLATE_SEGMENT: click on a segment to cut the polyline / strip at
    // both of its ends (Features/isolateSegment) — same hit-testing as
    // CUT_SEGMENT, the index being the renderer's segment index ---
    if (enabledDrawingMode === "ISOLATE_SEGMENT") {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hitPart = nativeTarget.closest?.("[data-part-id]");
      if (hitPart) {
        const { partId, nodeId, partType: dataPartType } = hitPart.dataset;
        if (partId) {
          const parts = partId.split("::"); // annotationId::SEG::index
          const partType = dataPartType || parts[1];
          const segmentIndex = parseInt(parts[2], 10);
          if (partType === "SEG" && onIsolateSegment && !isNaN(segmentIndex)) {
            onIsolateSegment(nodeId, segmentIndex);
          }
        }
      }
      return;
    }

    // --- TECHNICAL_RETURN: click on a segment to create 1m return ---
    if (enabledDrawingMode === "TECHNICAL_RETURN") {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hitPart = nativeTarget.closest?.("[data-part-id]");
      if (hitPart) {
        const { partId, nodeId, partType: dataPartType } = hitPart.dataset;
        if (partId) {
          const parts = partId.split("::"); // annotationId::SEG::index
          const partType = dataPartType || parts[1];
          const segmentIndex = parseInt(parts[2], 10);
          if (partType === "SEG" && onTechnicalReturn && !isNaN(segmentIndex)) {
            onTechnicalReturn(nodeId, segmentIndex);
          }
        }
      }
      return;
    }

    // --- ADD_GUIDE_LINE / ADD_ISO_HEIGHT_LINE / ADD_PROFILE_LINE /
    // ADD_LAYOUT_LINE / ADD_INNER_LINE: accumulate a polyline on the selected
    // annotation ---
    // Each click appends a point (local pixel space); DrawingLayer renders
    // the in-progress polyline. Enter/Escape (keydown effect) finishes.
    if (
      enabledDrawingMode === "ADD_GUIDE_LINE" ||
      enabledDrawingMode === "ADD_ISO_HEIGHT_LINE" ||
      enabledDrawingMode === "ADD_PROFILE_LINE" ||
      enabledDrawingMode === "ADD_LAYOUT_LINE" ||
      enabledDrawingMode === "ADD_INNER_LINE"
    ) {
      const local = toLocalCoords(worldPos);
      let next = [...(drawingPointsRef.current || []), local];
      // ADD_PROFILE_LINE on a POLYLINE/STRIP host: on the 2nd click, snap the
      // drawn segment perpendicular to the guide — anchor kept at the drawn
      // crossing, transverse offsets preserved (zero-delta slide).
      if (enabledDrawingMode === "ADD_PROFILE_LINE" && next.length === 2) {
        const host = selectedAnnotationRef.current;
        if (host && host.type !== "POLYGON" && host.points?.length >= 2) {
          const corrected = slideProfileLineAlongGuide({
            guidePoints: host.points,
            closeLine: !!host.closeLine,
            profilePoints: next,
            deltaPos: { x: 0, y: 0 },
          });
          if (corrected?.length === 2) next = corrected;
        }
      }
      setDrawingPoints(next);
      drawingPointsRef.current = next;
      drawingLayerRef.current?.setPoints?.(next);
      return;
    }

    // --- RAMP: accumulate the median line (local pixel space). DrawingLayer
    // renders the in-progress line; Enter/Escape (keydown effect) finishes,
    // committing a centered band POLYGON + slope guideLine. ---
    if (enabledDrawingMode === "RAMP") {
      const local = toLocalCoords(worldPos);
      const next = [...(drawingPointsRef.current || []), local];
      setDrawingPoints(next);
      drawingPointsRef.current = next;
      drawingLayerRef.current?.setPoints?.(next);
      return;
    }

    // --- ADD_INNER_POINT: drop a Steiner point inside a polygon ---
    // Silent reject if the click is outside any polygon's filled area or
    // inside one of its cuts.
    if (enabledDrawingMode === "ADD_INNER_POINT") {
      const local = toLocalCoords(worldPos);
      const polygon = findPolygonContaining(local, annotations);
      if (polygon) {
        await createInnerPointService({
          annotation: polygon,
          localPos: local,
          baseMap: calibrationBaseMap,
        });
      }
      return;
    }

    // --- OPENING_SEGMENT: one-click fixed-length opening placement ---
    if (enabledDrawingMode === "OPENING_SEGMENT") {
      const state = openingSegmentStateRef.current;
      if (!state || state.fits === false) return; // no preview / doesn't fit
      onCommitDrawingRef.current({
        points: [
          { x: state.p1.x, y: state.p1.y },
          { x: state.p2.x, y: state.p2.y },
        ],
        options: state.free
          ? {}
          : {
              openingHostId: state.hostAnnotationId,
              openingHostSegmentStartPointId: state.segStartId,
              openingHostSegmentEndPointId: state.segEndId,
              openingHostArcControlPointId: state.arcControlId ?? null,
              openingHostSegStartPx: state.segStart,
              openingHostSegEndPx: state.segEnd,
              openingHostDistanceM:
                state.hostDistancePx * (meterByPxRef.current || 1),
            },
      });
      // Sticky tool: stay in OPENING_SEGMENT for the next placement; the
      // preview recomputes on the next mouse move.
      openingSegmentStateRef.current = null;
      openingPreviewLayerRef.current?.clear();
      snappingLayerRef.current?.update(null);
      return;
    }

    // --- MOVE_ANNOTATION / ROTATE_ANNOTATION: grab a point of an annotation,
    // then move / rotate relative to it (useAnnotationTransformTool) ---
    if (isTransformToolMode(enabledDrawingMode)) {
      const transformLocalPos = toLocalCoords(worldPos);
      let transformSnap = transformToolSnapRef.current;
      // A FREE_TEXT box / an OBJECT_3D or RECTANGLE footprint / a POINT dot is
      // grabbable anywhere (no vertices of its own): a click that landed on its node,
      // away from any snap, grabs it at the clicked point (same contract as
      // a snap: x / y + annotationId). A snap that names no annotation (the
      // id-less side of a RECTANGLE, see getBestSnap) keeps its position and
      // takes the node under the cursor.
      if (
        !transformSnap ||
        !(transformSnap.annotationId ?? transformSnap.previewAnnotationId)
      ) {
        const target = event?.target ?? event?.evt?.target;
        const bodyNode = target?.closest?.(
          '[data-node-type="ANNOTATION"][data-annotation-type="FREE_TEXT"], [data-node-type="ANNOTATION"][data-annotation-type="TABLE"], [data-node-type="ANNOTATION"][data-annotation-type="OBJECT_3D"], [data-node-type="ANNOTATION"][data-annotation-type="BLOCK_INSTANCE"], [data-node-type="ANNOTATION"][data-annotation-type="RECTANGLE"], [data-node-type="ANNOTATION"][data-annotation-type="POINT"]'
        );
        const bodyId = bodyNode?.dataset?.nodeId;
        // A POINT is always grabbed by its centre, wherever its dot is hit.
        const pointCenter =
          bodyNode?.dataset?.annotationType === "POINT"
            ? annotations?.find((a) => a.id === bodyId)?.point
            : null;
        if (bodyId) {
          transformSnap = {
            x: pointCenter?.x ?? transformSnap?.x ?? transformLocalPos.x,
            y: pointCenter?.y ?? transformSnap?.y ?? transformLocalPos.y,
            type: transformSnap?.type ?? "NODE",
            annotationId: bodyId,
            annotationType: bodyNode.dataset.annotationType,
          };
        }
      }
      onTransformToolClickRef.current?.({
        mode: enabledDrawingMode,
        localPos: transformLocalPos,
        rawLocalPos: transformToolRawPosRef.current,
        orthoAngleDeg: orthoSnapAngleOffsetRef.current || 0,
        shiftKey: Boolean(event.shiftKey || event.evt?.shiftKey),
        snap: transformSnap,
      });
      return;
    }

    // --- SPLIT_POLYLINE_CLICK: single-click split at snap point ---
    if (enabledDrawingMode === "SPLIT_POLYLINE_CLICK") {
      const snap = currentSnapRef.current;
      if (!snap) return;
      const result = await onSplitPolylineClickPoint(snap);
      if (result?.status === "split_done") {
        setSplitFlashPoint({ x: snap.x, y: snap.y });
      }
      return;
    }

    // --- SPLIT_POLYLINE: 2-click snap-based polyline split ---
    if (enabledDrawingMode === "SPLIT_POLYLINE") {
      const snap = currentSnapRef.current;
      if (!snap) return; // No snap → ignore click

      // Convert snap pixel position to drawingPoints for visual feedback
      const pose = viewportRef.current?.getPose?.() || { x: 0, y: 0, k: 1 };
      const localX = snap.x;
      const localY = snap.y;

      const result = await onSplitPolylineClick(snap);
      if (result?.status === "first_point_set") {
        setDrawingPoints([{ x: localX, y: localY }]);
        drawingPointsRef.current = [{ x: localX, y: localY }];
      } else if (result?.status === "split_done") {
        setDrawingPoints([]);
        drawingPointsRef.current = [];
      }
      // On error, keep current state
      return;
    }

    if (MULTI_POINT_DRAWING_MODES.includes(enabledDrawingMode)) {
      // A pending `*N`: this click validates the repeated points only.
      if (applyPendingPatternRepeat()) return;

      // --- ORTHO_PATHS intercept: run BFS tracing instead of adding a point ---
      // (not for POLYGON_CLICK — polygon detection uses annotation geometry, not ORTHO_PATHS)
      const currentDetectMode = smartDetectRef.current?.getSelectedDetectMode?.();
      if (currentDetectMode === "ORTHO_PATHS" && showSmartDetectRef.current && enabledDrawingMode !== "POLYGON_CLICK") {
        let localPos = toLocalCoords(worldPos);

        // Apply shift-snap (ortho/45°) before adding the point
        if ((event.shiftKey || event.evt?.shiftKey) && drawingPointsRef.current.length > 0) {
          const lastPoint = drawingPointsRef.current[drawingPointsRef.current.length - 1];
          const prevPoint = drawingPointsRef.current[drawingPointsRef.current.length - 2];
          const offset = orthoSnapAngleOffsetRef.current;
          localPos = snapToAngle(localPos, lastPoint, offset, 45, prevPoint);
        }

        // Add click point to drawing points so DrawingLayer renders the polyline in progress
        const newPoints = [...drawingPointsRef.current, localPos];
        setDrawingPoints(newPoints);
        drawingPointsRef.current = newPoints;

        // Convert local coords to source image pixel coords
        const pixelX = (localPos.x - baseMapImageOffset.x) / baseMapImageScale;
        const pixelY = (localPos.y - baseMapImageOffset.y) / baseMapImageScale;

        // Build visited segments from existing annotations + committed this session
        const existingAnnotationSegments = (annotations || [])
          .filter((a) => a.points && a.points.length >= 2 && ["POLYLINE", "POLYGON"].includes(a.type))
          .map((a) =>
            a.points.map((p) => ({
              x: (p.x - baseMapImageOffset.x) / baseMapImageScale,
              y: (p.y - baseMapImageOffset.y) / baseMapImageScale,
            }))
          );
        // committedOrthoSegmentsRef has image-pixel coords of all previously validated
        // detections — no need to also add drawingPoints (would double-exclude and
        // cause tiny BFS results). The merge function handles overlap cleanup.
        const allVisitedSegments = [
          ...existingAnnotationSegments,
          ...committedOrthoSegmentsRef.current,
        ];

        // Run async ortho path tracing
        (async () => {
          try {
            const polylines = await smartDetectRef.current.runOrthoPaths({
              clickX: pixelX,
              clickY: pixelY,
              visitedSegments: allVisitedSegments,
            });
            if (polylines && polylines.length > 0) {
              // Convert from image pixel coords to local coords
              const localPolylines = polylines.map((seg) =>
                seg.map((p) => ({
                  x: p.x * baseMapImageScale + baseMapImageOffset.x,
                  y: p.y * baseMapImageScale + baseMapImageOffset.y,
                }))
              );
              detectedOrthoPathsRef.current = { imageCoords: polylines, localCoords: localPolylines };
              transientOrthoPathsRef.current?.updatePaths(localPolylines);
            } else {
              detectedOrthoPathsRef.current = null;
              transientOrthoPathsRef.current?.clear();
            }
          } catch (err) {
            console.error("[ORTHO_PATHS] tracing error:", err);
          }
        })();
        return; // Don't add a regular drawing point
      }

      // Read the placed points from the REF, not the state: the multi-length
      // branch below syncs the ref synchronously, so a later click landing in
      // the same React batch would otherwise anchor on a stale last point.
      const placedPoints = drawingPointsRef.current;

      // Apply snapping if Shift is pressed or ortho snap is enabled
      let finalPos = toLocalCoords(worldPos);
      if ((event.shiftKey || event.evt?.shiftKey) && placedPoints.length > 0) {
        const lastPoint = placedPoints[placedPoints.length - 1];
        const prevPoint = placedPoints[placedPoints.length - 2];
        const offset = orthoSnapAngleOffsetRef.current;
        finalPos = snapToAngle(finalPos, lastPoint, offset, 45, prevPoint);
      }
      // Apply fixed length constraint
      if (fixedLengthRef.current && placedPoints.length > 0) {
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;
        finalPos = applyFixedLengthConstraint({
          lastPointPx: placedPoints[placedPoints.length - 1],
          candidatePointPx: finalPos,
          fixedLengthMeters: fixedLengthRef.current,
          meterPerPixel: hasScale ? mbp : 1,
        });
      }

      // Multi-length series ("6;0.2;2;0.2"): the cursor gives the direction, the
      // typed values give the distances → one click places N collinear segments.
      // The series is consumed (buffer cleared) so the next click is free again.
      const lengthsSeries = fixedLengthsRef.current;
      if (lengthsSeries && placedPoints.length > 0) {
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;
        const expanded = expandConstraintLengths({
          lastPointPx: placedPoints[placedPoints.length - 1],
          directionPointPx: finalPos,
          lengths: lengthsSeries,
          meterPerPixel: hasScale ? mbp : 1,
        });
        if (expanded.length > 0) {
          const seriesPoints = [...placedPoints, ...expanded];
          setDrawingPoints(seriesPoints);
          drawingPointsRef.current = seriesPoints;
          // Force DrawingLayer to use the new points immediately (bypasses the
          // render cycle — the mousemove preview reads the ref).
          drawingLayerRef.current?.setPoints?.(seriesPoints);
          releaseLengthConstraint();
          return;
        }
      }

      // 1. Ajouter le point (Déclenche un re-render de DrawingLayer pour la partie statique)
      // A pending « Marches » count inserts its steps before the point.
      const nextPoints = [
        ...placedPoints,
        ...takePendingStepPoints(placedPoints[placedPoints.length - 1], finalPos),
        finalPos,
      ];
      setDrawingPoints(nextPoints);
      drawingPointsRef.current = nextPoints;
      // The typed length is consumed by this point: the next segment is free.
      if (fixedLengthRef.current && placedPoints.length > 0) {
        releaseLengthConstraint();
      }

      // 2. Si on a fini (ex: double clic ou fermeture), on commit
      // if (isClosing) { saveToDb(drawingPoints); setDrawingPoints([]); }
    }

    // --- CASE 2: ONE_CLICK (Auto-commit after 1 point) ---
    // REVOLUTION_AXIS_PLACEMENT drops a plan axis on a vertical base map and
    // REPOSITION_REVOLUTION_PLACEMENT moves an existing one: same single-click
    // gesture, told apart by the commit router (MainMapEditorV3).
    else if (["ONE_CLICK", "REVOLUTION_AXIS_PLACEMENT", "REPOSITION_REVOLUTION_PLACEMENT", REFERENCE_POINT_DRAWING_MODE, BASE_MAP_POINT_HEIGHT_DRAWING_MODE].includes(enabledDrawingMode)) {
      // Apply snapping if Shift is pressed or ortho snap is enabled
      let finalPos = toLocalCoords(worldPos);
      if ((event.shiftKey || event.evt?.shiftKey) && drawingPoints.length > 0) {
        const lastPoint = drawingPoints[drawingPoints.length - 1];
        const offset = orthoSnapAngleOffsetRef.current;
        finalPos = snapToAngle(finalPos, lastPoint, offset);
      }
      // Apply fixed length constraint
      if (fixedLengthRef.current && drawingPoints.length > 0) {
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;
        finalPos = applyFixedLengthConstraint({
          lastPointPx: drawingPoints[drawingPoints.length - 1],
          candidatePointPx: finalPos,
          fixedLengthMeters: fixedLengthRef.current,
          meterPerPixel: hasScale ? mbp : 1,
        });
      }

      // RECTANGLE placed in one click: the click ends the X / Y entry (the
      // typed dimensions stay for the next placements).
      if (
        isRectangleOneClickPlacement(enabledDrawingMode, newAnnotationRef.current) &&
        rectCurrentAxisRef.current
      ) {
        setRectAxis(null);
      }

      // 1. Ajouter le point (Déclenche un re-render de DrawingLayer pour la partie statique)
      setDrawingPoints(prev => [...prev, finalPos]);
      drawingPointsRef.current = [finalPos];
      commitPoint();
    }

    // --- CASE 3: MEASURE / SEGMENT (Auto-commit after 2 points) ---
    else if (["MEASURE", "IMAGE_SCALE", "SEGMENT", "POLYLINE_SEGMENT", "STRIP_SEGMENT", "RECTANGLE", "POLYLINE_RECTANGLE", "POLYGON_RECTANGLE", "CUT_RECTANGLE", RECTANGLE_FILL_ZONE_MODE, "REVOLUTION_AXIS_SECTION", "COTE_TWO_CLICK", "LOCALIZED_REPAIR", "JOIN_ANNOTATIONS", "CHAT_REPAIR"].includes(enabledDrawingMode)) {
      let finalPos = toLocalCoords(worldPos);

      // Apply Angle Snap (Ortho) if Shift is held or ortho snap is enabled
      if ((event.shiftKey || event.evt?.shiftKey) && drawingPoints.length > 0) {
        const lastPoint = drawingPoints[drawingPoints.length - 1];
        const offset = orthoSnapAngleOffsetRef.current;
        finalPos = snapToAngle(finalPos, lastPoint, offset);
      }
      // Apply fixed length constraint
      if (fixedLengthRef.current && drawingPoints.length > 0) {
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;
        finalPos = applyFixedLengthConstraint({
          lastPointPx: drawingPoints[drawingPoints.length - 1],
          candidatePointPx: finalPos,
          fixedLengthMeters: fixedLengthRef.current,
          meterPerPixel: hasScale ? mbp : 1,
        });
      }

      // Apply rectangle X/Y typed-dimensions override for the second point
      const isRectangleMode = ["RECTANGLE", "POLYLINE_RECTANGLE", "POLYGON_RECTANGLE", "CUT_RECTANGLE", RECTANGLE_FILL_ZONE_MODE, "REVOLUTION_AXIS_SECTION"].includes(enabledDrawingMode);
      if (
        isRectangleMode &&
        drawingPoints.length === 1 &&
        newAnnotationRef.current?.type === "RECTANGLE"
      ) {
        // RECTANGLE annotation: locked / typed dimensions + placement rotation
        finalPos = getRectangleSecondCorner(drawingPoints[0], finalPos);
      } else if (isRectangleMode && drawingPoints.length === 1) {
        const metrics = rectMetricsRef.current || {};
        if (metrics.rectX != null || metrics.rectY != null) {
          const lastPoint = drawingPoints[0];
          const mbp = meterByPxRef.current;
          const hasScale = Number.isFinite(mbp) && mbp > 0;
          const mPerPx = hasScale ? mbp : 1;
          const angleDeg =
            enabledDrawingMode === "REVOLUTION_AXIS_SECTION"
              ? 0
              : orthoSnapAngleOffsetRef.current || 0;
          if (enabledDrawingMode !== "REVOLUTION_AXIS_SECTION") {
            // POLYGON / POLYLINE / CUT: typed dims are magnitudes, the
            // cursor picks the quadrant (same maths as the preview).
            finalPos = getDrawnRectangleFromTwoPoints({
              p1: lastPoint,
              p2: finalPos,
              orthoSnapAngleOffset: orthoSnapAngleOffsetRef.current,
              meterByPx: mbp,
              metrics,
            }).corners[2];
          } else if (angleDeg === 0) {
            if (metrics.rectX != null) finalPos = { ...finalPos, x: lastPoint.x + metrics.rectX / mPerPx };
            if (metrics.rectY != null) finalPos = { ...finalPos, y: lastPoint.y + metrics.rectY / mPerPx };
          } else {
            const theta = (-angleDeg * Math.PI) / 180;
            const cos = Math.cos(theta);
            const sin = Math.sin(theta);
            const fdx = finalPos.x - lastPoint.x;
            const fdy = finalPos.y - lastPoint.y;
            const projX = fdx * cos + fdy * sin;
            const projY = -fdx * sin + fdy * cos;
            const dx_local = metrics.rectX != null ? metrics.rectX / mPerPx : projX;
            const dy_local = metrics.rectY != null ? metrics.rectY / mPerPx : projY;
            finalPos = {
              x: lastPoint.x + dx_local * cos - dy_local * sin,
              y: lastPoint.y + dx_local * sin + dy_local * cos,
            };
          }
        }
      }

      // Calculate the new list of points
      const nextPoints = [...drawingPoints, finalPos];

      // Update State (for visual feedback if it doesn't close immediately)
      setDrawingPoints(nextPoints);
      // The typed length is consumed by this point.
      if (fixedLengthRef.current && drawingPoints.length > 0) {
        releaseLengthConstraint();
      }

      // Check if finished
      if (nextPoints.length === 2) {
        // 1. Force Ref Update immediately (React state is too slow)
        drawingPointsRef.current = nextPoints;

        // LOCALIZED_REPAIR: the rectangle is an ephemeral selection region, not
        // an annotation. Compute the repair proposal and discard the drawn
        // points (the flashing-green proposal replaces them; Space commits).
        if (enabledDrawingMode === "LOCALIZED_REPAIR") {
          handleLocalizedRepairRectangle(nextPoints);
          setDrawingPoints([]);
          drawingPointsRef.current = [];
        } else if (enabledDrawingMode === "JOIN_ANNOTATIONS") {
          // JOIN_ANNOTATIONS: same ephemeral rectangle — the wall ends inside
          // it are joined right away (useHandleJoinAnnotationsRect) and the
          // tool stays armed for the next rectangle.
          onJoinAnnotationsRectRef.current?.(twoPointsToRect(nextPoints));
          setDrawingPoints([]);
          drawingPointsRef.current = [];
        } else if (enabledDrawingMode === "CHAT_REPAIR") {
          // CHAT_REPAIR: the rectangle is the zone of a chat « Réparation »;
          // it is handed to the chat panel and the mode exits right away.
          onChatRepairRectRef.current?.(twoPointsToRect(nextPoints));
          setDrawingPoints([]);
          drawingPointsRef.current = [];
          dispatch(setEnabledDrawingMode(null));
        } else {
          // 2. Trigger Commit
          // This will call onCommitDrawingRef.current(points) inside InteractionLayer
          commitPolyline(event);
          if (enabledDrawingMode === "MEASURE" || enabledDrawingMode === "IMAGE_SCALE") dispatch(setEnabledDrawingMode(null));
          if (isRectangleMode) clearRectBuffers();
        }
      }


    }

    // --- CASE 3b: CIRCLE / ARC (Auto-commit after 3 points) ---
    else if (["CIRCLE", "POLYLINE_CIRCLE", "POLYGON_CIRCLE", "CUT_CIRCLE", "ARC", "POLYLINE_ARC"].includes(enabledDrawingMode)) {
      let finalPos = toLocalCoords(worldPos);

      if ((event.shiftKey || event.evt?.shiftKey) && drawingPoints.length > 0) {
        const lastPoint = drawingPoints[drawingPoints.length - 1];
        const offset = orthoSnapAngleOffsetRef.current;
        finalPos = snapToAngle(finalPos, lastPoint, offset);
      }
      // Apply fixed length constraint
      if (fixedLengthRef.current && drawingPoints.length > 0) {
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;
        finalPos = applyFixedLengthConstraint({
          lastPointPx: drawingPoints[drawingPoints.length - 1],
          candidatePointPx: finalPos,
          fixedLengthMeters: fixedLengthRef.current,
          meterPerPixel: hasScale ? mbp : 1,
        });
      }

      const nextPoints = [...drawingPoints, finalPos];
      setDrawingPoints(nextPoints);
      // The typed length is consumed by this point.
      if (fixedLengthRef.current && drawingPoints.length > 0) {
        releaseLengthConstraint();
      }

      if (nextPoints.length === 3) {
        drawingPointsRef.current = nextPoints;
        commitPolyline(event);
      }
    }

    // --- CASE 3c: CIRCLE_RADIUS (center -> radius, auto-commit on 2nd click) ---
    // REVOLUTION_AXIS_PLAN shares the whole gesture (centre, then a point that
    // fixes BOTH the radius and the diameter orientation) — only its commit
    // differs: it keeps the raw [centre, edge] pair instead of polygonizing.
    // PHOTO_POSE (Photos module) is the same gesture: the pair fixes the
    // photo's position, camera direction and range; its commit writes
    // db.photos (never db.annotations).
    else if (["POLYLINE_CIRCLE_RADIUS", "POLYGON_CIRCLE_RADIUS", "REVOLUTION_AXIS_PLAN", "PHOTO_POSE"].includes(enabledDrawingMode)) {
      let finalPos = toLocalCoords(worldPos);

      // 1st click → drop the center, then wait for the radius.
      if (drawingPoints.length === 0) {
        setDrawingPoints([finalPos]);
        drawingPointsRef.current = [finalPos];
        return;
      }

      // 2nd click → edge point. Apply the locked radius (if any) measured from
      // the center, then commit the [center, edge] pair.
      const center = drawingPoints[0];
      if (fixedLengthRef.current) {
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;
        finalPos = applyFixedLengthConstraint({
          lastPointPx: center,
          candidatePointPx: finalPos,
          fixedLengthMeters: fixedLengthRef.current,
          meterPerPixel: hasScale ? mbp : 1,
        });
      }

      const nextPoints = [center, finalPos];
      setDrawingPoints(nextPoints);
      drawingPointsRef.current = nextPoints;
      // The typed radius is consumed by this circle.
      if (fixedLengthRef.current) releaseLengthConstraint();
      commitPolyline(event);
    }

    // -- CASE 4: SURFACE_DROP — click-based OpenCV contour detection over the
    //    visible viewport (the "Remplissage" tool).
    else if (enabledDrawingMode === "SURFACE_DROP") {
      // "Utiliser les contours" mode: instead of the OpenCV image flood fill,
      // reuse the annotation-geometry detection (the S-key POLYGON_CLICK algo)
      // triggered from the click position. Runs sync but is wrapped async so
      // the cursor spinner paints and Escape can cancel.
      // Same when there is no image to read: "Ignorer le fond de plan" checked
      // or base map image hidden — the surface is bounded by annotations only.
      if (useOutlinesRef.current || ignoreBaseMap || hideBaseMapImage) {
        // Ignore additional clicks while a run is in flight.
        if (surfaceOutlineRunningRef.current) return;

        const outlineLocalPos = toLocalCoords(worldPos);
        // Same node-merge tolerance as runPolygonDetection.
        const tolerance = getDetectionTolerancePx(
          meterByPxRef.current,
          basePoseRef.current?.k
        );

        surfaceOutlineRunningRef.current = true;
        const controller = new AbortController();
        surfaceOutlineAbortRef.current = controller;
        screenCursorRef.current?.move(
          lastMouseScreenPosRef.current.screenPos.x,
          lastMouseScreenPosRef.current.screenPos.y
        );
        screenCursorRef.current?.showSpinner();

        try {
          // Yield one frame so the spinner paints before the sync compute.
          await new Promise((r) => requestAnimationFrame(r));
          if (controller.signal.aborted) return;

          const result = detectPolygonFromAnnotations({
            annotations: withBaseMapVectorSegments(
              annotations || [],
              outlineLocalPos
            ),
            drawingPoints: [],
            mousePos: outlineLocalPos,
            tolerance,
            meterByPx: meterByPxRef.current,
          });

          if (controller.signal.aborted) return;
          if (result?.outerRing?.length >= 3) {
            onCommitDrawingRef.current({
              points: result.outerRing,
              options: { closeLine: true, detectedCuts: result.cuts },
            });
          } else {
            // No closed loop of annotations encloses the click point.
            dispatch(
              setToaster({
                message:
                  "Aucun contour détecté : le clic doit être à l'intérieur d'une zone fermée délimitée par des annotations existantes.",
                isError: true,
              })
            );
          }
        } catch (err) {
          if (!controller.signal.aborted) {
            console.error("[SURFACE_DROP outlines] detection failed", err);
            dispatch(
              setToaster({
                message: `Échec de la détection du contour : ${err?.message || err
                  }`,
                isError: true,
              })
            );
          }
        } finally {
          surfaceOutlineRunningRef.current = false;
          surfaceOutlineAbortRef.current = null;
          screenCursorRef.current?.hideSpinner();
        }
        return;
      }

      await cv.load();
      const localPos = toLocalCoords(worldPos);

      // Convert local coords to source image pixel coords
      const pixelX = (localPos.x - baseMapImageOffset.x) / baseMapImageScale;
      const pixelY = (localPos.y - baseMapImageOffset.y) / baseMapImageScale;

      const viewportBounds = editor.viewportInBase?.bounds;
      let viewportBBox;
      if (
        viewportBounds &&
        Number.isFinite(viewportBounds.x) &&
        Number.isFinite(viewportBounds.y) &&
        Number.isFinite(viewportBounds.width) &&
        Number.isFinite(viewportBounds.height)
      ) {
        viewportBBox = {
          x: (viewportBounds.x - baseMapImageOffset.x) / baseMapImageScale,
          y: (viewportBounds.y - baseMapImageOffset.y) / baseMapImageScale,
          width: Math.max(1, viewportBounds.width / baseMapImageScale),
          height: Math.max(1, viewportBounds.height / baseMapImageScale),
        };
      }

      // Build the footprint mask of ALL visible annotations (STRIP, open/closed
      // POLYLINE, POLYGON, POINT) so the flood fill is blocked by every existing
      // annotation — same rasterizer used by the smartDetect detection algos.
      // `annotations` is already visibility-filtered upstream (useAnnotationsV2).
      const POINT_FOOTPRINT_RADIUS_PX = 4;
      let exclusionMaskBuffer, maskWidth, maskHeight;
      if (baseMapImageSize?.width > 0 && baseMapImageSize?.height > 0) {
        const mask = buildExclusionMask(
          annotations || [],
          baseMapImageSize,
          baseMapImageScale,
          baseMapImageOffset,
          baseMapMeterByPx || 0,
          { pointRadiusImgPx: POINT_FOOTPRINT_RADIUS_PX }
        );
        exclusionMaskBuffer = mask.buffer;
        maskWidth = baseMapImageSize.width;
        maskHeight = baseMapImageSize.height;
      }

      // White page base map: nothing to read in the (SVG) image — the fill
      // is bounded by the annotations only, as with "Ignorer le fond de plan".
      const isWhitePage = testIsWhitePageUrl(baseMapImageUrl);

      let points, cuts;
      try {
        ({ points, cuts } = await cv.detectContoursAsync({
          imageUrl: isWhitePage ? null : baseMapImageUrl,
          x: pixelX,
          y: pixelY,
          viewportBBox,
          exclusionMaskBuffer,
          maskWidth,
          maskHeight,
          skipApproxPoly: rawDetection,
          ignoreBaseMap: ignoreBaseMap || isWhitePage,
          colorTolerance,
        }));
      } catch (err) {
        // The worker rejects with { error: string }; a timeout with an Error.
        const reason = err?.error || err?.message || String(err);
        console.error("[SURFACE_DROP] detection failed", reason);
        const isNoArea = /No valid contour|No area found/.test(reason);
        dispatch(
          setToaster({
            message: isNoArea
              ? "Aucune zone détectée à cet endroit. Essayez d'ajuster la tolérance couleur."
              : `Échec de la détection de la zone : ${reason}`,
            isError: true,
          })
        );
        return;
      }
      if (!points?.length) return;

      // Convert returned points from source pixel coords back to local coords
      const toLocal = (p) => ({
        x: p.x * baseMapImageScale + baseMapImageOffset.x,
        y: p.y * baseMapImageScale + baseMapImageOffset.y,
      });
      const rawLocalPoints = points.map(toLocal);
      const rawLocalCuts = cuts?.map(cut => ({
        ...cut,
        points: cut.points.map(toLocal),
      }));

      let localPoints, localCuts;
      if (rawDetection) {
        localPoints = rawLocalPoints;
        localCuts = rawLocalCuts;
      } else {
        ({ points: localPoints, cuts: localCuts } = alignPolygonsToGrid(
          rawLocalPoints,
          rawLocalCuts,
          {
            referenceAngle: orthoSnapAngleOffsetRef.current || null,
            meterByPx: baseMapMeterByPx || 0,
          }
        ));
      }

      const filteredCuts = filterSurfaceDropCuts(localCuts, {
        noCuts,
        noSmallCuts,
        baseMapImageScale,
      });

      // Apply convex hull to polygons with too many points (> 42)
      const CONVEX_HULL_THRESHOLD = 42;
      let finalPoints = localPoints;
      let finalCuts = filteredCuts;
      if (convexHullEnabled) {
        if (localPoints.length > CONVEX_HULL_THRESHOLD) {
          finalPoints = convexHull(localPoints);
        }
        if (finalCuts) {
          finalCuts = finalCuts.map((cut) =>
            cut.points?.length > CONVEX_HULL_THRESHOLD
              ? { ...cut, points: convexHull(cut.points) }
              : cut
          );
        }
      }

      const topMiddlePoint = getTopMiddlePoint(finalPoints);
      const pose = getTargetPose(); // getTargetPose retourne basePose par défaut
      const worldX = topMiddlePoint.x * pose.k + pose.x;
      const worldY = topMiddlePoint.y * pose.k + pose.y;
      const screenPos = viewportRef.current?.worldToScreen(worldX, worldY);
      if (onCommitPointsFromSurfaceDrop) {
        onCommitPointsFromSurfaceDrop({ points: finalPoints, cuts: finalCuts, screenPos });
      }
    }

    // -- CASE 4b: ROOM_CLICK — the « Pièce » tool (see detectRoomAtPoint).
    //    The candidate room under the cursor is committed with Space. Clicks
    //    draw a rectangle instead: the 1st one places a corner — the
    //    rectangle then drives the detection — and the 2nd one creates the
    //    rectangle as drawn.
    else if (enabledDrawingMode === "ROOM_CLICK") {
      const localPos = toLocalCoords(worldPos);
      const firstPoint = roomFirstPointRef.current;
      if (!firstPoint) {
        roomFirstPointRef.current = localPos;
        roomCandidateRef.current = null;
        transientDetectedPolygonRef.current?.clear();
      } else {
        const points = getRoomManualRectangle(firstPoint, localPos);
        resetRoomDraft();
        const isFlat =
          Math.abs(localPos.x - firstPoint.x) < 1e-6 ||
          Math.abs(localPos.y - firstPoint.y) < 1e-6;
        if (!isFlat) {
          onCommitDrawingRef.current({ points, options: { closeLine: true } });
        }
      }
    }

    // -- CASE 4c: COLOR_DETECT — the « Auto » tool: the click picks a colour
    //    and creates the polygons of every zone of that colour.
    else if (enabledDrawingMode === COLOR_DETECT_MODE) {
      runColorDetect(toLocalCoords(worldPos));
    }

    // -- CASE 5: COLOR_PICKER (pick a pixel color from the base map)
    else if (enabledDrawingMode === "COLOR_PICKER") {
      const localPos = toLocalCoords(worldPos);
      const pixelX = (localPos.x - baseMapImageOffset.x) / baseMapImageScale;
      const pixelY = (localPos.y - baseMapImageOffset.y) / baseMapImageScale;
      await cv.load();
      // White page base map: every pixel is white, nothing to decode.
      const { colorHex } = testIsWhitePageUrl(baseMapImageUrl)
        ? { colorHex: "#ffffff" }
        : await cv.getPixelColorAsync({
            imageUrl: baseMapImageUrl,
            x: pixelX,
            y: pixelY,
          });
      if (colorHex) {
        dispatch(setColorToReplace(colorHex));
      }
      dispatch(setEnabledDrawingMode(null));
    }

    else if (enabledDrawingMode === "SMART_DETECT") {
      commitPolyline(event);
    }

    else if (!enabledDrawingMode) {
      const nativeTarget = event.nativeEvent?.target || event.target;

      // A0. Image-mode LEGEND selection.
      // Independent of showBgImage / selectedNode plumbing: a click on the
      // legend toggles a dedicated flag, and any click elsewhere clears it.
      // This drives EditedLegendLayer's chrome (frame + resize handles).
      if (imageModeEnabledRef.current) {
        const hitLegend = nativeTarget.closest?.('[data-node-type="LEGEND"]');
        if (hitLegend) {
          dispatch(setImageModeLegendSelected(true));
          return;
        } else if (imageModeLegendSelectedRef.current) {
          dispatch(setImageModeLegendSelected(false));
          // fall through — other selections may still apply
        }
      }

      // A. DÉTECTION DU CLIC SUR UN POINT (VERTEX)
      // Les points auront data-node-type="VERTEX"
      const hitPoint = nativeTarget.closest?.('[data-node-type="VERTEX"]');

      if (hitPoint) {
        const { pointId, annotationId } = hitPoint.dataset;

        // SELECT mode: usePointDrag is gated (no drag), so handle vertex
        // click selection here. Mirrors the usePointDrag CAS B behavior so
        // clicks on points behave identically across modes:
        //   shift+click → toggle in multi-selection
        //   click on already-selected point → toggle its type (square ↔ circle)
        //   click on unselected point → select it
        // We also auto-select the parent annotation when starting from a
        // fresh state, since SELECT mode users can click a vertex directly.
        if (interactionMode === "SELECT") {
          const isAlreadySelected = selectedPointIds.includes(pointId);
          if (selectedNode?.nodeId !== annotationId) {
            const annotation = annotations?.find((a) => a.id === annotationId);
            dispatch(setSelectedItem({
              id: annotationId,
              nodeId: annotationId,
              type: "NODE",
              nodeType: "ANNOTATION",
              annotationType: annotation?.type,
              listingId: annotation?.listingId,
              annotationTemplateId: annotation?.annotationTemplateId,
              partId: null,
              partType: null,
            }));
          }
          if (event.shiftKey) {
            dispatch(toggleSelectedPointId(pointId));
            if (isAlreadySelected) {
              // Point removed from the multi-selection: don't force it back as
              // the representative — the reducer reconciles to a remaining
              // point (or clears it), so it deselects immediately.
              return;
            }
          } else if (isAlreadySelected) {
            onToggleAnnotationPointType?.({ pointId, annotationId });
          } else {
            dispatch(setSelectedPointIds([pointId]));
          }
          dispatch(setSubSelection({ pointId, partType: "VERTEX" }));
          return;
        }

        // Si l'annotation est déjà sélectionnée, on gère le shift+click
        if (selectedNode?.nodeId === annotationId) {
          if (event.shiftKey) {
            // Shift+click: toggle point in multi-selection
            const wasSelected = selectedPointIds.includes(pointId);
            dispatch(toggleSelectedPointId(pointId));
            // Only make the point the representative when ADDING it. When
            // removing, leave the representative to the reducer's reconcile so
            // the clicked point deselects immediately (otherwise it stays
            // highlighted until another point is clicked).
            if (!wasSelected) {
              dispatch(setSubSelection({ pointId, partType: "VERTEX" }));
            }
          }
          // Normal click selection + toggle type is handled by usePointDrag mouseUp
          return;
        }
      } else if (!event.shiftKey) {
        // Plain click elsewhere (on the line or empty) deselects the points.
        // A shift+click never auto-clears points: it is additive (e.g. adding a
        // segment to a mixed points + segments selection).
        if (selectedPointId) dispatch(setSubSelection({ pointId: null }));
        if (selectedPointIds.length > 0) dispatch(clearSelectedPointIds());
      }

      // 2. Ensuite les Parts (Segments / Contours)
      // On cherche un élément avec data-part-id
      const hitPart = nativeTarget.closest?.('[data-part-id]');

      if (hitPart) {
        const { partId, nodeId, partType } = hitPart.dataset;
        const isParentSelected = selectedNode?.nodeId === nodeId;

        if (isParentSelected) {
          const isMultiSelectable =
            partType === "SEG" ||
            partType === "CUT_SEG" ||
            partType === "CUT" ||
            partType === "HOLE_SEG";
          if (event.shiftKey && isMultiSelectable) {
            // Keep any existing point selection: shift+click on a segment adds
            // it to the mixed (points + segments) selection rather than
            // replacing the vertices, so the user can curate both kinds.
            // Multi-segment selection. The first shift+click after a single
            // segment selection has to PROMOTE the existing selectedPartId
            // into selectedPartIds — otherwise toggling only ever tracks the
            // latest click and the original selection is lost.
            const alreadyInMulti = selectedPartIds.includes(partId);
            // Compute the post-dispatch multi state so we can sync the
            // single-selection slot to a still-selected part (otherwise the
            // green highlight sticks to the segment we just removed).
            let nextMulti;
            if (selectedPartIds.length === 0) {
              nextMulti = [];
              if (selectedPartId && selectedPartId !== partId) nextMulti.push(selectedPartId);
              nextMulti.push(partId);
              dispatch(setSelectedPartIds(nextMulti));
            } else if (alreadyInMulti && selectedPartIds.length > 1) {
              nextMulti = selectedPartIds.filter((id) => id !== partId);
              dispatch(toggleSelectedPartId(partId));
            } else if (alreadyInMulti) {
              nextMulti = [];
              dispatch(clearSelectedPartIds());
            } else {
              nextMulti = [...selectedPartIds, partId];
              dispatch(toggleSelectedPartId(partId));
            }
            console.log("Toggle Part Selection:", partId, partType, "nextMulti=", nextMulti);
            // Pick a representative for the single-selection slot:
            // - if the clicked part is still in the multi → it stays current
            // - else fall back to any remaining part, or clear
            let nextSinglePartId = null;
            let nextSinglePartType = null;
            if (nextMulti.includes(partId)) {
              nextSinglePartId = partId;
              nextSinglePartType = partType;
            } else if (nextMulti.length > 0) {
              nextSinglePartId = nextMulti[0];
              nextSinglePartType = nextSinglePartId.split("::")[1];
            }
            dispatch(setSubSelection({
              partId: nextSinglePartId,
              partType: nextSinglePartType,
            }));
            return;
          }
          console.log("Selecting Part:", partId, partType);
          // Toggle single part selection — clears any multi-part state.
          if (selectedPartIds.length > 0) {
            dispatch(clearSelectedPartIds());
          }
          const nextPartId = selectedPartId === partId ? null : partId;
          const nextPartType = selectedPartId === partId ? null : partType;
          dispatch(setSubSelection({ partId: nextPartId, partType: nextPartType }));
          return;
        }
      }

      // 3. Ensuite les Noeuds
      const hit = nativeTarget.closest?.("[data-node-type]");
      if (hit) {
        console.log("[InteractionLayer] selected node", hit?.dataset)

        // 3a. Click on a version image in BASE_MAPS viewer → select the base
        // map itself (not the version: versions are picked from the
        // « Versions » list / tree). A click on the already selected base
        // map deselects, like the IMAGE hit-rect of PrintZoneLayer.
        if (hit?.dataset?.nodeType === "BASE_MAP_VERSION") {
          const baseMap = calibrationBaseMapRef.current;
          const alreadySelected =
            selectedItems?.[0]?.type === "BASE_MAP" &&
            selectedItems[0].id === baseMap?.id;
          if (!baseMap?.id || alreadySelected) {
            dispatch(clearSelection());
          } else {
            dispatch(
              setSelectedItem({
                id: baseMap.id,
                type: "BASE_MAP",
                listingId: baseMap.listingId,
              })
            );
          }
          setHiddenAnnotationIds([]);
          dispatch(setAnnotationToolbarPosition(null));
        }

        else if (
          !showBgImage && hit?.dataset?.nodeType === "BASE_MAP"
          || showBgImage && hit?.dataset?.nodeType === "BG_IMAGE"

        ) {
          dispatch(clearSelection());
          // dispatch(setSelectedNode(null)); // Legacy
          // dispatch(setSelectedNodes([])); // Legacy
          setHiddenAnnotationIds([]);
          dispatch(setAnnotationToolbarPosition(null));
        }

        // Photo pseudo-annotation (Photos / Viewer modules): select the photo
        // (grid highlight + dedicated right-panel properties) and stop — the
        // "photo::" id exists in no table, so it must never enter the
        // annotation selection / toolbar paths.
        else if (isPhotoNodeId(hit?.dataset?.nodeId)) {
          const photoId = getPhotoIdFromNodeId(hit.dataset.nodeId);
          dispatch(setSelectedPhotoId(photoId));
          dispatch(setSelectedItem({ id: photoId, type: "PHOTO" }));
          dispatch(setSelectedMenuItemKey("SELECTION_PROPERTIES"));
          if (tooltipData) setTooltipData(null);
          return;
        }

        // --- 1b. ANNOTATION LABEL (chip "label::<id>") ---
        // Usually handled by the pointerup path (the chip is draggable, so
        // the world click doesn't fire); kept for the fallback paths.
        else if (
          hit?.dataset?.annotationType === "LABEL" &&
          isAnnotationLabelNodeId(hit?.dataset?.nodeId)
        ) {
          const parentAnnotation = annotations?.find(
            (a) => a.id === getAnnotationIdFromLabelNodeId(hit.dataset.nodeId)
          );
          dispatch(
            setSelectedItem(
              buildAnnotationLabelSelectionItem({
                annotation: parentAnnotation,
                nodeId: hit.dataset.nodeId,
                nodeContext: hit.dataset.nodeContext,
              })
            )
          );
          dispatch(setAnnotationToolbarPosition(null));
          if (tooltipData) setTooltipData(null);
          return;
        }

        // --- 2. GESTION DES ANNOTATIONS ---
        else if (
          hit?.dataset?.nodeType === "ANNOTATION" && !showBgImage
          || hit?.dataset?.nodeContext === "BG_IMAGE"
        ) {
          const annotation = annotations?.find((a) => a.id === hit?.dataset.nodeId);

          let panelAnchor = null;
          if (annotation) panelAnchor = getAnnotationEditionPanelAnchor(annotation);

          console.log("debug_2701_clicked_annotation", annotation, panelAnchor)

          // --- 2.1. GESTION DES ANNOTATIONS ---

          let _selectedItems = [...selectedItems];
          const newItem = {
            id: hit.dataset.nodeId,
            type: "NODE",
            nodeId: hit.dataset.nodeId,
            nodeType: hit.dataset.nodeType, // "ANNOTATION"
            annotationType: hit.dataset.annotationType, // "POLYLINE", "MARKER", etc.
            listingId: hit.dataset.nodeListingId,
            annotationTemplateId: annotation?.annotationTemplateId,
            nodeContext: hit.dataset.nodeContext, // Optional but useful for EditedObjectLayer
            // maille info → lets the map highlight the whole mesh group (see
            // MeshSelectionHighlight); selection itself stays single.
            isMeshCell: annotation?.isMeshCell ?? false,
            parentAnnotationId: annotation?.parentAnnotationId ?? null,
            partId: null,
            partType: null
          };

          // Tab then cycles through the annotations under this click.
          if (!event.shiftKey) recordPickStack(event);

          if (event.shiftKey) {
            // Toggle
            dispatch(toggleItemSelection(newItem));
            // Update local var for immediate logic (toolbar)
            const exists = _selectedItems.find(i => i.id === newItem.id);
            if (exists) {
              _selectedItems = _selectedItems.filter(i => i.id !== newItem.id);
            } else {
              _selectedItems.push(newItem);
            }
          } else {
            // Replace
            _selectedItems = [newItem];
            dispatch(setSelectedItem(newItem));
            dispatch(setShowAnnotationsProperties(true));
          }


          // -- Afichage du toolbar pour édition --

          if (_selectedItems.length > 1) {
            const _annotations = annotations.filter((a) => _selectedItems.some((s) => s.nodeId === a.id));
            const bbox = mergeBboxes(_annotations.map((a) => getAnnotationBBox(a)));
            if (bbox) {
              panelAnchor = { x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height / 2 };
              console.log("debug_151_panelAnchor", panelAnchor);
            }
          }

          if (panelAnchor) {
            // 2. Convertir LOCAL -> MONDE
            const isBgContext = hit?.dataset?.nodeContext === "BG_IMAGE";
            const pose = isBgContext ? bgPose : getTargetPose();

            const worldX = panelAnchor.x * pose.k + pose.x;
            const worldY = panelAnchor.y * pose.k + pose.y;

            // 3. Convertir MONDE -> ÉCRAN (Viewport)
            const screenPos = viewportRef.current?.worldToScreen(worldX, worldY);


            if (_selectedItems.length > 1) {
              dispatch(setAnnotationsToolbarPosition(screenPos));
            } else {
              console.log("debug_2701_setAnnotationToolbarPosition", screenPos);
              dispatch(
                setAnnotationToolbarPosition({ x: screenPos?.x, y: screenPos?.y })
              );
            }

            if (tooltipData) setTooltipData(null);
          }

        }
        else if (showBgImage && hit?.dataset?.nodeType !== "ANNOTATION") {
          // Legacy handling for non-annotation nodes in BG mode (Legend?)
          // dispatch(setSelectedNode(hit?.dataset));
          dispatch(setSelectedItem({
            id: hit.dataset.nodeId,
            nodeId: hit.dataset.nodeId,
            type: "NODE",
            nodeType: hit.dataset.nodeType,
            nodeContext: hit.dataset.nodeContext,
            partId: null,
            partType: null
          }));
          setHiddenAnnotationIds([hit?.dataset.nodeId]);
        }


      }

      else {
        dispatch(clearSelection());
        clearPickStack();
        // dispatch(setSelectedNode(null));
        // dispatch(setSelectedNodes([]));
        setHiddenAnnotationIds([]);
      }
    }
  };

  // --- ALTIMÉTRIE SOUS LE CURSEUR ---
  // Absolute altitude (base map Z + height above the plan) of what lies
  // under the pointer: the hovered annotation (DOM hit, valid in every
  // mode — drawing, pan, drag) else, on a scan base map (« Scène 3D »), the
  // scan relief under the pointer (height map). Called on every pointer
  // move when the mode is on.
  const formatAltitude = (value) => `${value.toFixed(2)} m`;

  const updateCursorAltitude = ({ worldPos, viewportPos, event }) => {
    const badge = cursorAltitudeBadgeRef.current;
    if (!badge) return;
    const baseMap = calibrationBaseMapRef.current;
    const transform = baseMap ? getBaseMapTransform(baseMap) : null;
    if (!transform || transform.orientation === "VERTICAL") {
      badge.hide();
      return;
    }
    const baseMapZ = transform.position.y || 0;
    const { byId } = cursorAltitudeIndexRef.current;
    const localPos = toLocalCoords(worldPos);

    // 1. hovered annotation
    const nativeTarget = event?.nativeEvent?.target || event?.target;
    const hitId = nativeTarget?.closest?.("[data-node-type='ANNOTATION']")
      ?.dataset?.nodeId;
    const hovered = hitId ? byId.get(hitId) : null;
    if (hovered) {
      const heights = getAnnotationHeightAtPoint({
        annotation: hovered,
        point: localPos,
        meterByPx: meterByPxRef.current || 0,
      });
      if (heights) {
        badge.update({
          x: viewportPos.x,
          y: viewportPos.y,
          main: `Z ${formatAltitude(baseMapZ + heights.bottom)}`,
          secondary:
            heights.top != null
              ? `haut ${formatAltitude(baseMapZ + heights.top)}`
              : "",
        });
        return;
      }
    }

    // 2. scan base map: relief under the pointer
    let pending = false;
    const sceneId = baseMap?.scene3d?.sceneId;
    if (sceneId) {
      const scanBaseMap = {
        scene3d: baseMap.scene3d,
        imageSize: baseMap.getImageSize?.(),
        meterByPx: meterByPxRef.current || 0,
      };
      const heightMap = getScene3dHeightMap(sceneId);
      if (!heightMap) {
        const status =
          getScene3dHeightMapEntryStatus(sceneId) ??
          ensureScene3dHeightMap(sceneId, {
            bbox: baseMap.scene3d.bbox,
            projectId: baseMap.projectId,
          });
        // loading: only matters when the pointer is over the zone
        if (
          status === "LOADING" &&
          getScene3dScanPointFromPx(scanBaseMap, localPos)
        ) {
          pending = true;
        }
      } else {
        const height = getScene3dHeightAtPx(scanBaseMap, localPos, heightMap);
        if (height !== null) {
          badge.update({
            x: viewportPos.x,
            y: viewportPos.y,
            main: `Z ${formatAltitude(baseMapZ + height)}`,
            secondary: "",
          });
          return;
        }
      }
    }

    // 3. base map projected from a local point cloud: relief under the
    // pointer (height map built at creation / update, rebuilt once for the
    // older base maps — localScanHeightMapService)
    if (!sceneId && baseMap?.localScan?.resourceId) {
      const imageSize = baseMap.getImageSize?.();
      const scanBaseMap = {
        imageSize,
        meterByPx: meterByPxRef.current || 0,
      };
      const heightMap = getScene3dHeightMap(
        getLocalScanHeightSceneId(baseMap.id)
      );
      if (!heightMap) {
        const status = ensureLocalScanHeightMap(baseMap);
        const insideImage =
          imageSize &&
          localPos.x >= 0 &&
          localPos.y >= 0 &&
          localPos.x < imageSize.width &&
          localPos.y < imageSize.height;
        if (status === "LOADING" && insideImage) pending = true;
      } else {
        const height = getLocalScanHeightAtPx(scanBaseMap, localPos, heightMap);
        if (height !== null) {
          badge.update({
            x: viewportPos.x,
            y: viewportPos.y,
            main: `Z ${formatAltitude(baseMapZ + height)}`,
            secondary: "",
          });
          return;
        }
      }
    }

    if (pending) {
      badge.update({
        x: viewportPos.x,
        y: viewportPos.y,
        main: "Z …",
        secondary: "relief en préparation",
      });
      return;
    }
    badge.hide();
  };

  // --- GESTION DU MOUVEMENT (Feedback visuel) ---
  const handleWorldMouseMove = ({ worldPos, viewportPos, event, isPanning }) => {

    // CAPTURE / image mode: no snap, no hover detection on annotations.
    // We still record the screen pos so pan/zoom cursor updates stay
    // accurate, but everything below early-returns.
    if (imageModeEnabledRef.current) {
      lastMouseScreenPosRef.current = {
        screenPos: { x: event.clientX, y: event.clientY },
        viewportPos,
      };
      cursorAltitudeBadgeRef.current?.hide();
      return;
    }

    lastMouseScreenPosRef.current = {
      screenPos: { x: event.clientX, y: event.clientY },
      viewportPos: viewportPos
    };

    // Altimetry badge: every mode (drawing, pan, drag included).
    if (cursorAltitudeEnabledRef.current) {
      updateCursorAltitude({ worldPos, viewportPos, event });
    }

    // Highlighter tools: the move only drives the highlighter (no snap, no
    // hover — Shift is the direction lock of the stroke).
    if (isHighlightStrokeMode(enabledDrawingModeRef.current)) {
      moveHighlightStroke(toLocalCoords(worldPos), event, isPanning);
      screenCursorRef.current?.move(viewportPos.x, viewportPos.y);
      return;
    }

    // « Dessin libre »: the move only draws the trace (no snap, no hover).
    if (isFreehandDrawingMode(enabledDrawingModeRef.current)) {
      moveFreehandStroke(toLocalCoords(worldPos), event, isPanning);
      screenCursorRef.current?.move(viewportPos.x, viewportPos.y);
      return;
    }

    // Paste ghost follows the cursor in local image-pixel space.
    if (pasteClipboardRef.current) {
      const localPos = toLocalCoords(worldPos);
      lastPasteLocalPosRef.current = localPos;
      pastePreviewLayerRef.current?.updatePreview(localPos);
      // Point paste: the crosshair shows where the point will land (mounted
      // only then, see pastedPointAnnotation).
      screenCursorRef.current?.move(viewportPos.x, viewportPos.y);

      // Invalidate an asynchronous result as soon as the cursor moves, even
      // if the next scan is still waiting for the throttle.
      if (pasteDetectionModeRef.current === "HOVER") patternRequestRef.current++;

      // HOVER pattern detection: scan a window around the cursor.
      if (
        pasteDetectionModeRef.current === "HOVER" &&
        pasteDetectImageDataRef.current
      ) {
        const scale = baseMapImageScaleRef.current || 1;
        const offset = baseMapImageOffsetRef.current || { x: 0, y: 0 };
        runPatternDetectHover({
          x: (localPos.x - offset.x) / scale,
          y: (localPos.y - offset.y) / scale,
        });
      }
    }

    const showSmartDetect = showSmartDetectRef.current;
    const dragState = dragStateRef.current;
    const dragAnnotationState = dragAnnotationStateRef.current;

    if (lassoRect) {
      updateLasso(event);
      return;
    }

    if (pointLassoRect) {
      updatePointLasso(event);
      return;
    }


    // --- 1. DÉTECTION DE L'ÉTAT D'INTERACTION ---
    // Est-ce qu'une action prioritaire est en cours ?
    const isInteracting =
      isPanning ||
      dragState?.active ||
      dragAnnotationState?.active ||
      dragBaseMapState?.active ||
      dragLegendState?.active ||
      dragTextState?.active ||
      calibrationDragState?.active ||
      enabledDrawingModeRef.current ||
      selectedNode;

    // --- 2. MISE À JOUR VISUELLE (Tooltip Position) ---
    // On met à jour la position DOM directement pour la fluidité (60fps), 
    // même si on va peut-être le cacher juste après.
    if (tooltipRef.current) {
      const x = viewportPos.x + 15;
      const y = viewportPos.y + 15;
      tooltipRef.current.style.transform = `translate(${x}px, ${y}px)`;
    }

    // --- 3. GESTION DE LA VISIBILITÉ DU TOOLTIP ---
    // Si on interagit, on cache le tooltip via le State React.
    // IMPORTANT : On ne fait PAS de return ici, pour laisser le code de drag s'exécuter.
    if (isInteracting) {
      if (tooltipData) setTooltipData(null);
    }

    // --- 4. EXÉCUTION DES ACTIONS (Drag, Draw, Pan) ---

    // --- DISTANT-POINT AXIS SNAP (issue #282) ---
    // Only while the drawing crosshair is visible (true drawing modes, not the
    // single-click pointer modes which have no branches to align with).
    // With Shift held on a segment drawing mode, the segment being drawn is
    // locked on a snapped direction: the crosshair turns onto that direction
    // and only its branch normal to the segment may lock on a distant point,
    // which slides the new point along the segment.
    let segmentConstraint = null;
    if (
      (event.shiftKey || event.evt?.shiftKey) &&
      SEGMENT_DRAWING_MODES.includes(enabledDrawingMode)
    ) {
      const pts = drawingPointsRef.current || [];
      const lastPoint = pts[pts.length - 1];
      if (lastPoint) {
        const prevPoint = MULTI_POINT_DRAWING_MODES.includes(enabledDrawingMode)
          ? pts[pts.length - 2]
          : null;
        const pos = snapToAngle(
          toLocalCoords(worldPos),
          lastPoint,
          orthoSnapAngleOffsetRef.current,
          45,
          prevPoint
        );
        const dx = pos.x - lastPoint.x;
        const dy = pos.y - lastPoint.y;
        const length = Math.hypot(dx, dy);
        if (length > 1e-6) {
          const dir = { x: dx / length, y: dy / length };
          segmentConstraint = { lastPoint, dir, pos, frame: getAxisFrameFromDirection(dir) };
        }
      }
    }

    // Editor grid snap: recomputed on every move by the gesture that owns it
    // (vertex drag, marker-like drag, drawing) — cleared first.
    gridSnapRef.current = null;
    showGridSnapMarker(null);

    let axisSnap = null;
    const axisSnapActive =
      Boolean(enabledDrawingMode) &&
      !POINTER_CLICK_MODES.includes(enabledDrawingMode) &&
      snappingEnabled &&
      !isPanning;
    if (axisSnapActive) {
      axisSnap = computeAxisSnap(
        viewportPos,
        segmentConstraint ? { axisFrame: segmentConstraint.frame } : undefined
      );
      if (segmentConstraint && axisSnap?.hasLock && axisSnap.local) {
        // Keep the locked point on the constrained segment line.
        const { lastPoint, dir } = segmentConstraint;
        const t =
          (axisSnap.local.x - lastPoint.x) * dir.x +
          (axisSnap.local.y - lastPoint.y) * dir.y;
        segmentConstraint.pos = {
          x: lastPoint.x + t * dir.x,
          y: lastPoint.y + t * dir.y,
        };
      }
      if (!axisSnap?.hasLock) {
        axisSnapRef.current = null;
      } else if (segmentConstraint) {
        axisSnapRef.current = { ...segmentConstraint.pos, shiftConstrained: true };
      } else {
        axisSnapRef.current = axisSnap.local;
      }
      axisSnapLayerRef.current?.update(axisSnap?.markers || null);
      screenCursorRef.current?.setSnappedBranches(axisSnap?.snappedBranches || null);
    } else {
      axisSnapRef.current = null;
      axisSnapLayerRef.current?.update(null);
      screenCursorRef.current?.setSnappedBranches(null);
    }

    // Mise à jour du curseur visuel (ScreenCursor).
    // When an axis snap is locked, move the crosshair onto the corrected
    // position so the rotated branches visually pass through the aligned point.
    if (enabledDrawingMode || dragState?.active || dragAnnotationState?.active) {
      const cursorX = axisSnap?.screen?.x ?? viewportPos.x;
      const cursorY = axisSnap?.screen?.y ?? viewportPos.y;
      updateFreeTextGhostScale();
      screenCursorRef.current?.setRotationOverride(
        segmentConstraint ? segmentConstraint.frame.angleDeg : null
      );
      screenCursorRef.current?.move(cursorX, cursorY);
    }

    // Nettoyage visuel pendant le Pan
    if (isPanning) {
      closingMarkerRef.current?.update(null);
      snappingLayerRef.current?.update(null);
      axisSnapLayerRef.current?.update(null);
    }

    // A0. SEGMENT DRAG (EDIT mode) — the whole edge follows the cursor;
    // with the angle lock the endpoints slide along the adjacent edges.
    const segDrag = segmentDragStateRef.current;
    if (segDrag) {
      if (segDrag.pending && !segDrag.active) {
        const dx = event.clientX - segDrag.startMouseScreen.x;
        const dy = event.clientY - segDrag.startMouseScreen.y;
        if (Math.hypot(dx, dy) < 3) return;
        segDrag.active = true;
        setDragCursor("move");
        // Hide the static render of every annotation sharing a moved point;
        // the transient layer draws the moved version.
        const ann = annotations?.find((a) => a.id === segDrag.annotationId);
        if (segDrag.kind === "LAYOUT_LINE_SAMPLE") {
          // Nothing to hide: the static node follows the live position
          // (layoutLineSampleDragStore).
          setDragCursor("grabbing");
        } else if (segDrag.kind === "LAYOUT_LINE") {
          // The transient layer redraws the host polygon with the moved line.
          setHiddenAnnotationIds([segDrag.annotationId]);
        } else if (ann?.points?.length) {
          const n = ann.points.length;
          const movedIds = [
            ann.points[segDrag.segmentIndex]?.id,
            ann.points[(segDrag.segmentIndex + 1) % n]?.id,
          ].filter(Boolean);
          const affectedIds = (annotations ?? [])
            .filter((a) =>
              movedIds.some(
                (id) =>
                  a.points?.some((p) => p.id === id) ||
                  a.cuts?.some((c) => c.points?.some((p) => p.id === id))
              )
            )
            .map((a) => a.id);
          setHiddenAnnotationIds(affectedIds);
        }
      }
      if (segDrag.active && segDrag.kind === "LAYOUT_LINE_SAMPLE") {
        // The pair of sample bars slides along the line, bar by bar: it
        // moves by as many bars as the cursor crossed since the grab.
        const barIndex = getClosestLayoutLineBarIndex(
          segDrag.bars,
          toLocalCoords(worldPos)
        );
        if (barIndex >= 0) {
          const samplePosition = getLayoutLineSamplePosition(
            segDrag.startSampleStart + barIndex - segDrag.startBarIndex,
            segDrag.bars.length
          );
          if (samplePosition !== segDrag.samplePosition) {
            segDrag.samplePosition = samplePosition;
            setLayoutLineSampleDrag({
              annotationId: segDrag.annotationId,
              lineIndex: segDrag.lineIndex,
              samplePosition,
            });
          }
        }
      } else if (segDrag.active && segDrag.kind === "LAYOUT_LINE") {
        // Whole layout line (ligne de calepinage) translated by the cursor
        // delta — every point of the line moves, the polygon stays put.
        const ann = annotations?.find((a) => a.id === segDrag.annotationId);
        const linePoints = ann?.layoutLines?.[segDrag.lineIndex]?.points;
        if (linePoints?.length) {
          const localPos = toLocalCoords(worldPos);
          const dx = localPos.x - segDrag.startLocal.x;
          const dy = localPos.y - segDrag.startLocal.y;
          // The translated line stays connected to the outer contour (ends
          // extended / shortened), preview and commit alike.
          const movedPoints = fitLayoutLineToAnnotation(
            linePoints.map((g) => ({ ...g, x: g.x + dx, y: g.y + dy })),
            ann
          );
          const movesById = {};
          for (const g of movedPoints) {
            const id = g?.pointId ?? g?.id;
            if (id && Number.isFinite(g.x) && Number.isFinite(g.y)) {
              movesById[id] = { x: g.x, y: g.y };
            }
          }
          segDrag.movesById = movesById;
          setSegmentDragState({ ...segDrag });
        }
      } else if (segDrag.active) {
        const ann = annotations?.find((a) => a.id === segDrag.annotationId);
        if (ann?.points?.length >= 2) {
          const localPos = toLocalCoords(worldPos);
          const closed = ann.closeLine || ann.type === "POLYGON";
          const delta = {
            x: localPos.x - segDrag.startLocal.x,
            y: localPos.y - segDrag.startLocal.y,
          };
          const moves = computeSegmentDragMoves({
            points: ann.points,
            closed,
            segmentIndex: segDrag.segmentIndex,
            delta,
            anglesLocked,
          });
          const movesById = {};
          for (const m of moves) {
            const id = ann.points[m.index]?.id;
            if (id) movesById[id] = { x: m.x, y: m.y };
          }
          segDrag.movesById = movesById;
          setSegmentDragState({ ...segDrag });
        }
      }
      return; // the gesture belongs to the segment drag — no snap, no pan
    }

    // A. DRAG POINT (Vertex) — délégué à usePointDrag
    if (dragState?.pending || dragState?.active) {

      // Snap detection during active drag (VERTEX, MIDPOINT, PROJECTION)
      // Skipped while Shift is held: the ortho constraint (usePointDrag) takes over.
      const orthoConstrainHeld = event.shiftKey || event.evt?.shiftKey;
      let snapOverride = null;
      if (dragState?.active && snappingEnabled && orthoConstrainHeld) {
        currentSnapRef.current = null;
        snappingLayerRef.current?.update(null);
        axisSnapLayerRef.current?.update(null);
      } else if (dragState?.active && snappingEnabled) {
        const imageScale = getTargetScale();
        const currentCameraZoom = viewportRef.current?.getZoom() || 1;
        const scale = imageScale * currentCameraZoom;
        const localPos = toLocalCoords(worldPos);
        const snapThreshold = SNAP_THRESHOLD_ABSOLUTE / scale;

        // Exclude the dragged point(s) from snap targets. In multi-selection
        // shared-vertex mode every matched pointId moves with the cursor —
        // without excluding them all, the drag would instantly snap onto a
        // coincident sibling sitting under the cursor.
        const _ds = dragStateRef.current;
        const dragPointIds = new Set(
          _ds?.multiVertex?.pointIds ?? [_ds?.originalPointId || _ds?.pointId]
        );
        const annotationsExcludingDragPoint = annotations?.map(ann => ({
          ...ann,
          points: ann.points?.filter(pt => !dragPointIds.has(pt.id)),
          cuts: ann.cuts?.map(cut => ({
            ...cut,
            points: cut.points?.filter(pt => !dragPointIds.has(pt.id)),
          })),
          guideLines: ann.guideLines?.map((gl) => ({
            ...gl,
            points: gl?.points?.filter(
              (g) => !dragPointIds.has(g.pointId) && !dragPointIds.has(g.id)
            ),
          })),
        }));

        const snapResult = withBaseMapVectorVertexSnap(
          getBestSnap(localPos, annotationsExcludingDragPoint, snapThreshold, { vertex: true, midpoint: true, projection: true }),
          localPos,
          snapThreshold
        );

        if (snapResult?.type === "VERTEX") {
          currentSnapRef.current = snapResult;
          snapOverride = { x: snapResult.x, y: snapResult.y, pointId: snapResult.id };

          const pose = getTargetPose();
          const worldSnapX = snapResult.x * pose.k + pose.x;
          const worldSnapY = snapResult.y * pose.k + pose.y;
          const screenSnap = viewportRef.current?.worldToViewport(worldSnapX, worldSnapY);
          if (screenSnap) {
            snappingLayerRef.current?.update({ ...screenSnap, type: "VERTEX" });
          }
        } else if (snapResult?.type === "MIDPOINT" || snapResult?.type === "PROJECTION") {
          const pose = getTargetPose();
          const worldSnapX = snapResult.x * pose.k + pose.x;
          const worldSnapY = snapResult.y * pose.k + pose.y;
          const screenSnap = viewportRef.current?.worldToViewport(worldSnapX, worldSnapY);

          // For PROJECTION, check screen distance — skip snap if too far (>10px)
          let screenDistance;
          let tooFar = false;
          if (snapResult.type === 'PROJECTION' && screenSnap) {
            const dx = screenSnap.x - viewportPos.x;
            const dy = screenSnap.y - viewportPos.y;
            screenDistance = Math.sqrt(dx * dx + dy * dy);
            tooFar = screenDistance > 10;
          }

          if (tooFar) {
            currentSnapRef.current = null;
            snappingLayerRef.current?.update(null);
          } else {
            currentSnapRef.current = snapResult;
            snapOverride = {
              x: snapResult.x, y: snapResult.y,
              // No insertion target on the side of a RECTANGLE (id-less
              // snap, see getBestSnap): the dragged point only lands on it.
              projectionSnap: snapResult.previewAnnotationId
                ? {
                  annotationId: snapResult.previewAnnotationId,
                  segmentStartId: snapResult.segmentStartId,
                  segmentEndId: snapResult.segmentEndId,
                  cutIndex: snapResult.cutIndex,
                }
                : undefined,
            };

            if (screenSnap) {
              snappingLayerRef.current?.update({ ...screenSnap, type: snapResult.type, screenDistance });
            }
          }
        } else {
          currentSnapRef.current = null;
          snappingLayerRef.current?.update(null);
        }

        // Distant-point axis snap helpers (same rings as the add-point flow):
        // only when no exact vertex/midpoint/projection snap already applies.
        // The annotations owning the dragged vertex are exempted from the
        // viewport culling so their off-screen vertices still provide axes.
        if (!snapOverride) {
          const axisSnap = computeAxisSnap(viewportPos, {
            excludePointIds: dragPointIds,
            annotationsList: annotations,
            unboundedAnnotationIds: new Set(
              _ds?.multiVertex?.annotationIds ?? _ds?.affectedIds ?? []
            ),
          });
          axisSnapLayerRef.current?.update(axisSnap?.markers || null);
          screenCursorRef.current?.setSnappedBranches(axisSnap?.snappedBranches || null);
          if (axisSnap?.hasLock && axisSnap.local) {
            snapOverride = { x: axisSnap.local.x, y: axisSnap.local.y };
            // A grid node on the locked branch still catches the vertex.
            const gridSnap = computeGridSnapOnAxisLock(axisSnap);
            if (gridSnap) {
              snapOverride = gridSnap;
              showGridSnapMarker(gridSnap);
            }
          }
        } else {
          axisSnapLayerRef.current?.update(null);
          screenCursorRef.current?.setSnappedBranches(null);
        }

        // Editor grid: last resort, when nothing else snapped the vertex.
        if (!snapOverride) {
          const gridSnap = computeGridSnap(localPos);
          if (gridSnap) {
            snapOverride = { x: gridSnap.x, y: gridSnap.y };
            showGridSnapMarker(gridSnap);
          }
        }
      }

      const consumed = handlePointDragMove(worldPos, event, snapOverride);
      if (consumed) return;
    }

    // B1. DRAG BASEMAP (Image de fond) — délégué à useBaseMapDrag
    if (dragBaseMapState?.active) {
      const consumed = handleBaseMapDragMove(worldPos);
      if (consumed) return;
    }

    // B1b. DRAG VERSION — délégué à useVersionDrag
    if (versionDragState?.active) {
      const consumed = handleVersionDragMove(worldPos);
      if (consumed) return;
    }

    // B1c. DRAG CALIBRATION TARGET
    if (calibrationDragState?.active) {
      const consumed = handleCalibrationDragMove(worldPos);
      if (consumed) return;
    }

    // B2. DRAG LEGEND (Légende) — délégué à useLegendDrag
    if (dragLegendState?.active) {
      const consumed = handleLegendDragMove(worldPos);
      if (consumed) return;
    }

    if (dragTextState?.active) {
      const { startMouseWorld, handleType, startWidth } = dragTextState;

      // Calcul du delta.
      // Attention : NodeTextStatic affiche le texte en taille écran fixe (inversé au zoom) ?
      // NON, dans votre NodeTextStatic fourni, vous avez commenté le 'scaleStyle'.
      // Cela veut dire que le texte grossit quand on zoome la carte.
      // Donc 'width' est probablement en unités "Image" ou "Monde".

      // Si le texte est dans le repère image (comme BaseMap) :
      const dxWorld = worldPos.x - startMouseWorld.x;

      // Il faut convertir ce delta Monde en delta "Pixels stockés".
      // Si 'text.width' est en pixels écran absolus (ce qui semble être le cas vu estimateWidthPx),
      // alors il faut projeter le delta monde -> écran -> échelle 1.

      // Cependant, NodeTextStatic utilise : pixelX = x * imageWidth.
      // Et foreignObject width={storedWidth}.
      // Donc storedWidth est en PIXELS de l'espace SVG (qui correspond aux pixels de l'image de fond si zoom=1).

      // Donc DeltaWidth = dxWorld / bgPose.k (pour revenir au référentiel image).
      const dxLocal = dxWorld / bgPose.k;

      let newWidth = startWidth;

      // Si startWidth était null (auto), on doit l'initialiser avec la taille actuelle mesurée
      // C'est complexe sans ref. On peut assumer une valeur par défaut ou forcer l'init au mousedown.

      if (newWidth === 0) newWidth = 100; // Fallback

      if (handleType === 'E') newWidth += dxLocal;
      else if (handleType === 'W') newWidth -= dxLocal;

      newWidth = Math.max(20, newWidth);

      // Update Redux/DB
      // onUpdateAnnotation(id, { width: newWidth });

      return;
    }

    // C. DRAG ANNOTATION (Objet entier) — délégué à useAnnotationDrag
    if (dragAnnotationState?.pending || dragAnnotationState?.active) {
      // Marker-like whole-move (revolution axes): snap the annotation's anchor
      // onto an existing drawn point. Two guards would otherwise block this —
      // `preventSnapping` below excludes every active annotation drag, and
      // `annotationsForSnap` collapses to [selectedAnnotation] as soon as one
      // is selected (which is exactly this case, and an axis has no vertices of
      // its own to snap to). So this block owns the gesture end to end: its own
      // candidate list, its own threshold, its own marker.
      let dragSnapTarget = null;
      if (
        snappingEnabled &&
        dragAnnotationState?.active &&
        !dragAnnotationState.partType &&
        !dragAnnotationState.isWrapper &&
        dragAnnotationState.anchorLocal &&
        !(event.shiftKey || event.evt?.shiftKey)
      ) {
        const scale = getTargetScale() * (viewportRef.current?.getZoom() || 1);
        const cursorLocal = toLocalCoords(worldPos);
        const rawAnchor = {
          x: dragAnnotationState.anchorLocal.x + (cursorLocal.x - dragAnnotationState.startMouseInLocal.x),
          y: dragAnnotationState.anchorLocal.y + (cursorLocal.y - dragAnnotationState.startMouseInLocal.y),
        };
        const others = (annotations ?? []).filter(
          (a) => a.id !== dragAnnotationState.selectedAnnotationId
        );
        const snap = getBestSnap(rawAnchor, others, SNAP_THRESHOLD_ABSOLUTE / scale, {
          vertex: true,
          midpoint: true,
          projection: false,
        });
        if (snap) {
          dragSnapTarget = { x: snap.x, y: snap.y };
          const pose = getTargetPose();
          const screenSnap = viewportRef.current?.worldToViewport(
            snap.x * pose.k + pose.x,
            snap.y * pose.k + pose.y
          );
          if (screenSnap)
            snappingLayerRef.current?.update({ ...screenSnap, type: snap.type });
        } else {
          snappingLayerRef.current?.update(null);
          // Editor grid: the anchor lands on the grid when no point is near.
          const gridSnap = computeGridSnap(rawAnchor);
          if (gridSnap) {
            dragSnapTarget = { x: gridSnap.x, y: gridSnap.y };
            showGridSnapMarker(gridSnap);
          }
        }
      }
      // Glued OPENING whole-move: the free delta is mapped onto the host
      // glue curve (polyline axis / STRIP median) — the opening slides along
      // its wall and stops at the segment ends. Same math as the commit
      // (moveOpeningAlongHostService) so the ghost lands where it persists.
      let constrainDelta = null;
      if (
        dragAnnotationState?.active &&
        !dragAnnotationState.partType &&
        !dragAnnotationState.isWrapper
      ) {
        const draggedOpening = annotations?.find(
          (a) => a.id === dragAnnotationState.selectedAnnotationId
        );
        if (isOpeningAnnotation(draggedOpening) && draggedOpening.points?.length === 2) {
          const rel = openingRelRows?.find((r) => r.openingAnnotationId === draggedOpening.id);
          const host = rel && annotations?.find((a) => a.id === rel.hostAnnotationId);
          if (rel && host) {
            const mbp = meterByPxRef.current;
            const [q1, q2] = draggedOpening.points;
            const center0 = { x: (q1.x + q2.x) / 2, y: (q1.y + q2.y) / 2 };
            constrainDelta = (raw) => {
              const slide = getOpeningHostSlide({
                opening: draggedOpening,
                host,
                targetCenter: { x: center0.x + raw.x, y: center0.y + raw.y },
                meterByPx: mbp,
                notchPointIds:
                  rel.carve?.mode === "CONTOUR" ? rel.carve.notchPointIds ?? [] : [],
                preferredAnchor: {
                  startId: rel.hostSegmentStartPointId,
                  endId: rel.hostSegmentEndPointId,
                  arcControlId: rel.hostArcControlPointId ?? null,
                },
              });
              return slide ? slide.delta : raw;
            };
          }
        }
      }
      // Nomenclature item, disc drag (the pointer stays): the axes of the
      // disc snap on the discs already placed, a crosshair shows them
      // (NomenclatureItemLayer). Shift bypasses the snap.
      if (
        dragAnnotationState?.active &&
        dragAnnotationState.partType === "LABEL_BOX" &&
        !dragAnnotationState.isWrapper
      ) {
        const draggedItem = annotations?.find(
          (a) => a.id === dragAnnotationState.selectedAnnotationId
        );
        if (isNomenclatureItem(draggedItem) && draggedItem.labelPoint) {
          const scale = getTargetScale() * (viewportRef.current?.getZoom() || 1);
          const snapDisabled = Boolean(event.shiftKey || event.evt?.shiftKey);
          constrainDelta = createNomenclatureItemDragConstraint({
            item: draggedItem,
            annotations,
            tolerance: AXIS_SNAP_SCREEN_PX / scale,
            getDisabled: () => snapDisabled,
          });
        }
      }
      const consumed = handleAnnotationDragMove(event, dragSnapTarget, constrainDelta);
      if (consumed) return;
    }

    // D. SNAPPING
    // Correction : On autorise le snapping pendant le dessin (enabledDrawingMode)
    // On l'interdit seulement pour le Pan ou le Drag d'objets lourds
    // Shift outside drawing means the user is starting a selection (lasso or
    // shift+click). Snap helpers would intercept the click — suppress them.
    const isShiftSelection = !enabledDrawingMode && Boolean(event.shiftKey || event.evt?.shiftKey);
    // OPENING_SEGMENT drives its own glue + snap markers — the generic cursor
    // snap would fight it.
    // The revolution axis tools are armed from the annotation toolbar
    // ("Repositionner") or from the tools panel while the user is still in the
    // SELECT interaction mode — that mode must not suppress their snapping, or
    // dropping an axis on an existing point would be impossible.
    const isRevolutionAxisMode = isSnapOnDrawingMode(enabledDrawingMode);
    // In no-mode with nothing selected (and no draw armed), snapping is fully
    // off — no vertex / midpoint / projection marker over a hovered
    // annotation, so a click simply selects it.
    // A selected OPENING (door / window) is edited through its length cote
    // only: no vertex / midpoint / projection helper on hover, so the click
    // goes straight to the cote (or deselects) instead of inserting a vertex.
    const isOpeningSelected = !enabledDrawingMode && isOpeningAnnotation(selectedAnnotation);
    // No-mode "mesure" (cotes toggle ON) on a selected annotation: lengths
    // are edited through the cote labels, no snap at all.
    const isCotesEditSelection = isNoMode && !enabledDrawingMode && Boolean(selectedAnnotation?.id) && showSegmentCotes;
    // FREE_TEXT placement: the text box stays centred on the cursor, it never
    // snaps to the vertices / edges of the other annotations.
    const isFreeTextPlacement = enabledDrawingMode === "ONE_CLICK" && newAnnotation?.type === "FREE_TEXT";
    const preventSnapping = isPanning || dragAnnotationState?.active || dragBaseMapState?.active || POINTER_CLICK_MODES.includes(enabledDrawingMode) || enabledDrawingMode === "OPENING_SEGMENT" || enabledDrawingMode === COLOR_DETECT_MODE || (interactionMode === "SELECT" && !isRevolutionAxisMode) || (isNoMode && !selectedAnnotation?.id && !enabledDrawingMode) || isOpeningSelected || isCotesEditSelection || isShiftSelection || isFreeTextPlacement;

    let snapResult;
    if (snappingEnabled && !preventSnapping) {

      const imageScale = getTargetScale();
      const currentCameraZoom = viewportRef.current?.getZoom() || 1;
      const scale = imageScale * currentCameraZoom;
      const localPos = toLocalCoords(worldPos);
      const snapThreshold = SNAP_THRESHOLD_ABSOLUTE / scale;

      // No-mode edits only the SELECTED annotation: without a selection (and
      // outside a draw) every snap stays off, so hovering a polyline shows no
      // vertex / middle / projection marker and a click simply selects it.
      // With a selection, the segment-drag overlay toggle decides: OFF ≡ DRAW
      // (the projection marker offers add-vertex on segment hover), ON ≡ EDIT
      // (vertex-only snapping, the segment-drag mousedown takes the gesture
      // instead).
      const noModeSelection = isNoMode && Boolean(selectedAnnotation?.id);
      const noModeSegmentDrag = noModeSelection && segmentDragEnabled;
      const snapModes = getSnapModes({
        isDrawing: Boolean(enabledDrawingMode),
        isQuickEdit:
          mapEditorMode === "QUICK_POINTS_CHANGE" ||
          interactionMode === "DRAW" ||
          (noModeSelection && !noModeSegmentDrag),
        hasSelection: Boolean(selectedAnnotation?.id),
        isEditMode: interactionMode === "EDIT" || noModeSegmentDrag,
      });
      // Outside a draw, a guideLine only takes a new point (midpoint /
      // projection marker) once it is itself selected: otherwise no marker
      // covers it and the click selects the line.
      const guideLineSegmentFilter = enabledDrawingMode
        ? undefined
        : (ann, index) =>
            selectedPartId === `${ann.id}::GUIDE_LINE::${index}`;
      snapResult = getBestSnap(localPos, annotationsForSnap, snapThreshold, {
        ...snapModes,
        guideLineSegmentFilter,
      });
      // while drawing: the vertices of the imported vectors of the base map
      if (enabledDrawingMode && snapModes.vertex !== false) {
        snapResult = withBaseMapVectorVertexSnap(snapResult, localPos, snapThreshold);
      }

      if (snapResult) {
        currentSnapRef.current = snapResult;
        const pose = getTargetPose();
        const worldSnapX = snapResult.x * pose.k + pose.x;
        const worldSnapY = snapResult.y * pose.k + pose.y;
        const screenSnap = viewportRef.current?.worldToViewport(worldSnapX, worldSnapY);

        if (screenSnap) {
          // Compute screen distance for PROJECTION type (used to hide helper when too far)
          let screenDistance;
          if (snapResult.type === 'PROJECTION') {
            const dx = screenSnap.x - viewportPos.x;
            const dy = screenSnap.y - viewportPos.y;
            screenDistance = Math.sqrt(dx * dx + dy * dy);
          }
          snappingLayerRef.current?.update({ ...screenSnap, type: snapResult.type, screenDistance });
        }
      } else {
        snappingLayerRef.current?.update(null);
      }
    } else {
      // Nettoyage si on ne snap pas
      snappingLayerRef.current?.update(null);
      // No stale snap may survive for a selected opening (the drag paths
      // above own the ref in the other prevented cases).
      if (isOpeningSelected || isCotesEditSelection || isFreeTextPlacement) currentSnapRef.current = null;
    }

    // D2. EDITOR GRID SNAP (« Grille » command) — the point being drawn, or
    // the point clicked by the move / rotate tools, lands on the grid when nothing
    // stronger holds: no vertex / midpoint snap, no projection within its
    // display range, no distant-point axis lock, no Shift constraint.
    {
      let pointSnapActive = Boolean(snapResult);
      if (snapResult?.type === "PROJECTION") {
        const pose = getTargetPose();
        const screenSnap = viewportRef.current?.worldToViewport(
          snapResult.x * pose.k + pose.x,
          snapResult.y * pose.k + pose.y
        );
        pointSnapActive =
          Boolean(screenSnap) &&
          Math.hypot(screenSnap.x - viewportPos.x, screenSnap.y - viewportPos.y) <=
            TRANSFORM_PROJECTION_SNAP_MAX_PX;
      }
      // Move / rotate tools: every click placing a free point — the move
      // destination, and for the rotation its pivot, its reference axis (2/3)
      // and its target (3/3). Only the grab click of the move tool is left
      // out: it needs a point of an annotation.
      const gridAllowedForMode = isTransformToolMode(enabledDrawingMode)
        ? transformPhase !== "IDLE" ||
          enabledDrawingMode === ROTATE_ANNOTATION_MODE
        : POINT_PLACEMENT_DRAWING_MODES.includes(enabledDrawingMode);
      if (
        enabledDrawingMode &&
        gridAllowedForMode &&
        snappingEnabled &&
        !preventSnapping &&
        !pointSnapActive &&
        !axisSnapRef.current &&
        !segmentConstraint &&
        !(event.shiftKey || event.evt?.shiftKey)
      ) {
        const gridSnap = computeGridSnap(toLocalCoords(worldPos));
        if (gridSnap) {
          gridSnapRef.current = { x: gridSnap.x, y: gridSnap.y };
          showGridSnapMarker(gridSnap);
        }
      } else if (
        enabledDrawingMode &&
        gridAllowedForMode &&
        snappingEnabled &&
        !preventSnapping &&
        !pointSnapActive &&
        axisSnapRef.current &&
        !segmentConstraint &&
        !(event.shiftKey || event.evt?.shiftKey)
      ) {
        // Axis lock + grid: the locked point slides along its branch onto a
        // grid node of that branch. It stays an axis lock (same commit /
        // preview path), only its position moves.
        const gridSnap = computeGridSnapOnAxisLock(axisSnap);
        if (gridSnap) {
          axisSnap = { ...axisSnap, local: gridSnap };
          axisSnapRef.current = gridSnap;
          showGridSnapMarker(gridSnap);
        }
      }
    }

    // MOVE_ANNOTATION / ROTATE_ANNOTATION: the carried annotations follow the
    // (snapped) cursor.
    if (isTransformToolMode(enabledDrawingMode)) {
      // A PROJECTION snap has no distance threshold (closest edge wins, the
      // marker is merely hidden when far): only honour it within the
      // marker's display range, otherwise the carried annotations stay glued
      // to the nearest edge.
      let transformSnap = snapResult ?? null;
      if (transformSnap?.type === "PROJECTION") {
        const pose = getTargetPose();
        const screenSnap = viewportRef.current?.worldToViewport(
          transformSnap.x * pose.k + pose.x,
          transformSnap.y * pose.k + pose.y
        );
        const screenDistance = screenSnap
          ? Math.hypot(screenSnap.x - viewportPos.x, screenSnap.y - viewportPos.y)
          : Infinity;
        if (screenDistance > TRANSFORM_PROJECTION_SNAP_MAX_PX) transformSnap = null;
      }
      // Shift (move): ortho lock from the clicked point — it takes over the
      // snaps, like the Shift-constrained vertex drag.
      const transformShift = Boolean(event.shiftKey || event.evt?.shiftKey);
      const transformRawPos = toLocalCoords(worldPos);
      if (
        transformShift &&
        (transformPhase === "MOVE" || transformPhase === "MOVE_COPY")
      ) {
        transformSnap = null;
        snappingLayerRef.current?.update(null);
      }
      transformToolSnapRef.current = transformSnap;
      transformToolRawPosRef.current = transformRawPos;
      onTransformToolMoveRef.current?.({
        rawLocalPos: transformRawPos,
        orthoAngleDeg: orthoSnapAngleOffsetRef.current || 0,
        // Same precedence as the click: a point snap, else the distant-point
        // axis lock, else the editor grid, else the free cursor — the preview
        // shows where a click would land.
        localPos:
          Number.isFinite(axisSnapRef.current?.x) &&
          Number.isFinite(axisSnapRef.current?.y)
            ? { x: axisSnapRef.current.x, y: axisSnapRef.current.y }
            : gridSnapRef.current
              ? { ...gridSnapRef.current }
              : toLocalCoords(worldPos),
        snap: transformSnap,
        shiftKey: transformShift,
      });
    }

    // D'. OPENING_SEGMENT PREVIEW — fixed-length segment glued to the nearest
    // wall edge (or free placement when no wall is within 10cm).
    if (enabledDrawingMode === "OPENING_SEGMENT") {
      const cursorLocal = toLocalCoords(worldPos);
      openingLastCursorRef.current = cursorLocal;
      updateOpeningPreviewRef.current?.(cursorLocal);
    }

    // E. DRAWING PREVIEW
    // REVOLUTION_AXIS_PLACEMENT / REPOSITION_REVOLUTION_PLACEMENT: single
    // click, but the inverted-T ghost of the axis follows the cursor
    // (DrawingLayer) from the first mouse move.
    if (POINT_PLACEMENT_DRAWING_MODES.includes(enabledDrawingMode)) {
      const localPos = toLocalCoords(worldPos);
      let previewPos = localPos;

      // Distant-point axis snap baseline (issue #282): align the preview to a
      // distant point when a (possibly rotated) crosshair branch is locked.
      if (axisSnap?.hasLock && axisSnap.local) {
        previewPos = { x: axisSnap.local.x, y: axisSnap.local.y };
      } else if (gridSnapRef.current) {
        // Editor grid snap (lowest priority, see D2)
        previewPos = { ...gridSnapRef.current };
      }

      // Angle snap drawing (use ref to always get latest points, even before re-render)
      const currentDrawingPts = drawingPointsRef.current;
      if (segmentConstraint) {
        // Shift-constrained segment: snapped direction + cross-branch lock
        previewPos = segmentConstraint.pos;
      } else if ((event.shiftKey || event.evt?.shiftKey) && currentDrawingPts.length > 0) {
        const lastPoint = currentDrawingPts[currentDrawingPts.length - 1];
        // Last-segment candidates only in multi-point modes, to match the click path
        const prevPoint = MULTI_POINT_DRAWING_MODES.includes(enabledDrawingMode)
          ? currentDrawingPts[currentDrawingPts.length - 2]
          : null;
        const offset = orthoSnapAngleOffsetRef.current;
        previewPos = snapToAngle(localPos, lastPoint, offset, 45, prevPoint);
      }

      // F. CLOSING DETECTION (screen-distance based, zoom-independent)
      const closingType = newAnnotation?.type;
      const canClose = (closingType === "POLYGON" || closingType === "POLYLINE" || closingType === "CUT" || closingType === "STRIP") && currentDrawingPts.length >= 3;
      if (canClose) {
        const firstPt = currentDrawingPts[0];
        const pose = getTargetPose();
        const worldFirstX = firstPt.x * pose.k + pose.x;
        const worldFirstY = firstPt.y * pose.k + pose.y;
        const screenFirst = viewportRef.current?.worldToViewport(worldFirstX, worldFirstY);
        if (screenFirst) {
          const dx = viewportPos.x - screenFirst.x;
          const dy = viewportPos.y - screenFirst.y;
          const screenDist = Math.sqrt(dx * dx + dy * dy);
          const CLOSING_THRESHOLD_PX = 20;
          if (screenDist < CLOSING_THRESHOLD_PX) {
            if (!isClosingRef.current) {
              isClosingRef.current = true;
              closingMarkerRef.current?.update(screenFirst);
              // Snap preview to first point
              previewPos = firstPt;
            }
          } else {
            if (isClosingRef.current) {
              isClosingRef.current = false;
              closingMarkerRef.current?.update(null);
            }
          }
        }
      }

      // G. FIXED LENGTH CONSTRAINT + SEGMENT LENGTH METRICS
      const lastPt = currentDrawingPts[currentDrawingPts.length - 1];
      rawPreviewPosRef.current = previewPos;
      previewPos = applyLengthConstraintToPreview(lastPt, previewPos);
      updateSegmentLengthMetrics(lastPt, previewPos, viewportPos);

      lastPreviewPosRef.current = previewPos;
      // Pending « Marches »: the ghost of the steps replaces the rubber
      // band; back to it when no step fits any more (aligned segment).
      if (store.getState().mapEditor.stepsBuffer) {
        if (!updateStepsPreview(lastPt, previewPos)) {
          drawingLayerRef.current?.setPatternRepeatPreview?.(null);
        }
      }
      drawingLayerRef.current?.updatePreview(previewPos);
    }

    // --- POLYGON (SURFACE) DETECTION FROM ANNOTATIONS ---
    // Only runs when smart detect is enabled on POLYGON_CLICK.
    if (
      enabledDrawingModeRef.current === "POLYGON_CLICK" &&
      smartDetectEnabledRef.current
    ) {
      const localPos = toLocalCoords(worldPos);
      runPolygonDetection(localPos, annotations, drawingPointsRef.current);
    }

    // --- ROOM DETECTION PREVIEW (« Pièce » tool) ---
    if (enabledDrawingModeRef.current === "ROOM_CLICK") {
      const roomLocalPos = toLocalCoords(worldPos);
      roomLastLocalPosRef.current = roomLocalPos;
      updateRoomWindowOutline(roomLocalPos);
      runRoomDetection(roomLocalPos);
    }

    // --- COLOUR LOUPE (« Auto » tool) ---
    if (enabledDrawingModeRef.current === COLOR_DETECT_MODE) {
      updateColorDetectLoupe(toLocalCoords(worldPos));
    }

    // --- LOGIQUE BRUSH ---
    if (enabledDrawingMode === "BRUSH") {
      if (event.shiftKey && event.buttons === 1) {
        // 1. Position dans l'image
        const localPos = toLocalCoords(worldPos);
        const targetPose = getTargetPose(); // Scale de l'image (ex: fit dans container)
        const currentCameraZoom = viewportRef.current?.getZoom() || 1;
        const totalScale = (targetPose.k || 1) * currentCameraZoom;
        const radiusInImage = SCREEN_BRUSH_RADIUS_PX / totalScale;
        setBrushPath(prev => [...prev, {
          x: localPos.x,
          y: localPos.y,
          r: radiusInImage
        }]);
      }
    }

    // --- Hover « Ligne auto » (walls read from the vectors of the base
    // map): the hook decides whether it runs (switch of the drawing helper).
    if (enabledDrawingMode && autoLineHoverEnabledRef.current) {
      onAutoLineHoverRef.current?.(toLocalCoords(worldPos));
    }

    // --- LOGIQUE SMART DETECT (Optimisée) ---
    // Drives the loupe visual + ROI. The heavy OpenCV analysis is gated
    // downstream in updateSmartDetect via detectionTarget.
    const _detTargetMove = getEffectiveDetectionMode({
      enabledDrawingMode,
      smartDetectEnabled,
    });
    if (
      enabledDrawingMode === "SMART_DETECT" ||
      _detTargetMove === "STRIP" ||
      _detTargetMove === "SEGMENT" ||
      showSmartDetect
    ) {
      updateSmartDetect(lastMouseScreenPosRef.current);
    }

    // --- STRIP / SEGMENT / SEGMENT_SNAP auto-detection on hover ---
    if (
      _detTargetMove === "STRIP" ||
      _detTargetMove === "SEGMENT" ||
      _detTargetMove === "SEGMENT_SNAP"
    ) {
      const localPos = toLocalCoords(worldPos);
      const cursorImgPx = {
        x: (localPos.x - baseMapImageOffset.x) / baseMapImageScale,
        y: (localPos.y - baseMapImageOffset.y) / baseMapImageScale,
      };
      // Skip if cursor hasn't moved enough (in image pixels) since last detect.
      const last = lastStripDetectCursorRef.current;
      const moved = !last
        || Math.abs(cursorImgPx.x - last.x) > 1
        || Math.abs(cursorImgPx.y - last.y) > 1;
      if (_detTargetMove === "SEGMENT_SNAP") {
        // SEGMENT tool: dark-band snapping around the cursor — no loupe ROI,
        // no on-screen mask.
        if (moved) {
          lastStripDetectCursorRef.current = cursorImgPx;
          runSegmentAdjustDetection(cursorImgPx);
        }
      } else {
        const loupeBBox = lastSmartROI.current
          ? {
            x: lastSmartROI.current.x,
            y: lastSmartROI.current.y,
            width: lastSmartROI.current.width,
            height: lastSmartROI.current.height,
          }
          : null;
        if (moved && loupeBBox) {
          lastStripDetectCursorRef.current = cursorImgPx;
          runStripDetectionFromLoupe(cursorImgPx, loupeBBox);
        }
      }
    }

    // --- 5. DÉTECTION DU HOVER (HIT TEST) ---
    // Le Correctif est ici : On ne cherche ce qu'il y a sous la souris 
    // QUE si on est "au repos" (!isInteracting).

    if (!isInteracting) {
      const nativeTarget = event.nativeEvent?.target || event.target;
      const hit = nativeTarget.closest?.("[data-node-type]");

      if (hit) {
        //console.log("hovered node", hit?.dataset);
        setHoveredNode(hit?.dataset);

        // Tooltip Logic. Label / arrows of a section mark
        // (NodeBaseMapLinkStatic, `data-link-nav`): the tooltip previews the
        // base map a click opens — refreshed when the cursor moves between
        // them and the line of the same mark.
        const linkNav = nativeTarget.closest?.("[data-link-nav]")
          ? "1"
          : undefined;
        // Child of a component: the node carries the id of the component,
        // the tooltip shows the hovered child (StaticMapContent wrapper).
        const elementAnnotationId =
          nativeTarget.closest?.("[data-element-annotation-id]")?.dataset
            ?.elementAnnotationId;
        if (
          tooltipData?.nodeId !== hit.dataset.nodeId ||
          tooltipData?.linkNav !== linkNav ||
          tooltipData?.elementAnnotationId !== elementAnnotationId
        ) {
          setTooltipData(
            linkNav || elementAnnotationId
              ? { ...hit.dataset, linkNav, elementAnnotationId }
              : hit.dataset
          );

          // Force immediate update to avoid jump at (0,0)
          requestAnimationFrame(() => {
            if (tooltipRef.current) {
              const x = viewportPos.x + 15;
              const y = viewportPos.y + 15;
              tooltipRef.current.style.transform = `translate(${x}px, ${y}px)`;
            }
          });
        }
      } else {
        // Rien sous la souris
        setHoveredNode(null);
        if (tooltipData) setTooltipData(null);
      }
    } else {
      // Si on interagit, on s'assure de nettoyer l'état survolé
      setHoveredNode(null);
    }
  };

  // --- GESTION CLICK / DRAG ---

  const handleMarkerMouseDown = (e) => {
    // CAPTURE / image mode: skip snap markers entirely.
    if (imageModeEnabledRef.current) return;
    // Left button only: a right click on a PROJECTION / MIDPOINT marker of
    // the selected annotation would insert a vertex (usePointDrag) instead of
    // opening the shortcuts menu (handleContextMenu).
    if (e.button !== 0) return;
    // 1. Prevent Viewport Pan
    e.stopPropagation();
    e.preventDefault();
    const enabledDrawingMode = enabledDrawingModeRef.current;


    // ==================
    // Dessin
    // ==================

    const snap = currentSnapRef.current;
    if (!snap) return;

    // =======================================================
    // Mode Dessin
    // =======================================================
    if (enabledDrawingMode) {

      // A pending `*N`: this click validates the repeated points only.
      if (applyPendingPatternRepeat()) {
        screenCursorRef.current?.triggerFlash();
        return;
      }

      // SPLIT at vertex: if clicking a VERTEX snap on a POLYLINE/STRIP, split immediately
      if (["CLICK", "SPLIT_CLICK"].includes(enabledDrawingMode)
        && newAnnotation?.type === "SPLIT"
        && snap.type === "VERTEX"
        && ["POLYLINE", "STRIP"].includes(snap.annotationType)
      ) {
        onCommitSplitAtVertexRef.current?.(snap.annotationId, snap.id);
        setDrawingPoints([]);
        drawingPointsRef.current = [];
        return;
      }

      // MOVE_ANNOTATION / ROTATE_ANNOTATION: the click landed on the snap marker
      if (isTransformToolMode(enabledDrawingMode)) {
        onTransformToolClickRef.current?.({
          mode: enabledDrawingMode,
          localPos: { x: snap.x, y: snap.y },
          rawLocalPos: transformToolRawPosRef.current,
          orthoAngleDeg: orthoSnapAngleOffsetRef.current || 0,
          shiftKey: Boolean(e.shiftKey),
          snap,
        });
        return;
      }

      // SPLIT_POLYLINE_CLICK: single-click split at snap point (via snap marker)
      if (enabledDrawingMode === "SPLIT_POLYLINE_CLICK") {
        onSplitPolylineClickPointRef.current?.(snap).then((result) => {
          if (result?.status === "split_done") {
            setSplitFlashPoint({ x: snap.x, y: snap.y });
          }
        });
        return;
      }

      // SPLIT_POLYLINE: 2-click snap-based polyline split (via snap marker)
      if (enabledDrawingMode === "SPLIT_POLYLINE") {
        const localX = snap.x;
        const localY = snap.y;
        onSplitPolylineClickRef.current?.(snap).then((result) => {
          if (result?.status === "first_point_set") {
            setDrawingPoints([{ x: localX, y: localY }]);
            drawingPointsRef.current = [{ x: localX, y: localY }];
          } else if (result?.status === "split_done") {
            setDrawingPoints([]);
            drawingPointsRef.current = [];
          }
        });
        return;
      }

      // Reconcile the point-snap with an active ortho constraint (Shift /
      // orthoSnap). With ortho on, the committed point must stay on the ortho
      // axis through the last drawn point, so we project the snapped point onto
      // that axis: the snap then fixes only the free coordinate (matching the
      // on-screen preview), instead of overriding both. The point no longer
      // coincides with the snap target, so it becomes an independent point
      // (no shared id / segment link). Excluded for COMPLETE_ANNOTATION, which
      // relies on landing exactly on existing vertices.
      const orthoActive =
        (e.shiftKey || e.evt?.shiftKey) &&
        drawingPointsRef.current.length > 0 &&
        enabledDrawingMode !== "COMPLETE_ANNOTATION";

      let pointToAdd;
      if (orthoActive) {
        const lastPoint =
          drawingPointsRef.current[drawingPointsRef.current.length - 1];
        const prevPoint = MULTI_POINT_DRAWING_MODES.includes(enabledDrawingMode)
          ? drawingPointsRef.current[drawingPointsRef.current.length - 2]
          : null;
        const projected = snapToAngle(
          { x: snap.x, y: snap.y },
          lastPoint,
          orthoSnapAngleOffsetRef.current,
          45,
          prevPoint
        );
        pointToAdd = { x: projected.x, y: projected.y, type: "square" };
      } else {
        // 1. On prépare l'objet point de base
        pointToAdd = {
          x: snap.x,
          y: snap.y,
          type: "square" // optionnel, pour l'affichage local immédiat
        };

        // 2. LOGIQUE CLÉ : Si c'est un point existant (VERTEX), on passe son ID
        if (snap.type === 'VERTEX') {
          pointToAdd.existingPointId = snap.id;
        }

        // 3. If snapping to a PROJECTION or MIDPOINT on an existing segment,
        // store metadata so the new point can be inserted into the target annotation at creation
        if ((snap.type === 'PROJECTION' || snap.type === 'MIDPOINT') && snap.previewAnnotationId) {
          pointToAdd.snapSegment = {
            annotationId: snap.previewAnnotationId,
            segmentStartId: snap.segmentStartId,
            segmentEndId: snap.segmentEndId,
            cutIndex: snap.cutIndex,
          };
        }
      }

      // Reconcile the point-snap with an active length constraint (typed
      // buffer): the constraint wins — the snap only gives the direction,
      // the typed value gives the distance, matching the rubber-band
      // preview. As with ortho above, the committed point no longer
      // coincides with the snap target, so it becomes an independent point
      // (no shared id / segment link). COMPLETE_ANNOTATION is excluded for
      // the same reason as ortho: it must land exactly on existing vertices.
      const lengthConstraintActive =
        (fixedLengthRef.current || fixedLengthsRef.current) &&
        drawingPointsRef.current.length > 0 &&
        enabledDrawingMode !== "COMPLETE_ANNOTATION";

      if (lengthConstraintActive) {
        const lastPoint =
          drawingPointsRef.current[drawingPointsRef.current.length - 1];
        const mbp = meterByPxRef.current;
        const hasScale = Number.isFinite(mbp) && mbp > 0;

        // Multi-length series ("6;0.2;2"): the snap gives the direction, the
        // typed values give the distances → one click places N collinear
        // segments and consumes the buffer (mirrors the free-click branch).
        const lengthsSeries = fixedLengthsRef.current;
        if (lengthsSeries) {
          const expanded = expandConstraintLengths({
            lastPointPx: lastPoint,
            directionPointPx: pointToAdd,
            lengths: lengthsSeries,
            meterPerPixel: hasScale ? mbp : 1,
          });
          if (expanded.length > 0) {
            const seriesPoints = [...drawingPointsRef.current, ...expanded];
            setDrawingPoints(seriesPoints);
            drawingPointsRef.current = seriesPoints;
            drawingLayerRef.current?.setPoints?.(seriesPoints);
            releaseLengthConstraint();
            screenCursorRef.current?.triggerFlash();
            return;
          }
        }

        if (fixedLengthRef.current) {
          const constrained = applyFixedLengthConstraint({
            lastPointPx: lastPoint,
            candidatePointPx: pointToAdd,
            fixedLengthMeters: fixedLengthRef.current,
            meterPerPixel: hasScale ? mbp : 1,
          });
          pointToAdd = { x: constrained.x, y: constrained.y, type: "square" };
        }
      }

      // ATTENTION : setDrawingPoints est asynchrone.
      // Pour le commit immédiat, on doit construire le tableau manuellement.

      // A pending « Marches » count inserts its steps before the point.
      const newPointsList = [
        ...drawingPointsRef.current,
        ...takePendingStepPoints(
          drawingPointsRef.current[drawingPointsRef.current.length - 1],
          pointToAdd
        ),
        pointToAdd,
      ];
      setDrawingPoints(newPointsList);
      drawingPointsRef.current = newPointsList; // Force ref update pour commit immédiat
      // The typed length is consumed by this point: the next segment is free.
      if (lengthConstraintActive && fixedLengthRef.current) {
        releaseLengthConstraint();
      }

      // On force un flash visuel
      screenCursorRef.current?.triggerFlash();

      // --- COMPLETE_ANNOTATION: identify target annotation on first vertex click ---
      if (enabledDrawingMode === "COMPLETE_ANNOTATION") {
        // Determine which annotation this snap belongs to
        const snapAnnotationId = snap.annotationId || snap.previewAnnotationId;

        if (!completeAnnotationRef.current) {
          // First click: identify the annotation via VERTEX, MIDPOINT, or PROJECTION
          if (!snapAnnotationId) {
            dispatch(setToaster({ message: "Cliquez sur un point existant", isError: true }));
            setDrawingPoints([]);
            drawingPointsRef.current = [];
            return;
          }

          // For VERTEX: check that it belongs to exactly 1 annotation
          if (snap.type === "VERTEX") {
            const pointId = snap.id;
            const matchingAnnotations = (annotations || []).filter(
              (a) =>
                (a.type === "POLYLINE" || a.type === "POLYGON") &&
                a.points?.some((p) => p.id === pointId)
            );

            if (matchingAnnotations.length > 1) {
              dispatch(setToaster({ message: "Plusieurs annotations appartiennent à ce point", isError: true }));
              setDrawingPoints([]);
              drawingPointsRef.current = [];
              return;
            }
          }

          const targetAnnotation = (annotations || []).find(
            (a) => a.id === snapAnnotationId &&
              (a.type === "POLYLINE" || a.type === "POLYGON")
          );
          if (!targetAnnotation) {
            dispatch(setToaster({ message: "Cliquez sur un point existant", isError: true }));
            setDrawingPoints([]);
            drawingPointsRef.current = [];
            return;
          }

          completeAnnotationRef.current = { id: targetAnnotation.id, type: targetAnnotation.type };
          completeStartPointRef.current = snap.type === "VERTEX" ? snap.id : null;

          const color = getAnnotationColor(targetAnnotation);
          dispatch(setNewAnnotation({
            ...newAnnotationRef.current,
            strokeColor: color,
            fillColor: color,
          }));
        } else if (snapAnnotationId === completeAnnotationRef.current.id) {
          // Subsequent click on the same annotation (VERTEX, PROJECTION, or MIDPOINT) → commit
          const endPointId = snap.type === "VERTEX" ? snap.id : null;
          if (snap.type === "VERTEX" && snap.id === completeStartPointRef.current) {
            // Clicking on the same start point — ignore
          } else {
            commitPolyline(e, {
              completeAnnotationId: completeAnnotationRef.current.id,
              startPointId: completeStartPointRef.current,
              endPointId,
            });
            completeAnnotationRef.current = null;
            completeStartPointRef.current = null;
            return;
          }
        }
      }

      // --- CORRECTION DU BUG "ONE_CLICK" ---
      if (["ONE_CLICK", "REVOLUTION_AXIS_PLACEMENT", "REPOSITION_REVOLUTION_PLACEMENT", REFERENCE_POINT_DRAWING_MODE, BASE_MAP_POINT_HEIGHT_DRAWING_MODE].includes(enabledDrawingMode)) {
        // Si on est en mode un seul clic (Marker/Point), on commit tout de suite !
        commitPoint();
      }

      else if (["RECTANGLE", "POLYLINE_RECTANGLE", "POLYGON_RECTANGLE", "CUT_RECTANGLE", RECTANGLE_FILL_ZONE_MODE, "REVOLUTION_AXIS_SECTION", "MEASURE", "IMAGE_SCALE", "SEGMENT", "POLYLINE_SEGMENT", "STRIP_SEGMENT", "COTE_TWO_CLICK"].includes(enabledDrawingMode) && newPointsList?.length === 2) {
        commitPolyline(e); // add "e" to get clientX & clientY to set the measurePopper anchor position.
      }

      else if (["CIRCLE", "POLYLINE_CIRCLE", "POLYGON_CIRCLE", "CUT_CIRCLE", "ARC", "POLYLINE_ARC"].includes(enabledDrawingMode) && newPointsList?.length === 3) {
        drawingPointsRef.current = newPointsList;
        commitPolyline(e);
      }

      else if (["POLYLINE_CIRCLE_RADIUS", "POLYGON_CIRCLE_RADIUS", "REVOLUTION_AXIS_PLAN", "PHOTO_POSE"].includes(enabledDrawingMode) && newPointsList?.length === 2) {
        drawingPointsRef.current = newPointsList;
        commitPolyline(e);
      }

      // On s'arrête ici
      return;
    }
    // =======================================================

    // --- CAS 1 & 2 : VERTEX ou PROJECTION — délégué à usePointDrag ---
    // Inclut la logique de permission + fork automatique pour les points partagés
    // En mode SELECT, les vertices restent visibles mais ne sont pas interactifs.
    if (interactionMode !== "SELECT") {
      const consumed = handleVertexOrProjectionMouseDown(snap, e);

      // Id-less VERTEX = a revolution-axis anchor (centre / diameter end, see
      // getBestSnap): there is no db point to drag, so the vertex handler
      // declines. The snap marker sits on top of the node and swallowed the
      // mousedown (stopPropagation above), so start the annotation drag here.
      // A diameter end drags like its square handle (centre fixed, gesture
      // rewrites radiusM + directionDeg); the centre (or a placement anchor)
      // moves the whole annotation — both are the dedicated commit paths that
      // also re-pose the linked elevations.
      if (!consumed && snap.type === "VERTEX" && !snap.id && snap.annotationId) {
        const draggedAnn = annotations?.find((a) => a.id === snap.annotationId);
        if (draggedAnn) {
          const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
          const startMouseInLocal = toLocalCoords(worldPos);
          // _snapPoints = [centre, end, end]: an end anchor carries the
          // handle part type it stands for (REVOLUTION_RIM::<0|1> on a full
          // circle, REVOLUTION_ANGLE::<START|END> on a partial revolution —
          // see NodeRevolutionAxisStatic); the centre moves the whole axis.
          let partType = null;
          if (["REVOLUTION_AXIS", "DISC"].includes(draggedAnn.type)) {
            partType =
              (draggedAnn._snapPoints ?? []).find(
                (p) => p.x === snap.x && p.y === snap.y
              )?.partType ?? null;
          }
          initAnnotationDrag({
            nodeId: draggedAnn.id,
            startMouseInLocal,
            partType,
            startMouseScreen: { x: e.clientX, y: e.clientY },
            // Same rule as the node grab below: an unselected placement is
            // click-only (select first, drag second).
            clickOnly:
              draggedAnn.type === "REVOLUTION_AXIS_PLACEMENT" &&
              selectedNode?.nodeId !== draggedAnn.id &&
              !selectedItems?.some((it) => it.nodeId === draggedAnn.id),
            anchorLocal:
              !partType && isMarkerLikeSnapDragType(draggedAnn.type)
                ? draggedAnn.point
                : null,
          });
        }
      }

      //snappingLayerRef.current?.update(null); // hide snapping circle // on hide au move

      // FORCE CURSOR ON BODY
      document.body.style.cursor = 'crosshair';
    }
  };


  // --- 3. MOUSE UP (Global) ---
  const handleMouseUp = (event) => {

    // CAPTURE / image mode: no annotation drag to finalize.
    if (imageModeEnabledRef.current) return;

    // Highlighter tools: no drag nor pending click to finalize (see
    // handleMouseDownCapture).
    if (isHighlightStrokeMode(enabledDrawingModeRef.current)) return;
    // « Dessin libre »: same.
    if (isFreehandDrawingMode(enabledDrawingModeRef.current)) return;

    // SEGMENT DRAG end. A real drag commits the moved points; a click-without-
    // move falls back to the regular single-part toggle (the mousedown was
    // stopPropagation'd, so handleWorldClick never fires for this gesture).
    const segDrag = segmentDragStateRef.current;
    if (segDrag) {
      segmentDragStateRef.current = null;
      clearDragCursor();
      if (segDrag.active && segDrag.kind === "LAYOUT_LINE_SAMPLE") {
        const { annotationId, lineIndex, samplePosition } = segDrag;
        if (samplePosition === null || samplePosition === undefined) {
          setLayoutLineSampleDrag(null);
        } else {
          updateLayoutLineSamplePositionService({
            annotationId,
            index: lineIndex,
            samplePosition,
          });
          layoutSampleFreezeRef.current = {
            annotationId,
            lineIndex,
            samplePosition,
            timeoutId: setTimeout(releaseLayoutSampleFreeze, 1500),
          };
        }
      } else if (segDrag.active) {
        const ann = annotations?.find((a) => a.id === segDrag.annotationId);
        const movesById = segDrag.movesById;
        const committed = Boolean(
          ann && movesById && Object.keys(movesById).length
        );
        if (committed) {
          const moves = Object.entries(movesById).map(([pointId, pos]) => ({
            pointId,
            ...pos,
          }));
          onPointsMoveCommit?.(ann, moves);
          // Keep the transient ghost until the static render catches up with
          // the DB write (convergence effect near segmentFreezeRef; the
          // timeout is only the safety net).
          setSegmentDragState((prev) =>
            prev ? { ...prev, active: false, frozen: true } : prev
          );
          segmentFreezeRef.current = {
            annotationId: segDrag.annotationId,
            movesById,
            timeoutId: setTimeout(releaseSegmentFreeze, 1500),
          };
        } else {
          setSegmentDragState(null);
          setHiddenAnnotationIds([]);
        }
      } else {
        setSegmentDragState(null);
        // Plain click on the segment → single part toggle (mirror of
        // handleWorldClick's part selection).
        if (selectedPartIds.length > 0) dispatch(clearSelectedPartIds());
        const nextPartId = selectedPartId === segDrag.partId ? null : segDrag.partId;
        const nextPartType =
          selectedPartId === segDrag.partId
            ? null
            : segDrag.kind === "LAYOUT_LINE" ||
                segDrag.kind === "LAYOUT_LINE_SAMPLE"
              ? "LAYOUT_LINE"
              : "SEG";
        dispatch(setSubSelection({ partId: nextPartId, partType: nextPartType }));
      }
      return;
    }

    // Lasso end. When the gesture was a click (committed: false), fall back to
    // the shift+click toggle logic so toggling a single point / segment /
    // annotation still works (the viewport never saw this mouseDown — we
    // stopPropagation'd it — so it won't fire onWorldClick itself).
    if (lassoRect || pointLassoRect) {
      const result = lassoRect ? endLasso() : endPointLasso();
      const { committed, empty, selectionBox, anchorPosition, mode } = result;
      if (!committed) {
        const worldPos = viewportRef.current?.screenToWorld(
          event.clientX,
          event.clientY
        );
        const { viewportPos } =
          viewportRef.current?.getMousePositions(event) || {};
        handleWorldClick({ event, worldPos, viewportPos });
      } else if (empty && selectionBox) {
        // Point-lasso caught no vertex/segment of the selected annotation:
        // treat the gesture as an annotation-level multi-selection instead,
        // in the same WINDOW / CROSSING mode the user drew.
        const annotationIds = getAnnotationIdsInBox(annotations, selectionBox, {
          meterByPx: baseMapMeterByPx,
          mode,
        });
        handleLassoSelection({ annotationIds, selectionBox, anchorPosition });
      }
      return;
    }


    const dragState = dragStateRef.current;
    const dragAnnotationState = dragAnnotationStateRef.current;



    // Point drag takes priority over annotation click (avoid resetting selectedPointIds)
    if (dragState?.pending) {
      const handled = handlePointDragEnd(event);
      if (handled) {
        handleAnnotationDragEnd(); // cleanup annotation pending state
        return;
      }
    }

    // click sur un vertex ou une annotation
    if (!dragAnnotationState?.active && dragAnnotationState?.pending) {

      const annotationId = dragAnnotationState.selectedAnnotationId;

      // A node-owned gesture (COTE / RULER value label) that actually moved
      // was the label drag, not a click: re-selecting here would drop the
      // RULER point sub-selection and close its length editor.
      if (dragAnnotationState.nodeOwnedDrag) {
        const start = dragAnnotationState.startMouseScreen;
        const moved =
          start &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) >
            DRAG_THRESHOLD_PX;
        if (moved) {
          handleAnnotationDragEnd();
          return;
        }
      }

      // « Offset » armed: a click on a draggable node is the command's click
      // too (pick the hovered line / validate), never a selection.
      if (enabledDrawingMode === OFFSET_MODE) {
        fireOffsetClick();
        if (tooltipData) setTooltipData(null);
        handleAnnotationDragEnd();
        return;
      }

      // « Ligne auto » armed: a click on an annotation does nothing.
      if (isAutoWallMode(enabledDrawingMode)) {
        if (tooltipData) setTooltipData(null);
        handleAnnotationDragEnd();
        return;
      }

      // « Ajouter un item » armed: a click on a draggable node is the
      // command's click too (pick the annotation / place the disc), never a
      // selection.
      if (enabledDrawingMode === NOMENCLATURE_ITEM_MODE) {
        fireNomenclatureItemClick();
        if (tooltipData) setTooltipData(null);
        handleAnnotationDragEnd();
        return;
      }

      // « Masquer l'annotation » armed: the click hides the annotation (a
      // label chip hides its annotation) instead of selecting it.
      if (enabledDrawingMode === HIDE_ANNOTATION_MODE) {
        const hiddenId = getAnnotationIdFromLabelNodeId(annotationId);
        if (hiddenId && !isForeignFootprintId(hiddenId)) {
          dispatch(hideAnnotations([hiddenId]));
        }
        if (tooltipData) setTooltipData(null);
        handleAnnotationDragEnd();
        return;
      }

      // « Copier le style » brush armed: the click applies the copied
      // params to the annotation instead of selecting it.
      if (enabledDrawingMode === COPY_ANNOTATION_STYLE_MODE) {
        const targetId = getAnnotationIdFromLabelNodeId(annotationId);
        if (
          targetId &&
          !isForeignFootprintId(targetId) &&
          permissions.canEditAnnotation(targetId)
        ) {
          onCopyStyleClickRef.current?.(targetId);
        }
        if (tooltipData) setTooltipData(null);
        handleAnnotationDragEnd();
        return;
      }

      // Click on an annotation LABEL chip ("label::<id>"): select the label
      // itself (ANNOTATION_LABEL item → Etiquette panel). Always a single
      // replace (shift included): a label never joins a multi-selection.
      // No toolbar / popper for a label.
      if (isAnnotationLabelNodeId(annotationId)) {
        const parentAnnotation = annotations?.find(
          (a) => a.id === getAnnotationIdFromLabelNodeId(annotationId)
        );
        dispatch(
          setSelectedItem(
            buildAnnotationLabelSelectionItem({
              annotation: parentAnnotation,
              nodeId: annotationId,
              nodeContext: dragAnnotationState.nodeContext,
            })
          )
        );
        dispatch(setAnnotationToolbarPosition(null));
        if (tooltipData) setTooltipData(null);
        handleAnnotationDragEnd();
        return;
      }

      const annotation = annotations?.find((a) => a.id === annotationId);

      let panelAnchor = null;
      if (annotation) panelAnchor = getAnnotationEditionPanelAnchor(annotation);

      console.log("debug_2701_click_on_annotation", annotation, panelAnchor);

      // EDIT mode shortcut: replace annotation's template with the
      // currently selected ANNOTATION_TEMPLATE (sticky cursor) and exit
      // without overwriting the selection.
      {
        const editTarget = selectedItems[0];
        if (
          interactionMode === "EDIT" &&
          editTarget?.type === "ANNOTATION_TEMPLATE" &&
          editTarget.id &&
          annotation &&
          annotation.annotationTemplateId !== editTarget.id
        ) {
          updateAnnotationService({
            id: annotation.id,
            annotationTemplateId: editTarget.id,
          });
          handleAnnotationDragEnd();
          return;
        }
      }

      const newItem = {
        id: annotationId,
        nodeId: annotationId,
        type: "NODE",
        nodeType: "ANNOTATION",
        annotationType: annotation?.type,
        listingId: annotation?.listingId,
        annotationTemplateId: annotation?.annotationTemplateId,
        nodeContext: dragAnnotationState.nodeContext,
        partId: null,
        partType: null
      };

      let _selectedItems = [...selectedItems];

      // Shift from a selected LABEL: replace, never mix a label with
      // annotation nodes in a multi-selection.
      const labelSelected = selectedItems[0]?.type === "ANNOTATION_LABEL";
      // Tab then cycles through the annotations under this click.
      if (!event.shiftKey) recordPickStack(event);
      if (event.shiftKey && !labelSelected) {
        dispatch(toggleItemSelection(newItem));
        const exists = _selectedItems.find(i => i.id === newItem.id);
        if (exists) {
          _selectedItems = _selectedItems.filter(i => i.id !== newItem.id);
        } else {
          _selectedItems.push(newItem);
        }
      } else {
        _selectedItems = [newItem];
        dispatch(setSelectedItem(newItem));
        dispatch(setShowAnnotationsProperties(true));
      }

      // -- Afichage du toolbar pour édition --

      if (_selectedItems?.length > 1) {
        const _annotations = annotations.filter((a) => _selectedItems.some((s) => s.nodeId === a.id));
        const bbox = mergeBboxes(_annotations.map((a) => getAnnotationBBox(a)));
        if (bbox) {
          panelAnchor = { x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height / 2 };
          console.log("debug_151_panelAnchor", panelAnchor);
        }
      }

      if (panelAnchor) {
        // 2. Convertir LOCAL -> MONDE
        const isBgContext = annotation?.context === "BG_IMAGE";
        const pose = isBgContext ? bgPose : getTargetPose();

        const worldX = panelAnchor.x * pose.k + pose.x;
        const worldY = panelAnchor.y * pose.k + pose.y;

        // 3. Convertir MONDE -> ÉCRAN (Viewport)
        const screenPos = viewportRef.current?.worldToScreen(worldX, worldY);

        if (_selectedItems?.length > 1) {
          dispatch(setAnnotationsToolbarPosition(screenPos));
        } else {
          console.log("debug_2701_setAnnotationToolbarPosition", screenPos);
          dispatch(
            setAnnotationToolbarPosition({ x: screenPos?.x, y: screenPos?.y })
          );
        }
      }

      // reset annotation state
      handleAnnotationDragEnd();

    }

    // BaseMap drag end — délégué à useBaseMapDrag
    handleBaseMapDragEnd();

    // Version drag end — délégué à useVersionDrag
    handleVersionDragEnd();

    // Calibration target drag end
    handleCalibrationDragEnd();

    // Legend drag end — délégué à useLegendDrag
    handleLegendDragEnd();

    // --- Point drag (VERTEX / PROJECTION) — délégué à usePointDrag ---
    // (pending clicks are handled earlier to avoid selectedPointIds reset)
    if (dragState?.active) {
      axisSnapLayerRef.current?.update(null);
      const handled = handlePointDragEnd(event);
      if (handled) return;
    }

    // --- Gestion du Drag d'Annotation entière — délégué à useAnnotationDrag ---
    else if (dragAnnotationState) {
      handleAnnotationDragEnd();
    }
  };


  // --- HANDLER DU CLIC SUR LE CLOSING MARKER ---
  const handleClosingClick = () => {
    const needsCloseLine = newAnnotation?.type === "POLYLINE" || newAnnotation?.type === "STRIP";
    console.log(`Closing ${newAnnotation?.type} via Marker Click`);
    isClosingRef.current = false;
    closingMarkerRef.current?.update(null);
    // keepDrawnStripSide: the STRIP band stays on the side of its open preview
    commitPolyline(
      null,
      needsCloseLine ? { closeLine: true, keepDrawnStripSide: true } : undefined
    );
  };

  const POINT_BASED_TYPES = ["POLYLINE", "POLYGON", "STRIP", "LINEAR_LAYOUT", "BASE_MAP_LINK"];
  const WRAPPER_NODE_ID = "wrapper";

  // Helper: get wrapper context (annotation IDs + bbox) for wrapper interactions
  const getWrapperContext = () => {
    const wrapperAnnotationIds = selectedItems
      .filter(item => POINT_BASED_TYPES.includes(item.nodeType))
      .map(item => item.nodeId);
    if (wrapperAnnotationIds.length === 0) return null;
    const wrapperAnnotations = annotations?.filter(a => wrapperAnnotationIds.includes(a.id)) ?? [];
    if (wrapperAnnotations.length === 0) return null;
    const wrapperBbox = computeWrapperBbox(wrapperAnnotations);
    return { wrapperAnnotationIds, wrapperBbox };
  };

  const handleMouseDownCapture = (e) => {

    // CAPTURE / image mode: skip all annotation drag / resize / select
    // logic. Pan still works via MapEditorViewport's own onMouseDown.
    if (imageModeEnabledRef.current) return;

    // Right / middle button: never a drag nor a selection gesture here — the
    // right click belongs to handleContextMenu (the shortcuts menu). Without
    // this, a right mousedown on a draggable node went through the pending
    // click path of handleMouseUp and replaced the selection.
    if (e.button !== 0) return;

    // Highlighter tools: the press is left to the viewport (pan, or click →
    // handleWorldClick starts / ends a stroke); no annotation drag nor
    // selection starts from it.
    if (isHighlightStrokeMode(enabledDrawingModeRef.current)) return;
    // « Dessin libre »: same (a click starts / ends the trace).
    if (isFreehandDrawingMode(enabledDrawingModeRef.current)) return;

    // ==================
    // Annotation
    // ==================

    const target = e.nativeEvent?.target || e.target;

    // DEBUG


    // --- permet la modif de l'input/textarea d'un label
    //
    // `data-interaction="ui-overlay"` généralise le cas: tout widget HTML posé
    // dans un <foreignObject> au-dessus d'une annotation (champ + bouton de
    // verrouillage des cotes d'un RULER, p. ex.). Sans ça, un clic sur un
    // BUTTON retombe sur le `closest('[data-node-type]')` plus bas, ce qui
    // re-sélectionne l'annotation et referme l'éditeur.

    if (
      ['INPUT', 'TEXTAREA'].includes(target.tagName) ||
      target.closest?.('[data-interaction="ui-overlay"]')
    ) {
      return;
    }

    let draggableGroup = target.closest('[data-interaction="draggable"]');
    // While a drawing tool is armed the click belongs to the DRAWING, not to a
    // drag. Revolution axes carry deliberately wide hit areas (the whole circle
    // ring on the plan, both bars of the T on an elevation), so without this
    // they would swallow the point instead of letting it through — and they are
    // exactly the thing one wants to draw onto.
    // « Déplacer » / « Tourner »: every click is the tool's (grab,
    // destination, pivot…) — a FREE_TEXT box or a label chip must not start
    // the legacy drag instead.
    // A COTE / RULER value label (`data-drag-owner="node"`) is only a
    // selection target: while drawing, the click goes through to the tool.
    // Point placement tools (polygon, polyline, rectangle, cote…): the click
    // places a point, even over a draggable body (RECTANGLE, IMAGE, OBJECT_3D
    // footprint, block, text…) — otherwise the pending-click path selected
    // the annotation underneath instead of starting the drawing.
    if (
      draggableGroup &&
      enabledDrawingModeRef.current &&
      (isMarkerLikeSnapDragType(draggableGroup.dataset?.annotationType) ||
        isTransformToolMode(enabledDrawingModeRef.current) ||
        POINT_PLACEMENT_DRAWING_MODES.includes(enabledDrawingModeRef.current) ||
        draggableGroup.dataset?.dragOwner === "node")
    ) {
      draggableGroup = null;
    }
    const partNode = target.closest('[data-part-type]');
    const partType = partNode?.dataset?.partType;

    let resizeHandle = target.closest('[data-interaction="resize-annotation"]');
    const basemapHandle = target.closest('[data-interaction="transform-basemap"]');
    const versionHandle = target.closest('[data-interaction="transform-version"]');
    const calibrationHandle = target.closest('[data-interaction="calibration-target"]');
    const legendHandle = target.closest('[data-interaction="transform-legend"]');
    const textHandle = target.closest('[data-interaction="transform-text"]');
    let rotateHandle = target.closest('[data-interaction="rotate-annotation"]');
    const hit = target.closest('[data-node-type]');
    // IMAGE scale cote: both clicks land ON the selected image, which is
    // itself draggable (and shows its resize / rotate handles) — the drawn
    // points must win over any transform.
    if (enabledDrawingModeRef.current === "IMAGE_SCALE") {
      draggableGroup = null;
      resizeHandle = null;
      rotateHandle = null;
    }
    // CHANGE_STYLE: clicks only (re)build the selection — no resize / rotate
    // of the selected annotation (the draggables are selected without moving,
    // see clickOnly below).
    if (
      enabledDrawingModeRef.current === "CHANGE_STYLE" ||
      enabledDrawingModeRef.current === OFFSET_MODE ||
      enabledDrawingModeRef.current === HIDE_ANNOTATION_MODE ||
      enabledDrawingModeRef.current === NOMENCLATURE_ITEM_MODE ||
      isAutoWallMode(enabledDrawingModeRef.current) ||
      enabledDrawingModeRef.current === COPY_ANNOTATION_STYLE_MODE
    ) {
      resizeHandle = null;
      rotateHandle = null;
    }
    // « Déplacer » / « Tourner »: the handles of a selected bbox annotation
    // (OBJECT_3D rotation handle) must not start the legacy drag — the tool
    // owns the click (handleWorldClick).
    if (isTransformToolMode(enabledDrawingModeRef.current)) {
      resizeHandle = null;
      rotateHandle = null;
    }

    // Si Shift est pressé -> Lasso (annotation-level or point-level)
    //
    // A shift+drag always starts a lasso, wherever it begins (over an
    // annotation, a segment, a vertex or empty space). stopPropagation here
    // prevents MapEditorViewport from interpreting the drag as a pan. When the
    // gesture turns out to be a click (no real movement), the lasso hook
    // reports `committed: false` on mouseUp and handleMouseUp falls back to the
    // shift+click toggle logic (handleWorldClick) — so individual point /
    // segment / annotation toggles keep working.
    //
    // Routing: a single selected annotation enters the point/segment lasso
    // (refine that annotation's vertices & edges); zero or several selected
    // annotations enter the annotation-level lasso (select whole annotations).

    if (e.shiftKey && !enabledDrawingModeRef.current) {
      const singleAnnotationSelected =
        selectedNodes?.length === 1 && !!selectedNode?.nodeId;

      const started = singleAnnotationSelected
        ? startPointLasso(e)
        : startLasso(e);
      if (started) {
        e.stopPropagation();
        return;
      }
    }


    if (!selectedNode && !showBgImage && !draggableGroup && !resizeHandle && !rotateHandle && !versionHandle && !calibrationHandle && !legendHandle) return;

    // --- SEGMENT DRAG (EDIT mode, or no-mode with its overlay toggle ON) ---
    // Grab a main-contour segment of the SELECTED polyline / polygon / strip:
    // the edge follows the cursor (angle lock slides the endpoints along the
    // adjacent edges). stopPropagation so the viewport doesn't pan; a click
    // without movement falls back to the part toggle in handleMouseUp.
    if (
      partNode &&
      partType === "SEG" &&
      (interactionMode === "EDIT" || (isNoMode && segmentDragEnabled)) &&
      !enabledDrawingModeRef.current &&
      !e.shiftKey
    ) {
      const partId = partNode.dataset?.partId || "";
      const [segAnnId, , segIdxRaw] = partId.split("::");
      const segIdx = Number(segIdxRaw);
      const segAnn = annotations?.find((a) => a.id === segAnnId);
      if (
        segAnn &&
        segAnnId === selectedNode?.nodeId &&
        Number.isFinite(segIdx) &&
        ["POLYLINE", "POLYGON", "STRIP", "LINEAR_LAYOUT", "BASE_MAP_LINK"].includes(segAnn.type) &&
        permissions.canEditAnnotation(segAnnId)
      ) {
        e.stopPropagation();
        // A new gesture supersedes a pending post-commit freeze; drop the ref
        // without releasing (the release would clear the state installed
        // below).
        if (segmentFreezeRef.current) {
          clearTimeout(segmentFreezeRef.current.timeoutId);
          segmentFreezeRef.current = null;
        }
        const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
        const startLocal = toLocalCoords(worldPos);
        segmentDragStateRef.current = {
          pending: true,
          active: false,
          annotationId: segAnnId,
          segmentIndex: segIdx,
          partId,
          startLocal,
          startMouseScreen: { x: e.clientX, y: e.clientY },
          movesById: null,
        };
        return;
      }
    }

    // --- LAYOUT LINE DRAG (ligne de calepinage) ---
    // Grab the SUB-SELECTED layout line of the selected polygon: the whole
    // line follows the cursor (same pending → active → commit pipeline as the
    // segment drag). A click without movement falls back to the part toggle
    // in handleMouseUp; an unselected line is only selected by the click.
    if (
      partNode &&
      partType === "LAYOUT_LINE" &&
      !enabledDrawingModeRef.current &&
      !e.shiftKey
    ) {
      const partId = partNode.dataset?.partId || "";
      const [lineAnnId, , lineIdxRaw] = partId.split("::");
      const lineIndex = Number(lineIdxRaw);
      if (
        partId === selectedPartId &&
        lineAnnId === selectedNode?.nodeId &&
        Number.isInteger(lineIndex) &&
        permissions.canEditAnnotation(lineAnnId)
      ) {
        e.stopPropagation();
        if (segmentFreezeRef.current) {
          clearTimeout(segmentFreezeRef.current.timeoutId);
          segmentFreezeRef.current = null;
        }
        const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
        // Grabbed by its sample bars (TICKS render mode): the pair slides
        // along the line instead of the line being moved.
        const sampleDrag = e.target?.closest?.("[data-layout-sample]")
          ? getLayoutSampleDragStart(lineAnnId, lineIndex, toLocalCoords(worldPos))
          : null;
        if (sampleDrag) {
          releaseLayoutSampleFreeze();
          segmentDragStateRef.current = {
            kind: "LAYOUT_LINE_SAMPLE",
            pending: true,
            active: false,
            annotationId: lineAnnId,
            lineIndex,
            partId,
            startMouseScreen: { x: e.clientX, y: e.clientY },
            samplePosition: null,
            ...sampleDrag,
          };
          return;
        }
        segmentDragStateRef.current = {
          kind: "LAYOUT_LINE",
          pending: true,
          active: false,
          annotationId: lineAnnId,
          lineIndex,
          partId,
          startLocal: toLocalCoords(worldPos),
          startMouseScreen: { x: e.clientX, y: e.clientY },
          movesById: null,
        };
        return;
      }
    }

    // --- Resize, Rotate, Draggable — délégué à useAnnotationDrag avec permission guard ---

    // Helper: resolve wrapper info when nodeId is "wrapper"
    const POINT_BASED_TYPES = ["POLYLINE", "POLYGON", "STRIP", "LINEAR_LAYOUT", "BASE_MAP_LINK"];
    const resolveWrapperInfo = (nodeId, partType) => {
      if (nodeId !== "wrapper") return {};
      const wrapperAnnotationIds = selectedItems
        .filter(item => item.type === "NODE" && POINT_BASED_TYPES.includes(item.annotationType))
        .map(item => item.nodeId);
      const wrapperAnnotations = annotations?.filter(a => wrapperAnnotationIds.includes(a.id)) ?? [];

      // For ROTATE with existing rotation, use canonical bbox (un-rotated around stored center)
      // so the rotation pivot stays consistent across successive rotations.
      const cumulativeRotation = wrapperAnnotations[0]?.rotation ?? 0;
      const rotationCenter = wrapperAnnotations[0]?.rotationCenter ?? null;
      const wrapperBbox = (partType === "ROTATE" && cumulativeRotation !== 0 && rotationCenter)
        ? computeWrapperBbox(wrapperAnnotations, cumulativeRotation, rotationCenter)
        : computeWrapperBbox(wrapperAnnotations);

      return { wrapperAnnotationIds, wrapperBbox };
    };

    if (resizeHandle) {
      e.stopPropagation();
      e.preventDefault();
      const { nodeId, handleType } = resizeHandle.dataset;
      const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
      const startMouseInLocal = toLocalCoords(worldPos);
      initAnnotationDrag({
        nodeId,
        startMouseInLocal,
        partType: `RESIZE_${handleType}`,
        startMouseScreen: { x: e.clientX, y: e.clientY },
        ...resolveWrapperInfo(nodeId, `RESIZE_${handleType}`),
      });
      return;
    }

    if (rotateHandle) {
      e.stopPropagation();
      e.preventDefault();
      const { nodeId } = rotateHandle.dataset;
      const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
      const startMouseInLocal = toLocalCoords(worldPos);
      const wrapperInfo = resolveWrapperInfo(nodeId, "ROTATE");

      // Angular rotation context: pivot + rotation at drag start, so the drag
      // follows the cursor around the pivot instead of mapping drag-x to degrees.
      let rotationContext = null;
      if (nodeId === "wrapper") {
        const firstAnn = annotations?.find(a => a.id === wrapperInfo.wrapperAnnotationIds?.[0]);
        const b = wrapperInfo.wrapperBbox;
        if (b) {
          rotationContext = {
            center: { x: b.x + b.width / 2, y: b.y + b.height / 2 },
            startRotation: firstAnn?.rotation ?? 0,
          };
        }
      } else {
        const ann = annotations?.find(a => a.id === nodeId);
        if (ann?.type === "DETAIL" && ann?.point) {
          // DETAIL: the bubble orbits the arrow TIP — pivot on the tip.
          rotationContext = {
            center: { x: ann.point.x, y: ann.point.y },
            startRotation: ann.arrowAngle ?? 0,
          };
        } else if (ann?.bbox) {
          rotationContext = {
            center: {
              x: ann.bbox.x + ann.bbox.width / 2,
              y: ann.bbox.y + ann.bbox.height / 2,
            },
            startRotation: ann.rotation ?? 0,
          };
        }
      }

      initAnnotationDrag({
        nodeId,
        startMouseInLocal,
        partType: "ROTATE",
        startMouseScreen: { x: e.clientX, y: e.clientY },
        rotationContext,
        ...wrapperInfo,
      });
      return;
    }

    if (draggableGroup) {
      e.stopPropagation();
      e.preventDefault();
      const { nodeId, nodeContext, labelElbowSeed: labelElbowSeedRaw } =
        draggableGroup.dataset;
      const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
      const startMouseInLocal = toLocalCoords(worldPos);

      // Label leader elbow drawn at drag start ("x,y" image px, published by
      // NodeLabelStatic in VARIABLE stub mode when no elbow is stored yet):
      // pinned at commit so the chip moves and the elbow stays.
      let labelElbowSeed = null;
      if (labelElbowSeedRaw) {
        const [sx, sy] = labelElbowSeedRaw.split(",").map(Number);
        if (Number.isFinite(sx) && Number.isFinite(sy)) {
          labelElbowSeed = { x: sx, y: sy };
        }
      }

      // Label chip / target / leader: draggable only once the label (or its
      // annotation) is selected — an unselected label click only selects.
      const isLabelPart =
        nodeId?.startsWith("label::") ||
        ["LABEL_BOX", "TARGET", "LINK", "BADGE"].includes(partType);
      const labelBaseId = nodeId?.replace("label::", "");
      const labelNodeSelected =
        selectedNode?.nodeId === nodeId ||
        selectedNode?.nodeId === labelBaseId ||
        selectedNode?.nodeId === "label::" + labelBaseId ||
        selectedItems?.some(
          (it) => it.nodeId === nodeId || it.nodeId === labelBaseId
        );
      // Elevation axis placement (inverted T): draggable only once selected —
      // an unselected grab only selects. The whole-move drag preview rides the
      // SELECTED annotation, so an unselected drag would move it invisibly.
      // IMAGE body: same rule — an unselected photo must not slide under a
      // stray drag; the first gesture selects it, the next one moves it (its
      // TARGET dot and its numbered BADGE are already covered by
      // `isLabelPart`).
      // OBJECT_3D footprint: same rule as the IMAGE body.
      // POINT dot: same rule — a stray drag must not slide an unselected
      // point; the first gesture selects it, the next one moves it.
      const isUnselectedPlacement =
        ["REVOLUTION_AXIS_PLACEMENT", "IMAGE", "OBJECT_3D", "RECTANGLE", "POINT"].includes(
          draggableGroup.dataset?.annotationType
        ) &&
        !partType &&
        selectedNode?.nodeId !== nodeId &&
        !selectedItems?.some((it) => it.nodeId === nodeId);
      // COTE / RULER value labels: the node drags the label offset itself
      // (pointer events). Here the gesture is only absorbed — no pan, no
      // whole-annotation move — and a plain click selects the annotation
      // exactly like a click on its line.
      const isNodeOwnedDrag =
        draggableGroup.dataset?.dragOwner === "node";
      // RECTANGLE body in a multi-selection: no single-annotation move — the
      // user would expect the drag to move the whole selection. The click
      // still selects.
      const isRectangleInMultiSelection =
        draggableGroup.dataset?.annotationType === "RECTANGLE" &&
        !partType &&
        (selectedItems?.length ?? 0) > 1;
      const clickOnly =
        (isLabelPart && !labelNodeSelected) ||
        isUnselectedPlacement ||
        isRectangleInMultiSelection ||
        isNodeOwnedDrag ||
        enabledDrawingModeRef.current === "CHANGE_STYLE" ||
        // « Offset »: the click picks a line / validates, never moves
        enabledDrawingModeRef.current === OFFSET_MODE ||
        // « Masquer l'annotation »: the click hides, never moves
        enabledDrawingModeRef.current === HIDE_ANNOTATION_MODE ||
        // « Ajouter un item »: the click picks / places, never moves
        enabledDrawingModeRef.current === NOMENCLATURE_ITEM_MODE ||
        // « Ligne auto »: nothing moves while the detection is armed
        isAutoWallMode(enabledDrawingModeRef.current) ||
        // « Copier le style »: the click applies the style, never moves
        enabledDrawingModeRef.current === COPY_ANNOTATION_STYLE_MODE;

      // Marker-like whole-moves can snap; the snap lands the annotation's own
      // reference point (not the cursor) on the target, so capture it now.
      const draggedAnn = annotations?.find((a) => a.id === nodeId);
      const anchorLocal =
        !partType && isMarkerLikeSnapDragType(draggedAnn?.type)
          ? draggedAnn.point
          : null;

      initAnnotationDrag({
        nodeId,
        startMouseInLocal,
        partType,
        startMouseScreen: { x: e.clientX, y: e.clientY },
        nodeContext,
        clickOnly,
        nodeOwnedDrag: isNodeOwnedDrag,
        anchorLocal,
        labelElbowSeed,
        ...resolveWrapperInfo(nodeId, partType),
      });
    }

    if (basemapHandle || legendHandle) {
      e.stopPropagation();
      e.preventDefault();

      const handleType = basemapHandle?.dataset?.handleType || legendHandle?.dataset?.handleType;

      if (basemapHandle) {
        initBaseMapDrag(handleType, e);
      }
      if (legendHandle) {
        initLegendDrag(handleType, e);
      }
      if (textHandle) {
        const startMouseWorld = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
        if (!startMouseWorld) return;
        setDragTextState({
          active: true,
          handleType,
          startMouseWorld,
          startWidth: selectedAnnotation.width,
          startX: selectedAnnotation.x,
        });
        document.body.style.cursor = handleType === 'MOVE' ? 'grabbing' : 'crosshair';
      }
    }

    if (versionHandle) {
      e.stopPropagation();
      e.preventDefault();
      const { handleType, versionId, baseMapId } = versionHandle.dataset;
      const startTransform = JSON.parse(versionHandle.dataset.versionTransform || '{"x":0,"y":0,"rotation":0,"scale":1}');
      const imageSize = JSON.parse(versionHandle.dataset.versionImageSize || '{}');
      initVersionDrag(versionId, handleType, e, startTransform, imageSize, baseMapId);
    }

    if (calibrationHandle) {
      e.stopPropagation();
      e.preventDefault();
      const { targetColor, versionId: dragVersionId } = calibrationHandle.dataset;
      initCalibrationDrag(targetColor, e, dragVersionId);
    }


  }

  const handleMouseLeave = () => {
    setTooltipData(null);
    cursorAltitudeBadgeRef.current?.hide();
    segmentLengthBadgeRef.current?.hide();
    hideRectDimBadges();
  };


  // Right click → the shortcuts menu of the commands toolbar
  // (MenuCommandShortcuts, anchored on contextMenu.anchorPosition). The
  // right-clicked annotation becomes the selection unless it already belongs
  // to it (a multi-selection containing it is kept, so the shortcuts act on
  // the whole selection); a right click on empty leaves the selection as is.
  function handleContextMenu(e) {
    e.preventDefault();

    // CAPTURE / image mode: suppress the context menu entirely (preventDefault
    // already blocks the browser menu, just bail before the annotation logic).
    if (imageModeEnabledRef.current) return;

    const nativeTarget = e.nativeEvent?.target || e.target;
    const hit = nativeTarget.closest?.('[data-node-type="ANNOTATION"]');
    const nodeId = hit?.dataset?.nodeId;

    if (nodeId && !isForeignFootprintId(nodeId) && !isAnnotationLabelNodeId(nodeId)) {
      const alreadySelected = selectedItems?.some((i) => i.nodeId === nodeId);
      if (!alreadySelected) {
        const annotation = annotations?.find((a) => a.id === nodeId);
        dispatch(
          setSelectedItem({
            id: nodeId,
            nodeId,
            type: "NODE",
            nodeType: "ANNOTATION",
            annotationType: hit.dataset.annotationType,
            listingId: hit.dataset.nodeListingId,
            annotationTemplateId: annotation?.annotationTemplateId,
            nodeContext: hit.dataset.nodeContext,
            partId: null,
            partType: null,
          })
        );
        dispatch(setShowAnnotationsProperties(true));
      }
    }

    dispatch(setClickedNode(null));
    // Client coordinates: the menu anchors at the cursor
    dispatch(setAnchorPosition({ x: e.clientX, y: e.clientY }));
  }

  // Drag n Drop

  const handleExternalImageDrop = ({ imageUrl, x, y, idMaster }) => {
    console.log("Nouvelle image dropée :", imageUrl, x, y, idMaster);
    if (onCommitImageDrop) onCommitImageDrop({ imageUrl, x, y, idMaster });
  };

  // Native HTML5 drop of images → IMAGE annotations centred on the drop
  // point. Accepts image files (Finder / another window) and images dragged
  // from another web page (text/uri-list / text/html, fetched into Files;
  // the source site must allow CORS, otherwise onImageFileDropError fires).
  // During dragover only `types` / `items` kinds are readable, so a drag
  // without an image keeps the browser default (a dropped PDF is not
  // intercepted). The dnd-kit DropZoneLayer (pointer events, internal drags)
  // is untouched. Nothing while editing the base map image.
  //
  // Model files (.obj / .glb) → templateless OBJECT_3D annotation centred on the
  // drop point. The file name is hidden during dragover, so any dragged file
  // that is not an image shows the placeholder ghost (a 1 m square when the
  // base map has a scale); the extension is checked at drop time.
  const isModelFileDrag = (dataTransfer) =>
    Boolean(onCommitObject3DFileDrop) &&
    !dataTransferMayHoldImage(dataTransfer) &&
    dataTransferMayHoldModelFile(dataTransfer);

  const handleNativeDragOver = (e) => {
    if (imageModeEnabledRef.current) return;
    if (isModelFileDrag(e.dataTransfer)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      const meterByPx = meterByPxRef.current;
      const zoom = viewportRef.current?.getZoom() || 1;
      dropGhostObject3DRef.current?.show({
        clientX: e.clientX,
        clientY: e.clientY,
        sizePx:
          meterByPx > 0 ? (1 / meterByPx) * zoom * getTargetScale() : null,
      });
      return;
    }
    if (!onCommitImageFileDrop) return;
    if (!dataTransferMayHoldImage(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };

  const handleNativeDragLeave = (e) => {
    // dragleave also fires when crossing a child: only a real exit hides.
    if (e.currentTarget.contains(e.relatedTarget)) return;
    dropGhostObject3DRef.current?.hide();
  };

  const handleNativeModelFileDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropGhostObject3DRef.current?.hide();
    const { files, rejectedCount } = getModelFilesFromDataTransfer(
      e.dataTransfer
    );
    const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
    if (!worldPos) return;
    const localPos = toLocalCoords(worldPos);
    if (!Number.isFinite(localPos?.x) || !Number.isFinite(localPos?.y)) return;
    onCommitObject3DFileDrop({
      files,
      rejectedCount,
      x: localPos.x,
      y: localPos.y,
    });
  };

  const handleNativeDrop = async (e) => {
    if (imageModeEnabledRef.current) return;
    if (isModelFileDrag(e.dataTransfer)) {
      handleNativeModelFileDrop(e);
      return;
    }
    if (!onCommitImageFileDrop) return;
    if (!dataTransferMayHoldImage(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();

    // Everything read from the event happens before the first await: the
    // DataTransfer payload is cleared once the handler returns.
    const dropData = collectImageDropData(e.dataTransfer);
    const worldPos = viewportRef.current?.screenToWorld(e.clientX, e.clientY);
    if (!worldPos) return;
    const localPos = toLocalCoords(worldPos);
    if (!Number.isFinite(localPos?.x) || !Number.isFinite(localPos?.y)) return;

    // Several files land in a cascade: 24 screen px per image, in image px.
    const zoom = viewportRef.current?.getZoom() || 1;
    const cascadeStepPx = 24 / (zoom * getTargetScale());

    const { files, failedUrls } = await resolveImageDropData(dropData);
    if (files.length === 0) {
      if (failedUrls.length > 0) onImageFileDropError?.(failedUrls);
      return;
    }

    onCommitImageFileDrop({
      files,
      x: localPos.x,
      y: localPos.y,
      cascadeStepPx,
    });
  };

  // render

  const targetPose = getTargetPose();

  // shouldDisablePan
  const shouldDisablePan = useCallback((e) => {
    if (enabledDrawingMode === 'BRUSH' && e.shiftKey) return true;
    return false;
  }, [enabledDrawingMode]);

  // Double-click on the already-selected annotation (no sub-selection active)
  // selects every segment of the annotation — main contour + cut rings. The
  // user uses this as a quick "select all segments" shortcut so they can clone
  // / measure them in one shot.
  const handleDoubleClick = (event) => {
    if (imageModeEnabledRef.current) return;
    if (enabledDrawingMode) return;
    const target = event.nativeEvent?.target || event.target;
    const hit = target.closest?.('[data-node-type="ANNOTATION"]');
    if (!hit) return;
    const annotationId = hit.dataset?.nodeId;
    if (!annotationId) return;
    if (selectedNode?.nodeId !== annotationId) return;

    const currentItem = selectedItems[0];
    const hasSubSelection =
      currentItem?.partId ||
      currentItem?.pointId ||
      selectedPartIds.length > 0 ||
      selectedPointIds.length > 0;
    if (hasSubSelection) return;

    const annotation = annotations?.find((a) => a.id === annotationId);
    if (!annotation) return;
    const segs = getAnnotationLassoSegments(annotation);
    const partIds = segs.map((s) => s.partId);
    if (partIds.length === 0) return;

    dispatch(setSelectedPartIds(partIds));
    const firstId = partIds[0];
    const partType = firstId.includes("::CUT_SEG::") ? "CUT_SEG" : "SEG";
    dispatch(setSubSelection({ partId: firstId, partType, pointId: null }));
    if (selectedPointIds.length > 0) dispatch(clearSelectedPointIds());
  };

  return (
    <Box
      onMouseUp={handleMouseUp}
      onMouseDownCapture={handleMouseDownCapture}
      onDoubleClick={handleDoubleClick}
      onMouseLeave={handleMouseLeave}
      onContextMenu={handleContextMenu}
      onDragOver={handleNativeDragOver}
      onDragLeave={handleNativeDragLeave}
      onDrop={handleNativeDrop}
      sx={{
        width: 1, height: 1, // A. Le curseur de base du conteneur
        cursor: getCursorStyle(),

        // B. L'Override "Nucléaire" pour le mode dessin
        // Si on dessine, on force TOUS les enfants (& *) à avoir crosshair
        // Sauf pour les modes de sélection de segment (pointer)
        // Exception : le helper de snap VERTEX garde "grab" pour signaler
        // qu'on peut déplacer le point (sauf si un drag de point est en cours).
        ...(enabledDrawingMode && !POINTER_CLICK_MODES.includes(enabledDrawingMode) && !dragState?.active && {
          '& *': {
            cursor: isFreeTextPlacementMode ? 'none !important' : 'crosshair !important',
          },
          '& .vertex': {
            cursor: 'grab !important',
          },
        }),
        ...(POINTER_CLICK_MODES.includes(enabledDrawingMode) && {
          '& *': {
            cursor: 'pointer !important',
          },
        }),
        // Pendant un drag de point, on force le crosshair partout (y compris
        // au-dessus des helpers de snap) pour un placement précis.
        ...(dragState?.active && {
          '& *': {
            cursor: 'crosshair !important',
          },
        }),
      }}>
      <MapEditorViewport
        ref={viewportRef}
        shouldDisablePan={shouldDisablePan}
        touchAimEnabled={!!enabledDrawingMode && !POINTER_CLICK_MODES.includes(enabledDrawingMode)}
        touchFreehandEnabled={touchFreehandEnabled && isTouchFreehandMode(enabledDrawingMode)}
        touchConfirmEnabled={isPhoneLayout}
        touchPendingPointKey={enabledDrawingMode}
        onTouchPendingPointChange={handleTouchPendingPointChange}
        getTouchSnappedPoint={getTouchSnappedPoint}
        touchDragLoupeEnabled={Boolean(dragState?.active)}
        onTouchDragLoupeChange={handleTouchDragLoupeChange}
        onWorldClick={handleWorldClick}
        onWorldMouseMove={handleWorldMouseMove}
        onCameraChange={handleCameraChange}
        staticOverlay={
          <><ScreenCursorV2
            ref={screenCursorRef}
            visible={(!!enabledDrawingMode && !POINTER_CLICK_MODES.includes(enabledDrawingMode)) || dragState?.active || Boolean(pastedPointAnnotation)}
            newAnnotation={pastedPointAnnotation ?? newAnnotation}
            rotationAngle={orthoSnapAngleOffset || 0}
            crosshairAxis={
              smartDetectEnabled &&
                (enabledDrawingMode === "STRIP" ||
                  enabledDrawingMode === "POLYLINE_CLICK" ||
                  enabledDrawingMode === "SURFACE_DROP")
                ? stripDetectionOrientation
                : "BOTH"
            }
            showZoomRect={
              Boolean(enabledDrawingMode) &&
              !NO_SMART_DETECT_MODES.includes(enabledDrawingMode) &&
              (
                !smartDetectEnabled ||
                newAnnotation?.drawingShape === "POLYLINE" ||
                newAnnotation?.drawingShape === "CIRCULATION" ||
                enabledDrawingMode === "SURFACE_DROP"
              )
            }
          />
            <SnappingLayer
              ref={snappingLayerRef}
              color="#ff00ff"
              onMouseDown={handleMarkerMouseDown}
            />
            <AxisSnapLayer ref={axisSnapLayerRef} />
            <GridSnapMarker ref={gridSnapMarkerRef} />
            <ClosingMarker
              ref={closingMarkerRef}
              onClick={handleClosingClick}
            />
            {splitFlashPoint && (
              <svg
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  width: "100%",
                  height: "100%",
                  pointerEvents: "none",
                  overflow: "visible",
                }}
              >
                <circle
                  cx={splitFlashPoint.x}
                  cy={splitFlashPoint.y}
                  r="4"
                  fill="#ff00ff"
                  opacity="0.9"
                >
                  <animate
                    attributeName="r"
                    from="4"
                    to="20"
                    dur="0.5s"
                    fill="freeze"
                  />
                  <animate
                    attributeName="opacity"
                    from="0.9"
                    to="0"
                    dur="0.5s"
                    fill="freeze"
                  />
                </circle>
                <circle
                  cx={splitFlashPoint.x}
                  cy={splitFlashPoint.y}
                  r="4"
                  fill="none"
                  stroke="#ff00ff"
                  strokeWidth="2"
                >
                  <animate
                    attributeName="r"
                    from="4"
                    to="30"
                    dur="0.6s"
                    fill="freeze"
                  />
                  <animate
                    attributeName="opacity"
                    from="0.8"
                    to="0"
                    dur="0.6s"
                    fill="freeze"
                  />
                </circle>
              </svg>
            )}

          </>
        }
        htmlOverlay={
          <>
            <Box data-capture-hide sx={{ position: 'absolute', bottom: "16px", left: "76px", zIndex: 1 }}>
              {/* Cell size of the dynamic editor grid (self-hiding) */}
              <LabelEditorGridStep
                meterByPx={baseMapMeterByPx}
                basePoseK={basePose?.k || 1}
              />
              <HelperScale
                ref={helperScaleRef} // <--- Brancher la ref
                meterByPx={baseMapMeterByPx} // Passer la prop statique venant de baseMap
                basePoseK={basePose?.k || 1}
                initialWorldK={1}
              />
            </Box>
            {/* Altimetry under the cursor (imperative, see updateCursorAltitude) */}
            {cursorAltitudeEnabled && (
              <CursorAltitudeBadge ref={cursorAltitudeBadgeRef} />
            )}
            {/* Length of the segment being drawn (imperative, see
                updateSegmentLengthMetrics) */}
            <DrawingLengthBadge ref={segmentLengthBadgeRef} />
            {/* « Déplacer » / « Tourner »: distance / angle + copies badge */}
            <TransformToolBadge
              projectToViewport={(p) =>
                viewportRef.current?.worldToViewport?.(
                  p.x * targetPose.k + targetPose.x,
                  p.y * targetPose.k + targetPose.y
                )
              }
              baseMapMeterByPx={baseMapMeterByPx}
            />
            {/* Rectangle preview: X / Y side lengths (imperative, see
                handleRectanglePreview) */}
            {[0, 1].map((i) => (
              <DrawingLengthBadge
                key={`rect-dim-${i}`}
                ref={(el) => (rectDimBadgeRefs.current[i] = el)}
              />
            ))}
            {/* Render conditionally based on Data State */}
            {tooltipData && (
              <MapTooltip
                data-capture-hide
                ref={tooltipRef} // Pass the Ref
                hoveredNode={tooltipData}
                annotations={annotations}
                isSelected={
                  tooltipData?.nodeId === selectedNode?.nodeId ||
                  selectedNodes?.some((n) => n.nodeId === tooltipData?.nodeId)
                }
              />
            )}
          </>
        }
      >
        {/* On passe hoveredId aux enfants via Clone ou Context si besoin */}
        {/* Ou mieux : Les enfants écoutent un store/context dédié aux interactions */}
        {children}


        <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
          <TransientDetectedShapeLayer
            ref={transientDetectedShapeLayerRef}
            containerK={targetPose.k}
          />
          <TransientOrthoPathsLayer ref={transientOrthoPathsRef} />
          <TransientDetectedStripsLayer ref={transientDetectedStripsRef} />
          <TransientDetectedPolygonLayer ref={transientDetectedPolygonRef} />
          <TransientRoomWindowLayer ref={transientRoomWindowRef} />
          <TransientHighlightStrokeLayer
            ref={transientHighlightStrokeRef}
            color={newAnnotation?.strokeColor ?? newAnnotation?.fillColor}
          />
          <TransientFreehandStrokeLayer
            ref={transientFreehandStrokeRef}
            color={newAnnotation?.strokeColor ?? newAnnotation?.fillColor}
          />
          <TransientDetectedPatternLayer
            ref={transientDetectedPatternRef}
            containerK={targetPose.k}
          />
          <TransientDetectedPatternLayer
            ref={transientRepairProposalRef}
            containerK={targetPose.k}
          />
          <TransientOpeningSegmentLayer
            ref={openingPreviewLayerRef}
            containerK={targetPose.k}
          />
          <ChatRepairZoneLayer containerK={targetPose.k} />
        </g>

        {(dragState?.active || dragState?.frozen) && (() => {
          // Multi-selection shared-vertex drag: every matched pointId follows
          // the cursor, and the preview is restricted to the matched selected
          // annotations — non-selected sharers stay in StaticMapContent at the
          // original position (the commit forks their point). Angle lock is
          // bypassed in this mode (single-annotation by design).
          const multiVertex = dragState.multiVertex;
          // Angle-locked vertex drag: the neighbours slide too. The map is
          // keyed by the ORIGINAL point ids (fork mode included — visually the
          // original vertex follows the cursor; the id mint happens at
          // commit). Virtual insertions keep their legacy preview.
          const lockedPreview = !virtualInsertion && !multiVertex
            ? getAngleLockedVertexMoves(
                dragState.isDuplicateMode
                  ? dragState.originalPointId
                  : dragState.pointId,
                dragState.currentPos
              )?.movesById ?? null
            : null;
          const multiPreview = multiVertex
            ? Object.fromEntries(
                multiVertex.pointIds.map((id) => [id, dragState.currentPos])
              )
            : null;
          return (
            <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
              <TransientTopologyLayer
                annotations={annotations}
                baseMapMeterByPx={baseMapMeterByPx}
                openingRels={openingRelRows}
                movingPointId={dragState.pointId}
                originalPointIdForDuplication={
                  !lockedPreview && dragState.isDuplicateMode
                    ? dragState.originalPointId
                    : null
                }
                currentPos={dragState.currentPos}
                movedPointsById={multiPreview ?? lockedPreview}
                restrictToAnnotationIds={multiVertex?.annotationIds ?? null}
                viewportScale={targetPose.k * cameraZoom}
                containerK={targetPose.k}
                virtualInsertion={virtualInsertion}
                selectedAnnotationId={selectedNode?.nodeId?.replace("label::", "")}
              />
            </g>
          );
        })()}

        {/* SEGMENT DRAG preview (EDIT mode) — same transient layer, driven by
            the movedPointsById map (both endpoints, angle-locked slides). */}
        {(segmentDragState?.active || segmentDragState?.frozen) &&
          segmentDragState?.movesById && (
            <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
              <TransientTopologyLayer
                annotations={annotations}
                baseMapMeterByPx={baseMapMeterByPx}
                openingRels={openingRelRows}
                movedPointsById={segmentDragState.movesById}
                viewportScale={targetPose.k * cameraZoom}
                containerK={targetPose.k}
                selectedAnnotationId={selectedNode?.nodeId?.replace("label::", "")}
              />
            </g>
          )}


        {/* « Déplacer » / « Tourner »: carried annotations at their live pose + guides */}
        <TransformToolPreviewLayer
          annotations={transformToolPreviewAnnotations}
          basePose={targetPose}
          baseMapMeterByPx={baseMapMeterByPx}
        />

        {/* --- Overlay optimiste : visible pendant le drag ET en attente de convergence DB --- */}
        {(() => {
          // Wrapper mode: active drag OR convergence (pending moves remain after mouseUp)
          const POINT_BASED_TYPES_T = ["POLYLINE", "POLYGON", "STRIP", "COTE", "LINEAR_LAYOUT", "BASE_MAP_LINK"];

          // Resolve wrapper annotation IDs from drag state or from pending moves
          let wrapperAnnIds = null;
          let deltaPos = null;
          let partType = null;
          let wrapperBbox = null;

          if (dragAnnotationState?.isWrapper && dragAnnotationState?.wrapperAnnotationIds) {
            // Active drag
            wrapperAnnIds = dragAnnotationState.wrapperAnnotationIds;
            deltaPos = dragAnnotationState.deltaPos ?? { x: 0, y: 0 };
            partType = dragAnnotationState.partType;
            wrapperBbox = dragAnnotationState.wrapperBbox;

            if (!dragAnnotationState.active) {
              const hasPending = wrapperAnnIds.some(id => !!getPendingMove(id));
              if (!hasPending) wrapperAnnIds = null;
            }
          } else if (!dragAnnotationState) {
            // Convergence phase: dragAnnotationState is null but pending moves remain
            const candidateIds = selectedItems
              .filter(item => item.type === "NODE" && POINT_BASED_TYPES_T.includes(item.annotationType))
              .map(item => item.nodeId);

            if (candidateIds.length > 0) {
              const firstPending = getPendingMove(candidateIds[0]);
              if (firstPending?.wrapperBbox) {
                wrapperAnnIds = candidateIds;
                deltaPos = firstPending.deltaPos;
                partType = firstPending.partType;
                wrapperBbox = firstPending.wrapperBbox;
              }
            }
          }

          if (wrapperAnnIds) {
            // For rotation, keep the canonical bbox and apply cumulative + delta rotation.
            // For other transforms, compute the bbox from transformed points.
            const isRotation = partType === "ROTATE";
            let transientWrapperBbox;
            let wrapperRotation = 0;
            let wrapperRotationCenter = null;

            const cumulativeRotation = annotations?.find(a => a.id === wrapperAnnIds[0])?.rotation ?? 0;
            const existingCenter = annotations?.find(a => a.id === wrapperAnnIds[0])?.rotationCenter ?? null;

            if (isRotation && wrapperBbox) {
              transientWrapperBbox = wrapperBbox;
              wrapperRotation = cumulativeRotation + (deltaPos?.x ?? 0);
              wrapperRotationCenter = existingCenter;
            } else {
              const transformedAnnotations = wrapperAnnIds
                .map(annId => annotations?.find(a => a.id === annId))
                .filter(Boolean)
                .map(ann => applyDeltaPosToAnnotation(ann, deltaPos, partType, wrapperBbox));

              // For MOVE on a rotated annotation, compute the canonical (un-rotated) bbox
              // using the translated rotation center, and preserve the visual rotation.
              const isMove = !partType || partType === "MOVE";
              if (isMove && cumulativeRotation !== 0 && existingCenter) {
                const translatedCenter = {
                  x: existingCenter.x + (deltaPos?.x ?? 0),
                  y: existingCenter.y + (deltaPos?.y ?? 0),
                };
                transientWrapperBbox = computeWrapperBbox(transformedAnnotations, cumulativeRotation, translatedCenter);
                wrapperRotation = cumulativeRotation;
                wrapperRotationCenter = translatedCenter;
              } else {
                transientWrapperBbox = computeWrapperBbox(transformedAnnotations);
              }
            }

            return (
              <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
                {wrapperAnnIds.map(annId => {
                  const ann = annotations?.find(a => a.id === annId);
                  if (!ann) return null;
                  return (
                    <TransientAnnotationLayer
                      key={annId}
                      annotation={ann}
                      deltaPos={deltaPos}
                      partType={partType}
                      wrapperBbox={wrapperBbox}
                      basePose={targetPose}
                      baseMapMeterByPx={baseMapMeterByPx}
                      imageDisplayIndex={imageDisplayIndexById?.[annId]}
                    />
                  );
                })}
                {transientWrapperBbox && (
                  <AnnotationEditingWrapper
                    bbox={transientWrapperBbox}
                    containerK={targetPose.k}
                    dragged={true}
                    rotation={wrapperRotation}
                    rotationCenter={wrapperRotationCenter}
                  />
                )}
              </g>
            );
          }

          // Single annotation mode
          const pendingMove = getPendingMove(selectedAnnotation?.id);
          const isActive = dragAnnotationState?.active || pendingMove;
          if (!isActive) return null;
          const singleDeltaPos = dragAnnotationState?.deltaPos ?? pendingMove?.deltaPos;
          const singlePartType = dragAnnotationState?.partType ?? pendingMove?.partType;
          // VARIABLE stub mode, first chip drag: preview with the elbow the
          // commit will pin, so nothing jumps at release.
          const singleElbowSeed =
            dragAnnotationState?.labelElbowSeed ?? pendingMove?.labelElbowSeed;
          const singleAnnotation =
            singleElbowSeed && selectedAnnotation && !selectedAnnotation.elbowPoint
              ? { ...selectedAnnotation, elbowPoint: singleElbowSeed }
              : selectedAnnotation;
          return (
            <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
              <TransientAnnotationLayer
                annotation={singleAnnotation}
                deltaPos={singleDeltaPos}
                partType={singlePartType}
                basePose={targetPose}
                baseMapMeterByPx={baseMapMeterByPx}
                imageDisplayIndex={imageDisplayIndexById?.[singleAnnotation?.id]}
              />
            </g>
          );
        })()}

        {/* Mounted with no point yet for the single-click ghosts (object / image
            placement, revolution axis placement / reposition): their preview
            follows the cursor before the first click. */}
        {(enabledDrawingMode && (drawingPoints.length > 0 || (enabledDrawingMode === "ONE_CLICK" && ["OBJECT_3D", "IMAGE", "BLOCK_INSTANCE", "RECTANGLE"].includes(newAnnotation?.type)) || Boolean(revolutionPlacementGhostSource))) && (
          <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
            <DrawingLayer
              ref={drawingLayerRef}
              points={drawingPoints}
              newAnnotation={newAnnotation}
              enabledDrawingMode={enabledDrawingMode}
              containerK={targetPose.k}
              meterByPx={baseMapMeterByPx}
              baseMapImageSize={baseMapImageSize}
              baseMapImageScale={baseMapImageScale}
              pagePxPerPt={pagePxPerPt}
              orthoSnapAngleOffset={orthoSnapAngleOffset}
              rampWidthM={rampWidthM}
              onRectanglePreview={handleRectanglePreview}
              revolutionPlacementGhostSource={revolutionPlacementGhostSource}
              rectanglePlacementRotationRef={rectanglePlacementRotationRef}
              rectanglePlacementAnchor={rectPlacementAnchor}
              rectanglePlacementQuarterTurned={rectPlacementQuarterTurned}
            />
          </g>

        )}

        {pasteClipboard && (
          <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
            <PasteAnnotationPreviewLayer
              ref={pastePreviewLayerRef}
              meterByPx={baseMapMeterByPx || 0}
              containerK={targetPose.k}
            />
          </g>
        )}

        {/* Calibration targets layer */}
        <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
          <CalibrationLayer containerK={targetPose.k} />
        </g>

        {enabledDrawingMode === "BRUSH" && (
          <g transform={`translate(${targetPose.x}, ${targetPose.y}) scale(${targetPose.k})`}>
            {/* Le BrushLayer doit être dans le référentiel Local (Image) pour que les coordonnées matchent */}
            {/* MAIS un Canvas HTML dans un SVG <g> ne marche pas via ForeignObject de manière fiable. */}
            {/* SOLUTION : BrushDrawingLayer doit retourner un <foreignObject> si dans SVG, 
                     OU être placé hors du SVG viewport et géré en CSS transform.
                     APPROCHE RECOMMANDÉE ICI :
                     Comme MapEditorViewport gére des enfants SVG (via <g>), 
                     on va utiliser un foreignObject pour insérer le Canvas HTML dans l'espace SVG.
                 */}
            <foreignObject
              width={baseMapImageSize?.width || 1000}
              height={baseMapImageSize?.height || 1000}
              style={{ pointerEvents: 'none' }} // Laisse passer les clics
            >
              <BrushDrawingLayer
                ref={brushLayerRef}
                width={baseMapImageSize?.width || 1000}
                height={baseMapImageSize?.height || 1000}
                brushPath={brushPath}
                color={newAnnotation?.fillColor}
              />
            </foreignObject>
          </g>
        )}

        {/* Exemple : Afficher un curseur de snapping personnalisé ici */}
        {/* <SnapCursor position={currentSnapPos} /> */}
      </MapEditorViewport>


      <>
        {/* Image source cachée */}
        <img
          ref={setSourceImageEl}
          src={baseMapImageUrl}
          style={{ display: 'none' }}
          crossOrigin="anonymous"
        />

        {/* Le composant Loupe — only render in the active viewer */}
        {zoomContainer && isActiveViewer ? createPortal(<SmartDetectLayer
          ref={smartDetectRef}
          sourceImage={sourceImageEl}
          baseMapImageScale={baseMapImageScale}
          baseMapImageOffset={baseMapImageOffset}
          rotation={rotation}
          loupeWidth={loupeAspectRedux === "PORTRAIT" ? LOUPE_SIZE / LOUPE_ASPECT_RATIO : LOUPE_SIZE}
          loupeHeight={loupeAspectRedux === "LANDSCAPE" ? LOUPE_SIZE / LOUPE_ASPECT_RATIO : LOUPE_SIZE}
          onSmartShapeDetected={handleSmartShapeDetected}
          enabled={enabledDrawingMode === 'SMART_DETECT' || showSmartDetectRef.current}
          initialDetectMode={
            getEffectiveDetectionMode({ enabledDrawingMode, smartDetectEnabled }) === "RECTANGLE" ? "RECTANGLE"
              : undefined
          }
          loupeOnly={
            // Only RECTANGLE / SMART_DETECT exercise the OpenCV path inside
            // SmartDetectLayer. Everything else is visual-only — STRIP /
            // SEGMENT run JS detection outside the layer, SURFACE runs on
            // annotations, no-detect modes run nothing.
            !(
              getEffectiveDetectionMode({ enabledDrawingMode, smartDetectEnabled }) === "RECTANGLE" ||
              enabledDrawingMode === "SMART_DETECT"
            )
          }
          orthoSnapAngleOffset={orthoSnapAngleOffset}
          disableShortcuts={
            // Our CardSmartDetect uses "O" for H/V orientation on STRIP and
            // POLYLINE_CLICK — silence the SmartDetectLayer internal "O"
            // (ORTHO_PATHS toggle) for those modes.
            enabledDrawingMode === "STRIP" || enabledDrawingMode === "POLYLINE_CLICK"
              ? ["O"]
              : []
          }
        />, zoomContainer) : null}
      </>

      <LassoOverlay rect={lassoRect} />
      <LassoOverlay rect={pointLassoRect} />

      <DropZoneLayer
        viewportRef={viewportRef}
        toLocalCoords={toLocalCoords}
        onDrop={handleExternalImageDrop}
        baseMapImageSize={baseMapImageSize}
      />

      <DropGhostObject3D ref={dropGhostObject3DRef} />

    </Box >
  );
});

export default InteractionLayer;