import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Plane,
  Quaternion,
  Raycaster,
  Vector2,
  Vector3,
} from "three";

import formatSegmentLengthDisplay from "Features/annotations/utils/formatSegmentLengthDisplay";
import { typeOf } from "Features/geometry/utils/arcSampling";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import { getDrawingToolByKey } from "Features/mapEditor/constants/drawingTools";
import SEGMENT_DRAWING_MODES from "Features/mapEditor/constants/segmentDrawingModes";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import segmentLengthPxRef from "Features/mapEditor/state/segmentLengthPxRef";
import parseConstraintLengths from "Features/mapEditor/utils/parseConstraintLengths";
import {
  parsePatternRepeatCount,
  repeatDrawingPattern,
} from "Features/mapEditor/utils/patternRepeat";
import PATTERN_REPEAT_DRAWING_MODES from "Features/mapEditor/constants/patternRepeatDrawingModes";
import {
  getStepPoints3d,
  parseStepsCount,
} from "Features/mapEditor/utils/drawingSteps";
import DrawingLengthBadge from "Features/mapEditorGeneric/components/DrawingLengthBadge";
import { setRectSideAxes } from "Features/mapEditor/mapEditorSlice";
import intersectBaseMapPlane from "Features/threedBaseMapMove/utils/intersectBaseMapPlane";
import { getSectionContourAdjacency } from "Features/threedDimensions/services/sectionContourSnapStore";
import { getCutLineSnapAdjacency } from "Features/threedCutLines/services/cutLineSnapStore";
import findNearestEdgeSnap from "Features/threedDimensions/utils/findNearestEdgeSnap";
import findNearestVertexSnapInAdjacency from "Features/threedDimensions/utils/findNearestVertexSnapInAdjacency";
import computeAxisLockSnap from "Features/threedAnnotationMove/utils/computeAxisLockSnap";
import { AXIS_COLORS } from "Features/threedEditor/constants/axesDisplay";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import { setDrawingArrowAxes } from "Features/threedEditor/threedEditorSlice";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";
import {
  isFaceCutAxisMode,
  isFaceCutDrawingMode,
} from "Features/threedFaceCut/utils/faceCutTools";
import getFaceCutBasisWorld from "Features/threedFaceCut/utils/getFaceCutBasisWorld";
import { isPointInsideFace } from "Features/threedFaceCut/utils/intersectLockedFacePlane";
import resolveFaceCutLockedFace, {
  intersectLockedFace,
} from "Features/threedFaceCut/utils/resolveFaceCutLockedFace";
import parseRectBuffer from "Features/mapEditor/utils/parseRectBuffer";
import { isMeshBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import { isSurfaceLayoutDrawingMode } from "Features/surfaceLayout/constants/surfaceLayoutConstants";

import useDrawingPreferredBaseMapId from "../hooks/useDrawingPreferredBaseMapId";
import useVertexSnap from "../hooks/useVertexSnap";
import { setLastSnap } from "../services/lastSnapStore";
import { getMeshAdjacency } from "../services/meshGraphStore";
import {
  DEFAULT_RECT_SIDE_AXES,
  setRectangleFrame,
} from "../services/rectangleFrameStore";
import applyFixedLengthConstraint3d from "../utils/applyFixedLengthConstraint3d";
import { buildAxisLockLine, removeAxisLockLine } from "../utils/axisLockLine";
import computeArrowAxisMapping, {
  isSameArrowAxisMapping,
} from "../utils/computeArrowAxisMapping";
import buildUserAxesPlaneHit, {
  getUserAxesInPlane,
} from "../utils/buildUserAxesPlaneHit";
import { getBaseMapWorldNormal } from "../utils/classifyFaceVsBaseMap";
import computeDraftPlane from "../utils/computeDraftPlane";
import expandArcsInPath3d from "../utils/expandArcsInPath3d";
import computeRectangleCorners from "../utils/computeRectangleCorners";
import computeRectangleCornersOnPlane from "../utils/computeRectangleCornersOnPlane";
import computeSnapTarget, {
  GRID_PLANE_EPS_M,
  ndcDistance,
} from "../utils/computeSnapTarget";
import getSegmentUserAxis from "../utils/getSegmentUserAxis";
import pickNaturalPlane from "../utils/pickNaturalPlane";
import projectAxisDirInPlane from "../utils/projectAxisDirInPlane";
import intersectAnnotationFace, {
  buildFacePlaneHit,
} from "../utils/intersectAnnotationFace";
import { selectIsTemplateCoteDrawActive } from "../utils/templateCoteDrawSelectors";
import { selectIsTemplateRulerDrawActive } from "../utils/templateRulerDrawSelectors";
import {
  isCircleRadiusDraftFor3d,
  isLineDraftType,
  isStripDraftFor3d,
  isTemplatelessDraft,
} from "../utils/templateFaceDrawSelectors";
import buildStripPreviewRails from "../utils/buildStripPreviewRails";
import filterBaseMapsShownIn3d from "../utils/filterBaseMapsShownIn3d";
import resolveHostBaseMap from "../utils/resolveHostBaseMap";
import baseMapLocalToWorld from "Features/baseMaps/js/baseMapLocalToWorld";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";
import { getStripDistancePx } from "Features/geometry/utils/getStripePolygons";
import getAnnotationColor from "Features/annotations/utils/getAnnotationColor";
import intersectScene3d from "Features/scene3d/services/intersectScene3d";
import usePrepareScene3dPicking from "Features/scene3d/hooks/usePrepareScene3dPicking";
import buildDrawingVertexMarkers from "../utils/buildDrawingVertexMarkers";
import {
  buildConnectedPolyline,
  buildSegments,
  disposeObject,
  getCanvasResolution,
  getDashSize,
  makeLineMaterial,
} from "../utils/drawingOverlayLines";

const COLOR_VERTEX = 0xff2d8d;
const COLOR_EDGE = 0x2e7d32;
const COLOR_PLANE = 0x1565c0;
// In-plane ortho / vertex-alignment lock — the 2D axis-snap active red.
const COLOR_LOCK = 0xff1744;
// Axis locks and segments running along a user axis: the gizmo's colours.
const hexToNumber = (hex) => parseInt(hex.slice(1), 16);
const COLOR_AXIS = {
  X: hexToNumber(AXIS_COLORS.X),
  Y: hexToNumber(AXIS_COLORS.Y),
  Z: hexToNumber(AXIS_COLORS.Z),
};
// A point on the natural plane of the drawing (no surface under the cursor).
const COLOR_NATURAL = 0x78909c;
const COLOR_FREE = 0x000000;
// A node of the ground grid (« Grille » command): the grid's grey.
const COLOR_GRID = 0x505a69;
const COLOR_IN_PROGRESS = 0xff2d8d;
// Arc point toggled with T (2D parity: the orange arc preview).
const COLOR_ARC_POINT = 0xff9800;
const MARKER_ARC_SIZE_PX = 11;
// Samples per half-arc of the curved in-progress line / rubber band
// (DrawingLayer ARC_SAMPLES).
const ARC_PREVIEW_SAMPLES = 16;
const COLOR_TRAIT = 0x8a8a8a;
const COLOR_CROSS = "#90a4ae";
// Marker of an aligned vertex — the active marker of the 2D AxisSnapLayer.
const ALIGN_MARKER_FILL = "rgba(255,23,68,0.45)";
// A lock on each arm of the cross at most.
const ALIGN_MARKERS_COUNT = 2;
// Under this distance (m) to the hovered plane, an aligned vertex sits on its
// own footprint: no leader line.
const ALIGN_LEADER_EPS_M = 5e-3;

// A user axis this parallel to an image edge (≈ 0.5°) runs along it: the
// rectangle on that plan keeps the px-exact image frame.
const IMAGE_AXIS_ALIGNED_DOT = Math.cos((0.5 * Math.PI) / 180);

// Whether the in-plane user axes `basis` ({ u, v }) run along the image
// edges of the base map `group` (its local X in world).
function isBasisAlongImageAxes(basis, group) {
  const imageX = new Vector3(1, 0, 0).applyQuaternion(
    group.getWorldQuaternion(new Quaternion())
  );
  return (
    Math.abs(basis.u.dot(imageX)) > IMAGE_AXIS_ALIGNED_DOT ||
    Math.abs(basis.v.dot(imageX)) > IMAGE_AXIS_ALIGNED_DOT
  );
}

const LINEWIDTH_PREVIEW = 1.5;
// Fill of the band previewed for a STRIP draft.
const STRIP_PREVIEW_OPACITY = 0.35;
const LINEWIDTH_IN_PROGRESS = 2;
const LINEWIDTH_TRAIT = 2;
// Pending « Répétition du motif » ghost: the in-progress colour, see-through.
const PATTERN_REPEAT_OPACITY = 0.55;

// Pixel radius of the snap-helper circle, matching the 2D SnappingLayer.
const SNAP_CIRCLE_RADIUS_PX = 6;
// Screen radius of the vertex snap (useVertexSnap's default), reused for the
// points of the drawing in progress under the arrow-key axis lock.
const VERTEX_SNAP_THRESHOLD_PX = 12;
// Rectangle preview: screen px between a side's midpoint and its length
// badge, outside the rectangle (2D InteractionLayer parity).
const RECT_DIM_BADGE_OFFSET_PX = 22;
const SNAP_CIRCLE_STROKE_PX = 1.5;
// Side of the square marking an edge MIDPOINT snap (2D SnappingLayer parity).
const SNAP_SQUARE_SIZE_PX = 10;
// A surface under the cursor this close (m) to the locked polygon plane is
// on it (computeSnapTarget's LOCK_PLANE_EPS_M).
const DRAFT_PLANE_EPS_M = 5e-3;

// Of two snap candidates (either may be null), the one closest to the
// cursor on screen — `a` wins a tie.
function closestSnap(a, b, mouseNdc, camera, canvasSize) {
  if (!a?.position) return b ?? null;
  if (!b?.position) return a;
  const da = ndcDistance(a.position, mouseNdc, camera, canvasSize).distance;
  const db = ndcDistance(b.position, mouseNdc, camera, canvasSize).distance;
  return db < da ? b : a;
}

function colorForKind(kind) {
  switch (kind) {
    case "AXIS_X":
      return COLOR_AXIS.X;
    case "AXIS_Y":
      return COLOR_AXIS.Y;
    case "AXIS_Z":
      return COLOR_AXIS.Z;
    case "EDGE":
      return COLOR_EDGE;
    case "PLANE":
    case "FACE":
    case "SCAN":
      return COLOR_PLANE;
    case "PLANE_ORTHO":
    case "PLANE_ALIGN":
      return COLOR_LOCK;
    case "FREE":
      return COLOR_FREE;
    case "GRID":
      return COLOR_GRID;
    case "VERTEX":
    default:
      return COLOR_VERTEX;
  }
}

// Preview line color: the colour of the user axis the segment runs along
// (`segmentAxis`, whatever the snap kind), else the lock color as soon as an
// arm of the cross is locked (e.g. an edge snap stopped on the ortho from
// the last vertex), else the kind's.
function colorForSnap(snap, segmentAxis = null) {
  if (segmentAxis) return COLOR_AXIS[segmentAxis];
  if (snap?.lockedAxes?.A || snap?.lockedAxes?.B) return COLOR_LOCK;
  if (snap?.isNatural && snap?.kind === "PLANE") return COLOR_NATURAL;
  return colorForKind(snap?.kind);
}

function colorHex(c) {
  return `#${c.toString(16).padStart(6, "0")}`;
}

// Renders the 3D drawing overlay:
//   - persistent trait3D wireframe + in-progress polyline + dashed preview
//     segment, all using Line2/LineSegments2 with screen-space pixel
//     thickness via LineMaterial
//   - a fixed-pixel-size SVG snap circle overlaid on the canvas (mirrors
//     the 2D SnappingLayer pattern)
export default function DrawingOverlayThreed() {
  const store = useStore();
  const dispatch = useDispatch();
  // « Pinceau »: the drawing mode is on (bridge guards) but nothing is drawn
  // — no overlay, no vertex snap index, no scan picking preparation. Same
  // for the "Coupe face" axis cuts: FaceCutAxisOverlayThreed hovers the
  // face itself, no vertex is drawn.
  const active = useSelector(
    (s) =>
      s.threedEditor.drawingMode.active &&
      !isMeshBrushDrawingMode(s.mapEditor.enabledDrawingMode) &&
      // « Calepinage surface »: its own preview, no vertex drawn.
      !isSurfaceLayoutDrawingMode(s.mapEditor.enabledDrawingMode) &&
      !isFaceCutAxisMode(s.mapEditor.enabledDrawingMode) &&
      // Cut line axis tool armed (X / Y / Z): CutLineAxisOverlayThreed
      // hovers the face itself, no vertex is drawn.
      !s.threedEditor.cutLineDraw?.axis
  );
  const inProgressPolyline = useSelector(
    (s) => s.threedEditor.drawingMode.inProgressPolyline
  );
  const trait3DSegments = useSelector(
    (s) => s.threedEditor.drawingMode.trait3DSegments
  );
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  // Yaw of the gizmo frame: the axis locks, the natural / locked planes'
  // axes and the helpers' colours follow the user axes.
  const yawDeg = useSelector((s) => s.threedEditor.axesSettings.yawDeg);
  // Arrow-key axis lock (useDrawingPointerHandlers): the next point is
  // forced on this user axis through the last vertex, whatever is under
  // the cursor. Released by ← and by every placed point.
  const axisLock = useSelector((s) => s.threedEditor.drawingMode.axisLock);
  // A polygon (template or "Dessin") locks its plane after 3 points — a
  // line too while « Points coplanaires » (drawing helper switch) is on.
  const isPlaneLockedDraft = useSelector((s) => {
    const type = s.annotations.newAnnotation?.type;
    return (
      type === "POLYGON" ||
      ((isLineDraftType(type) || type === "CUT_LINE") &&
        Boolean(s.mapEditor.coplanarPoints3d))
    );
  });
  // A disc (centre / radius tool), or a revolution axis drawn from 3D (same
  // two clicks, template-less): the rim point stays on the centre's plane
  // and the cursor previews the circle.
  const isCenterRadiusDraft = useSelector((s) => {
    const type = s.annotations.newAnnotation?.type;
    return (
      type === "DISC" ||
      type === "REVOLUTION_AXIS" ||
      isCircleRadiusDraftFor3d(
        s.annotations.newAnnotation,
        s.mapEditor.enabledDrawingMode
      )
    );
  });
  // A line / surface circle (centre / radius tool): a centre placed on no
  // plan nor face still gets a plane, parallel to the preferred base map.
  const isCircleRadiusDraft = useSelector((s) =>
    isCircleRadiusDraftFor3d(
      s.annotations.newAnnotation,
      s.mapEditor.enabledDrawingMode
    )
  );
  // The axis centre lands on a base map plane only (never on a face).
  const isAxisDraft = useSelector(
    (s) => s.annotations.newAnnotation?.type === "REVOLUTION_AXIS"
  );
  // Template-less drawing ("Dessin" tool in 3D) and "Coupe face": points
  // also land on annotation faces.
  const isMeshDraw = useSelector(
    (s) =>
      isTemplatelessDraft(s.annotations.newAnnotation) ||
      isFaceCutDrawingMode(s.mapEditor.enabledDrawingMode)
  );
  // Cote (COTE template row, or "Dessin" on its cote type) and ruler (RULER
  // row / type — a dimension chain): every point lands on faces too, and on
  // the cut contour of the clipping plane first.
  const isCoteDraw = useSelector(selectIsTemplateCoteDrawActive);
  const isRulerDraw = useSelector(selectIsTemplateRulerDrawActive);
  const isDimensionDraw = isCoteDraw || isRulerDraw;

  const baseMaps = useBaseMaps()?.value;
  const mainBaseMap = useMainBaseMap();
  // Among coplanar plane hits: the base map selected in 3D, else main.
  const preferredBaseMapId = useDrawingPreferredBaseMapId();
  // The bottom bar reads the live length as image px × meterByPx: the 3D
  // length (metres) is fed back through that scale.
  const meterByPx = mainBaseMap?.meterByPx;
  // Typed segment length (digits, see useDrawingPointerHandlers): the
  // preview snap is rescaled to it on the next move — and right away through
  // the rerun effect below.
  const constraintBuffer = useSelector((s) => s.mapEditor.constraintBuffer);
  // « Marches » count (drawing helper field): the rubber band previews the
  // steps the next click places.
  const stepsBuffer = useSelector((s) => s.mapEditor.stepsBuffer);
  // « Répétition du motif » count (`*N`, see useDrawingPointerHandlers): the
  // ghost of the repeated vertices replaces the rubber band.
  const patternRepeatBuffer = useSelector(
    (s) => s.mapEditor.patternRepeatBuffer
  );
  // Typed X / Y dimensions of a rectangle (template, "Dessin" or "Coupe
  // face"), the axis being typed and the forced normal axis: the preview and its side badges follow
  // them (re-run of the pointer-move effect, which reads the store).
  const rectDimsKey = useSelector((s) =>
    getDrawingToolByKey(s.mapEditor.enabledDrawingMode)?.behavior ===
    "RECTANGLE"
      ? `${s.mapEditor.rectXBuffer}|${s.mapEditor.rectYBuffer}|${s.mapEditor.rectCurrentAxis}|${s.mapEditor.rectNormalAxis}`
      : ""
  );

  const { findNearestSnap } = useVertexSnap({ active });
  // Lines (a POLYLINE template, or the "Dessin" tool on its line type) and
  // cotes can land their points on the scan base maps: straight segments
  // between the picked points. Not the polygons — a face needs coplanar
  // points (nor a line while « Points coplanaires » is on: the locked plane
  // rejects an off-plane scan snap).
  const canDrawOnScan = useSelector(
    (s) => s.annotations.newAnnotation?.type === "POLYLINE" || isDimensionDraw
  );
  usePrepareScene3dPicking(active && canDrawOnScan);
  // Band tools of a line (STRIP draft): the band is previewed along the path
  // on the side of `stripOrientation` (S flips it — useDrawingPointerHandlers).
  // The key changes with everything the preview is built from.
  const stripPreviewKey = useSelector((s) => {
    const na = s.annotations.newAnnotation;
    if (!isStripDraftFor3d(na, s.mapEditor.enabledDrawingMode)) return null;
    return [
      na.stripOrientation ?? 1,
      na.strokeWidth,
      na.strokeWidthUnit,
      getAnnotationColor(na),
    ].join("|");
  });

  const rootRef = useRef(null);
  const traitLinesRef = useRef(null);
  const inProgressLinesRef = useRef(null);
  const inProgressMarkersRef = useRef(null);
  const patternRepeatGhostRef = useRef(null);
  const previewLineRef = useRef(null);
  // Band of a STRIP draft: the placed points + the cursor (updateStripPreview).
  const stripPreviewRef = useRef(null);
  const snapCircleRef = useRef(null);
  const snapSquareRef = useRef(null);
  const crossARef = useRef(null);
  const crossBRef = useRef(null);
  const alignMarkerRefs = useRef([]);
  const alignLeaderRefs = useRef([]);
  const badgeRef = useRef(null);
  // X / Y badges of the two rectangle sides adjacent to the cursor corner.
  const rectDimBadgeRefs = useRef([]);
  // Last pointer position + a re-run of the hover from it, so a typed length
  // moves the preview without a mouse move (FaceCutAxisOverlayThreed pattern).
  const lastClientRef = useRef(null);
  const rerunRef = useRef(null);
  // Dashed guide line along the arrow-locked axis through the last vertex.
  const axisLockLineRef = useRef(null);
  // Letters of the rectangle sides last published (rectangleFrameStore +
  // mapEditor.rectSideAxes), to dispatch only on change.
  const rectSideAxesRef = useRef(null);

  // The rectangle anchor is gone (committed, cancelled, tool left): its frame
  // and side letters with it.
  const hasRectAnchor =
    getDrawingToolByKey(enabledDrawingMode)?.behavior === "RECTANGLE" &&
    inProgressPolyline.length >= 1;
  useEffect(() => {
    if (hasRectAnchor) return;
    setRectangleFrame(null);
    rectSideAxesRef.current = null;
  }, [hasRectAnchor]);

  // mount / unmount root group
  useEffect(() => {
    if (!active) return;
    const editor = getActiveThreedEditor();
    const scene = editor?.sceneManager?.scene;
    if (!scene) return;

    const root = new Group();
    root.name = "DrawingOverlayThreed";
    scene.add(root);
    rootRef.current = root;
    // Precision cue while drawing: a crosshair cursor on the canvas (the
    // extrude / meshing tools do the same), restored on exit.
    const dom = editor.sceneManager.renderer?.domElement;
    if (dom) dom.style.cursor = "crosshair";
    editor.sceneManager.renderScene?.();

    return () => {
      if (dom) dom.style.cursor = "";
      scene.remove(root);
      disposeObject(root);
      rootRef.current = null;
      traitLinesRef.current = null;
      inProgressLinesRef.current = null;
      inProgressMarkersRef.current = null;
      patternRepeatGhostRef.current = null;
      previewLineRef.current = null;
      stripPreviewRef.current = null;
      // No stale snap for the next tool's click.
      setLastSnap(null);
      editor.sceneManager.renderScene?.();
    };
  }, [active]);

  // sync persistent trait3DSegments
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (traitLinesRef.current) {
      root.remove(traitLinesRef.current);
      disposeObject(traitLinesRef.current);
      traitLinesRef.current = null;
    }
    if (trait3DSegments.length) {
      const editor = getActiveThreedEditor();
      const mat = makeLineMaterial({
        color: COLOR_TRAIT,
        linewidth: LINEWIDTH_TRAIT,
        resolution: getCanvasResolution(editor),
      });
      const lines = buildSegments(trait3DSegments, mat);
      if (lines) {
        lines.renderOrder = 999;
        root.add(lines);
        traitLinesRef.current = lines;
      }
    }
    getActiveThreedEditor()?.sceneManager?.renderScene?.();
  }, [trait3DSegments, active]);

  // sync in-progress polyline (committed segments only) + a dot on every
  // placed point — the feedback of a click (a lone first point has no
  // segment yet)
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (inProgressLinesRef.current) {
      root.remove(inProgressLinesRef.current);
      disposeObject(inProgressLinesRef.current);
      inProgressLinesRef.current = null;
    }
    if (inProgressMarkersRef.current) {
      root.remove(inProgressMarkersRef.current);
      disposeObject(inProgressMarkersRef.current);
      inProgressMarkersRef.current = null;
    }
    // Corner points, and (orange, bigger) the arc points toggled with T.
    const markers = new Group();
    for (const [points, color, options] of [
      [
        inProgressPolyline.filter((p) => typeOf(p) !== "circle"),
        COLOR_IN_PROGRESS,
        undefined,
      ],
      [
        inProgressPolyline.filter((p) => typeOf(p) === "circle"),
        COLOR_ARC_POINT,
        { size: MARKER_ARC_SIZE_PX },
      ],
    ]) {
      const set = buildDrawingVertexMarkers(points, color, options);
      if (!set) continue;
      set.renderOrder = 1001;
      markers.add(set);
    }
    if (markers.children.length > 0) {
      root.add(markers);
      inProgressMarkersRef.current = markers;
    }
    // The placed segments, arcs curved (2D parity, DrawingLayer staticPath);
    // a trailing arc point still open is drawn by the rubber band.
    const staticPoints =
      typeOf(inProgressPolyline[inProgressPolyline.length - 1]) === "circle"
        ? inProgressPolyline.slice(0, -1)
        : inProgressPolyline;
    if (staticPoints.length >= 2) {
      const editor = getActiveThreedEditor();
      const mat = makeLineMaterial({
        color: COLOR_IN_PROGRESS,
        linewidth: LINEWIDTH_IN_PROGRESS,
        resolution: getCanvasResolution(editor),
      });
      const line = buildConnectedPolyline(
        expandArcsInPath3d(staticPoints, ARC_PREVIEW_SAMPLES),
        mat
      );
      if (line) {
        line.renderOrder = 1000;
        root.add(line);
        inProgressLinesRef.current = line;
      }
    }
    getActiveThreedEditor()?.sceneManager?.renderScene?.();
  }, [inProgressPolyline, active]);

  // Pending « Répétition du motif »: dashed, see-through ghost of the
  // vertices the next click / Enter appends, from the last placed point.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (patternRepeatGhostRef.current) {
      root.remove(patternRepeatGhostRef.current);
      disposeObject(patternRepeatGhostRef.current);
      patternRepeatGhostRef.current = null;
    }
    const count = parsePatternRepeatCount(patternRepeatBuffer);
    const repeated =
      count && PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode)
        ? repeatDrawingPattern(inProgressPolyline, count)
        : [];
    if (repeated.length > 0) {
      const editor = getActiveThreedEditor();
      const ghostPoints = [
        inProgressPolyline[inProgressPolyline.length - 1],
        ...repeated,
      ];
      const ghost = new Group();
      ghost.name = "PatternRepeatGhost";
      const camera = editor?.sceneManager?.camera;
      const last = ghostPoints[0];
      const mat = makeLineMaterial({
        color: COLOR_IN_PROGRESS,
        linewidth: LINEWIDTH_IN_PROGRESS,
        dashed: true,
        dashSize: getDashSize(
          camera?.position?.distanceTo?.(new Vector3(last.x, last.y, last.z))
        ),
        resolution: getCanvasResolution(editor),
      });
      mat.opacity = PATTERN_REPEAT_OPACITY;
      const line = buildConnectedPolyline(
        expandArcsInPath3d(ghostPoints, ARC_PREVIEW_SAMPLES),
        mat
      );
      if (line) {
        line.renderOrder = 1000;
        ghost.add(line);
      }
      const markers = buildDrawingVertexMarkers(repeated, COLOR_IN_PROGRESS);
      if (markers) {
        markers.renderOrder = 1001;
        markers.material.transparent = true;
        markers.material.opacity = PATTERN_REPEAT_OPACITY;
        ghost.add(markers);
      }
      root.add(ghost);
      patternRepeatGhostRef.current = ghost;
    }
    getActiveThreedEditor()?.sceneManager?.renderScene?.();
  }, [patternRepeatBuffer, inProgressPolyline, enabledDrawingMode, active]);

  // Arrow keys → user axes (computeArrowAxisMapping), from the camera
  // orientation: published to the store after each render (the camera may
  // have moved), only when a letter changes. One source for the keys
  // (useDrawingPointerHandlers) and the drawing helper card.
  useEffect(() => {
    if (!active) return;
    const sceneManager = getActiveThreedEditor()?.sceneManager;
    if (!sceneManager?.addRenderListener) return;
    const userAxes = getUserAxesWorldDirections(yawDeg);
    let published = null;
    const publish = () => {
      const mapping = computeArrowAxisMapping(sceneManager.camera, userAxes);
      if (!mapping || isSameArrowAxisMapping(mapping, published)) return;
      published = mapping;
      dispatch(setDrawingArrowAxes(mapping));
    };
    publish();
    sceneManager.addRenderListener(publish);
    return () => sceneManager.removeRenderListener?.(publish);
  }, [active, yawDeg, dispatch]);

  // Guide line of the arrow-key axis lock: dashed, in the axis colour,
  // through the last vertex, while the lock holds. For a "Coupe face" path
  // the axis is rabatted into the face's plane (the selected face, else the
  // face the last vertex sits on), as the forced snap is (onPointerMove).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const editor = getActiveThreedEditor();
    const camera = editor?.sceneManager?.camera;
    const last = inProgressPolyline[inProgressPolyline.length - 1];
    const axis = getUserAxesWorldDirections(yawDeg).find(
      (a) => a.key === axisLock
    );
    if (!axisLock || !last || !axis || !camera) return;
    const faceNormal = isFaceCutDrawingMode(enabledDrawingMode)
      ? (resolveFaceCutLockedFace(store.getState(), editor)?.planeWorld
          ?.normal ??
        last.faceNormal ??
        null)
      : null;
    const dir = projectAxisDirInPlane(axis.dir, faceNormal);
    if (!dir) return;
    const line = buildAxisLockLine({
      editor,
      camera,
      origin: new Vector3(last.x, last.y, last.z),
      dir,
      axis: axis.key,
    });
    if (!line) return;
    root.add(line);
    axisLockLineRef.current = line;
    editor.sceneManager.renderScene?.();
    return () => {
      removeAxisLockLine(line);
      if (axisLockLineRef.current === line) axisLockLineRef.current = null;
      editor.sceneManager.renderScene?.();
    };
  }, [axisLock, inProgressPolyline, yawDeg, active, enabledDrawingMode, store]);

  // pointer-move: snap detection + hover marker + plane cross + alignment
  // markers (SVG, screen-space) + dashed preview segment or rectangle loop
  // (Line2 with thick LineMaterial)
  useEffect(() => {
    if (!active) return;
    const editor = getActiveThreedEditor();
    const dom = editor?.sceneManager?.renderer?.domElement;
    const camera = editor?.sceneManager?.camera;
    if (!dom || !camera) return;

    const ndc = new Vector2();

    // RECTANGLE behavior: the first committed vertex is the anchor; the
    // cursor then previews the rectangle on the anchor's plane.
    const behavior = getDrawingToolByKey(enabledDrawingMode)?.behavior;
    const anchor =
      behavior === "RECTANGLE" && inProgressPolyline.length >= 1
        ? inProgressPolyline[0]
        : null;
    // DISC / REVOLUTION_AXIS: the first vertex is the centre; the second
    // click (the rim) is bound to the centre's plane, like the next points
    // of a polygon.
    const discCenter =
      isCenterRadiusDraft &&
      behavior === "CIRCLE_RADIUS" &&
      inProgressPolyline.length >= 1
        ? inProgressPolyline[0]
        : null;
    const isFaceCut = isFaceCutDrawingMode(enabledDrawingMode);
    // "Coupe face" rectangle: anchored on a face, it lives on that face's
    // plane, its sides along the face's frame (getFaceCutBasisWorld).
    const anchorNormal =
      isFaceCut && anchor?.faceNormal
        ? new Vector3(
            anchor.faceNormal.x,
            anchor.faceNormal.y,
            anchor.faceNormal.z
          )
        : null;
    const anchorPlane = anchorNormal
      ? new Plane().setFromNormalAndCoplanarPoint(
          anchorNormal,
          new Vector3(anchor.x, anchor.y, anchor.z)
        )
      : null;
    const anchorHost = anchor?.baseMapId
      ? ((baseMaps || []).find((b) => b.id === anchor.baseMapId) ?? null)
      : null;
    const raycaster = new Raycaster();
    const traitPoints = trait3DSegments.flatMap((seg) => [seg.a, seg.b]);

    // User axes of the gizmo frame (yaw applied): the axis locks, the
    // in-plane axes of the natural / locked planes and the colours + letters
    // of the helpers follow them. Built once per effect (3 Vector3).
    const userAxes = getUserAxesWorldDirections(yawDeg);
    const snapAxes = userAxes.map((a) => ({ key: a.key, dir: a.dir }));
    const axisKeyOf = (from, to) => getSegmentUserAxis(from, to, userAxes);
    // Arrow-key lock: the user axis the next point is forced on (null = the
    // regular snap cascade).
    const lockedAxis = axisLock
      ? (snapAxes.find((a) => a.key === axisLock) ?? null)
      : null;
    const camForward = new Vector3();
    const getCamForward = () => camera.getWorldDirection(camForward);

    // World normal of the surface a drawn vertex sits on: the face it was
    // placed on, else its base map plane. Null for a free vertex.
    const supportNormalCache = new Map();
    function getSupportNormal(vertex) {
      if (!vertex) return null;
      if (vertex.faceNormal) {
        const n = vertex.faceNormal;
        return new Vector3(n.x, n.y, n.z);
      }
      if (!vertex.baseMapId) return null;
      if (!supportNormalCache.has(vertex.baseMapId)) {
        const baseMap = (baseMaps || []).find((b) => b.id === vertex.baseMapId);
        supportNormalCache.set(
          vertex.baseMapId,
          baseMap ? getBaseMapWorldNormal(baseMap) : null
        );
      }
      return supportNormalCache.get(vertex.baseMapId);
    }

    // A polygon with 3+ points (or a line with « Points coplanaires » on):
    // its plane, the next points are locked on it (a face is planar). Not
    // for "Coupe face" (bound to its face already) nor for rectangles.
    const discSupportNormal = discCenter
      ? (getSupportNormal(discCenter) ??
        (isCircleRadiusDraft
          ? getSupportNormal({
              baseMapId: preferredBaseMapId ?? baseMaps?.[0]?.id ?? null,
            })
          : null))
      : null;
    const draftPlane = discCenter
      ? discSupportNormal
        ? {
            point: new Vector3(discCenter.x, discCenter.y, discCenter.z),
            normal: discSupportNormal,
          }
        : null
      : isPlaneLockedDraft && !isFaceCut && behavior !== "RECTANGLE"
        ? computeDraftPlane(inProgressPolyline)
        : null;
    const draftThreePlane = draftPlane
      ? new Plane().setFromNormalAndCoplanarPoint(
          draftPlane.normal,
          draftPlane.point
        )
      : null;

    // "Coupe face" launched on a selected face: the drawing is bound to that
    // face (resolveFaceCutLockedFace) — re-resolved on every move, the
    // displayed object may be rebuilt meanwhile.
    const canLockFace = isFaceCut;
    let faceLock = null;

    // "Coupe face" rectangle: the face's frame (getFaceCutBasisWorld) and
    // the typed X / Y dimensions, as the click commits them.
    const faceCutBasis =
      isFaceCut && anchorNormal
        ? getFaceCutBasisWorld(
            anchorNormal,
            anchor,
            editor.sceneManager?.imagesManager?.getGroup?.(anchor.baseMapId) ??
              null,
            userAxes
          )
        : null;

    // Plane of a template / "Dessin" rectangle for the current view: the
    // natural plane through its anchor (pickNaturalPlane). The anchor's base
    // map plane when that is the natural one (bounded raycast) — its image
    // frame, as in 2D, while the user axes run along the image edges, else
    // the user axes projected on the plan (the frame was rotated away from
    // the plan) — else a plane whose sides follow the user axes. Resolved on
    // every pointer move: the view may have turned since the anchor.
    // `plane` = the rectangle's plane through the anchor, in every shape.
    // { onBaseMap: true, host, plane, normal?, basis? }
    //   | { onBaseMap: false, normal, plane, basis }
    function resolveRectanglePlane() {
      if (!anchor || isFaceCut) return null;
      const natural = pickNaturalPlane(getCamForward(), {
        through: anchor,
        userAxes,
        supportNormal: getSupportNormal(anchor),
        // « Axe normal » of the drawing helper (N): a forced plane.
        normalAxis: store.getState().mapEditor.rectNormalAxis,
      });
      if (!natural) return null;
      const plane = new Plane().setFromNormalAndCoplanarPoint(
        natural.normal,
        new Vector3(anchor.x, anchor.y, anchor.z)
      );
      if (natural.isSupport && anchorHost && !anchor.faceNormal) {
        const planBasis = getUserAxesInPlane(natural.normal, userAxes);
        const hostGroup =
          editor.sceneManager?.imagesManager?.getGroup?.(anchorHost.id) ?? null;
        if (
          !planBasis ||
          !hostGroup ||
          isBasisAlongImageAxes(planBasis, hostGroup)
        ) {
          return { onBaseMap: true, host: anchorHost, plane };
        }
        return {
          onBaseMap: true,
          host: anchorHost,
          plane,
          normal: natural.normal,
          basis: planBasis,
        };
      }
      const basis = getUserAxesInPlane(natural.normal, userAxes);
      if (!basis) return null;
      return {
        onBaseMap: false,
        normal: natural.normal,
        plane,
        basis,
      };
    }
    let rectPlane = null;

    // Typed X / Y dimensions replace the cursor's (2D parity), whatever the
    // rectangle's host: a face frame ("Coupe face"), the anchor's base map
    // image frame, or the natural plane with the user axes for sides.
    function getRectangleCorners(position) {
      const { rectXBuffer, rectYBuffer } = store.getState().mapEditor;
      const forcedX = parseRectBuffer(rectXBuffer);
      const forcedY = parseRectBuffer(rectYBuffer);
      if (anchorNormal) {
        return computeRectangleCornersOnPlane(anchor, position, anchorNormal, {
          forcedDu: forcedX,
          forcedDv: forcedY,
          basis: faceCutBasis,
        });
      }
      if (rectPlane?.onBaseMap && !rectPlane.basis) {
        return computeRectangleCorners(anchor, position, rectPlane.host, {
          forcedDx: forcedX,
          forcedDy: forcedY,
        });
      }
      if (rectPlane) {
        return computeRectangleCornersOnPlane(
          anchor,
          position,
          rectPlane.normal,
          { forcedDu: forcedX, forcedDv: forcedY, basis: rectPlane.basis }
        );
      }
      return null;
    }

    // Letters of the rectangle sides (corners A→B, B→C): the user axis each
    // runs along, else a typing letter not taken by the other side.
    function getRectSideAxes(corners) {
      const keys = [
        axisKeyOf(corners[0], corners[1]),
        axisKeyOf(corners[1], corners[2]),
      ];
      return keys.map(
        (key, i) =>
          key ??
          [DEFAULT_RECT_SIDE_AXES[i], "X", "Y", "Z"].find(
            (letter) => letter !== keys[1 - i]
          )
      );
    }

    // Surfaces under the cursor, the nearest first: the base map planes,
    // the annotation faces (`withFaces`), the scan base maps (`withScan`).
    function intersectSurfaces(mNdc, { withFaces, withScan }) {
      const planHit = intersectBaseMapPlane(editor, mNdc, camera, {
        // Stacked unplaced base maps are coplanar at the origin — prefer
        // the one selected in 3D (else the 2D-selected main one) so the
        // drawing lands on the plan the user picked, not the first hit.
        preferredBaseMapId,
        // Cross arms, in-plane ortho lock and alignment along the user
        // axes of the gizmo frame.
        axes: snapAxes,
      });
      let best = planHit;
      let bestDistance = planHit
        ? camera.position.distanceTo(planHit.position)
        : Infinity;
      // An annotation face in front of the plan. A sheet lying on the plan
      // is coplanar with it: the face wins within the tolerance.
      if (withFaces) {
        const faceHit = intersectAnnotationFace(editor, mNdc, camera, {
          axes: userAxes,
        });
        if (faceHit && faceHit.distance <= bestDistance + 2e-3) {
          best = faceHit;
          bestDistance = faceHit.distance;
        }
      }
      // Line drawing: a scan base map in front takes the point (on its
      // surface).
      if (withScan) {
        const scanHit = intersectScene3d(editor, mNdc, camera);
        if (scanHit?.isPending) return scanHit;
        if (scanHit && scanHit.distance < bestDistance) {
          // Same target as a face / plan hit: the cross lies in the plane of
          // the triangle under the cursor. Its arms grow with the viewing
          // distance — a scan is looked at from much farther than a face.
          best = {
            ...buildFacePlaneHit(
              scanHit.position,
              scanHit.normal,
              { baseMapId: scanHit.baseMapId, distance: scanHit.distance },
              Math.max(0.5, scanHit.distance * 0.04)
            ),
            isFace: false,
            isScan: true,
          };
        }
      }
      return best;
    }

    // Plane under the cursor, in the shape computeSnapTarget expects.
    function intersectPlane(mNdc) {
      if (anchorPlane) {
        // Second corner of a "Coupe face" rectangle: the anchor's face plane.
        raycaster.setFromCamera(mNdc, camera);
        const hit = raycaster.ray.intersectPlane(anchorPlane, new Vector3());
        return hit
          ? buildFacePlaneHit(
              hit,
              anchorNormal,
              { nodeId: anchor.nodeId, baseMapId: anchor.baseMapId },
              undefined,
              userAxes
            )
          : null;
      }
      if (rectPlane) {
        // Second corner of a template / "Dessin" rectangle: its plane.
        if (rectPlane.onBaseMap) {
          return intersectBaseMapPlane(editor, mNdc, camera, {
            onlyBaseMapId: anchor.baseMapId,
            axes: snapAxes,
          });
        }
        raycaster.setFromCamera(mNdc, camera);
        const hit = raycaster.ray.intersectPlane(
          rectPlane.plane,
          new Vector3()
        );
        return hit
          ? buildUserAxesPlaneHit(hit, rectPlane.normal, userAxes, {
              baseMapId: anchor.baseMapId ?? null,
            })
          : null;
      }
      if (faceLock) {
        // Bound to the selected face: its plane, and only where the cursor
        // is on the face — no base map, other face or scan.
        const hit = intersectLockedFace(
          faceLock,
          mNdc,
          camera,
          editor.sceneManager
        );
        if (!hit?.inside) return null;
        return buildFacePlaneHit(
          hit.position,
          hit.normal,
          {
            nodeId: faceLock.annotationId,
            baseMapId: faceLock.baseMapId,
            distance: hit.distance,
          },
          undefined,
          userAxes
        );
      }
      const surface = intersectSurfaces(mNdc, {
        // The first point of any drawing lands on a plan or on a visible
        // face; the next ones on faces too for the template-less drawing
        // and the cote. Not the axis centre: a plan only.
        withFaces:
          !isAxisDraft &&
          (isMeshDraw || isDimensionDraw || inProgressPolyline.length === 0),
        // Not for rectangles (they live on a plane).
        withScan: canDrawOnScan && behavior !== "RECTANGLE",
      });
      if (!draftThreePlane) return surface;
      // Locked polygon plane: the surface under the cursor when it lies on
      // the plane (keeps its base map and image axes), else the plane itself.
      if (
        surface?.position &&
        !surface.isScan &&
        !surface.isPending &&
        Math.abs(draftThreePlane.distanceToPoint(surface.position)) <=
          DRAFT_PLANE_EPS_M
      ) {
        return surface;
      }
      raycaster.setFromCamera(mNdc, camera);
      const hit = raycaster.ray.intersectPlane(draftThreePlane, new Vector3());
      return hit
        ? buildUserAxesPlaneHit(hit, draftPlane.normal, userAxes, {
            baseMapId: inProgressPolyline[0]?.baseMapId ?? null,
          })
        : null;
    }

    // Nothing under the cursor: the natural plane of the drawing
    // (pickNaturalPlane) — through the first point for the 2nd and 3rd
    // points (the 3rd prefers a plane containing the 2nd), through the last
    // vertex after that (lines). The point inherits that vertex's base map.
    function intersectFallbackPlane(mNdc) {
      const count = inProgressPolyline.length;
      if (!count) return null;
      const through =
        count <= 2 ? inProgressPolyline[0] : inProgressPolyline[count - 1];
      const natural = pickNaturalPlane(getCamForward(), {
        through,
        userAxes,
        supportNormal: getSupportNormal(through),
        mustContain: count === 2 ? [inProgressPolyline[1]] : [],
      });
      if (!natural) return null;
      raycaster.setFromCamera(mNdc, camera);
      const plane = new Plane().setFromNormalAndCoplanarPoint(
        natural.normal,
        new Vector3(through.x, through.y, through.z)
      );
      const hit = raycaster.ray.intersectPlane(plane, new Vector3());
      return hit
        ? buildUserAxesPlaneHit(hit, natural.normal, userAxes, {
            baseMapId: through.baseMapId ?? null,
          })
        : null;
    }

    function toScreen(worldPos, rect) {
      const projected = worldPos.clone().project(camera);
      if (projected.z < -1 || projected.z > 1) return null;
      return {
        sx: ((projected.x + 1) / 2) * rect.width,
        sy: ((1 - projected.y) / 2) * rect.height,
      };
    }

    function updateSnapCircle(snap, rect, segmentAxis) {
      const circle = snapCircleRef.current;
      const square = snapSquareRef.current;
      if (!circle || !square) return;
      const screen = snap?.position ? toScreen(snap.position, rect) : null;
      if (!screen) {
        circle.style.display = "none";
        square.style.display = "none";
        return;
      }
      // The midpoint of an edge reads as a square, any other snap as a circle.
      const [shown, hidden] = snap.isMidpoint
        ? [square, circle]
        : [circle, square];
      if (snap.isMidpoint) {
        square.setAttribute("x", screen.sx - SNAP_SQUARE_SIZE_PX / 2);
        square.setAttribute("y", screen.sy - SNAP_SQUARE_SIZE_PX / 2);
      } else {
        circle.setAttribute("cx", screen.sx);
        circle.setAttribute("cy", screen.sy);
      }
      shown.style.stroke = colorHex(colorForSnap(snap, segmentAxis));
      shown.style.display = "block";
      hidden.style.display = "none";
    }

    // Cross helper of a plane hit: the two dashed lines through the point,
    // along the user axes in the plane, ending on its borders (mirrors
    // MoveBaseMapOverlayThreed). A locked arm (in-plane ortho lock, or arm
    // running through an aligned vertex) is drawn solid — like the snapped
    // branch of the 2D cursor — in the colour of the user axis it runs
    // along, else in the lock color.
    function updateCross(snap, rect) {
      const show = Boolean(snap?.axisA && snap?.axisB);
      [
        [crossARef, snap?.axisA, "A"],
        [crossBRef, snap?.axisB, "B"],
      ].forEach(([ref, axis, key]) => {
        const el = ref.current;
        if (!el) return;
        const a = show ? toScreen(axis[0], rect) : null;
        const b = show ? toScreen(axis[1], rect) : null;
        if (!a || !b) {
          el.style.display = "none";
          return;
        }
        el.setAttribute("x1", a.sx);
        el.setAttribute("y1", a.sy);
        el.setAttribute("x2", b.sx);
        el.setAttribute("y2", b.sy);
        const locked = Boolean(snap.lockedAxes?.[key]);
        const armAxis = locked ? axisKeyOf(axis[0], axis[1]) : null;
        el.style.stroke = locked
          ? colorHex(armAxis ? COLOR_AXIS[armAxis] : COLOR_LOCK)
          : COLOR_CROSS;
        if (locked) el.removeAttribute("stroke-dasharray");
        else el.setAttribute("stroke-dasharray", "5 4");
        el.style.display = "block";
      });
    }

    // Vertices the cross is aligned with: a marker on each of them, plus a
    // dashed leader down to its footprint when it is off the hovered plane
    // (e.g. a wall-top vertex) — the locked arm runs through the footprint.
    function updateAlignMarkers(snap, rect) {
      const vertices = snap?.alignFrom ?? [];
      for (let i = 0; i < ALIGN_MARKERS_COUNT; i++) {
        const marker = alignMarkerRefs.current[i];
        const leader = alignLeaderRefs.current[i];
        const vertex = vertices[i];
        const at = vertex ? toScreen(vertex.position, rect) : null;
        if (marker) {
          if (at) {
            marker.setAttribute("cx", at.sx);
            marker.setAttribute("cy", at.sy);
          }
          marker.style.display = at ? "block" : "none";
        }
        if (!leader) continue;
        const isOffPlane =
          at &&
          vertex.position.distanceTo(vertex.footprint) > ALIGN_LEADER_EPS_M;
        const foot = isOffPlane ? toScreen(vertex.footprint, rect) : null;
        if (foot) {
          leader.setAttribute("x1", at.sx);
          leader.setAttribute("y1", at.sy);
          leader.setAttribute("x2", foot.sx);
          leader.setAttribute("y2", foot.sy);
        }
        leader.style.display = foot ? "block" : "none";
      }
    }

    function clearPreviewLine() {
      if (previewLineRef.current) {
        rootRef.current?.remove(previewLineRef.current);
        disposeObject(previewLineRef.current);
        previewLineRef.current = null;
      }
    }

    function updatePreviewLine(snap, segmentAxis) {
      const root = rootRef.current;
      if (!root) return;
      clearPreviewLine();
      const last = inProgressPolyline[inProgressPolyline.length - 1];
      const snapPos = snap?.position;
      if (!snapPos || !last) return;

      const mat = makeLineMaterial({
        color: colorForSnap(snap, segmentAxis),
        linewidth: LINEWIDTH_PREVIEW,
        dashed: true,
        dashSize: getDashSize(camera.position.distanceTo(snapPos)),
        resolution: getCanvasResolution(editor),
      });
      // Last point toggled to an arc point (T): the band is the arc through
      // the previous point, it and the cursor (2D parity, DrawingLayer).
      const prev = inProgressPolyline[inProgressPolyline.length - 2];
      const line =
        prev && typeOf(last) === "circle"
          ? buildConnectedPolyline(
              expandArcsInPath3d(
                [
                  { x: prev.x, y: prev.y, z: prev.z, type: prev.type },
                  { x: last.x, y: last.y, z: last.z, type: last.type },
                  { x: snapPos.x, y: snapPos.y, z: snapPos.z },
                ],
                ARC_PREVIEW_SAMPLES
              ),
              mat
            )
          : buildSegments(
              [{ a: { x: last.x, y: last.y, z: last.z }, b: snapPos }],
              mat
            );
      if (line) {
        line.renderOrder = 1002;
        root.add(line);
        previewLineRef.current = line;
      }
    }

    // Pending « Marches »: the band runs through the steps the click
    // places, from the last point to the cursor.
    function updateStepsPreviewLine(snap, stepPoints, segmentAxis) {
      const root = rootRef.current;
      if (!root) return;
      clearPreviewLine();
      const last = inProgressPolyline[inProgressPolyline.length - 1];
      const snapPos = snap?.position;
      if (!snapPos || !last) return;
      const mat = makeLineMaterial({
        color: colorForSnap(snap, segmentAxis),
        linewidth: LINEWIDTH_PREVIEW,
        dashed: true,
        dashSize: getDashSize(camera.position.distanceTo(snapPos)),
        resolution: getCanvasResolution(editor),
      });
      const line = buildConnectedPolyline(
        [
          { x: last.x, y: last.y, z: last.z },
          ...stepPoints,
          { x: snapPos.x, y: snapPos.y, z: snapPos.z },
        ],
        mat
      );
      if (line) {
        line.renderOrder = 1002;
        root.add(line);
        previewLineRef.current = line;
      }
    }

    function clearStripPreview() {
      if (stripPreviewRef.current) {
        rootRef.current?.remove(stripPreviewRef.current);
        disposeObject(stripPreviewRef.current);
        stripPreviewRef.current = null;
      }
    }

    // Band of the STRIP draft along the path: the placed points, the steps
    // pending and the cursor (`tail`, [] when the cursor left the canvas).
    // Built like the committed band (buildStripPreviewRails): offset in the
    // plan of the base map that will host it, each station at its altitude.
    function updateStripPreview(tail) {
      const root = rootRef.current;
      if (!root) return;
      clearStripPreview();
      const draft = store.getState().annotations.newAnnotation;
      if (!isStripDraftFor3d(draft, enabledDrawingMode)) return;
      const path = [...inProgressPolyline, ...tail];
      if (path.length < 2) return;
      const host = resolveHostBaseMap({
        vertices: path,
        baseMaps: filterBaseMapsShownIn3d(editor, baseMaps),
        preferredBaseMapId,
      });
      const imageSize = host?.getImageSize?.() ?? host?.image?.imageSize;
      const meterByPx = host?.getMeterByPx?.() ?? host?.meterByPx;
      if (!imageSize?.width || !imageSize?.height || !meterByPx) return;

      const points = [];
      for (const v of expandArcsInPath3d(path, ARC_PREVIEW_SAMPLES)) {
        const p = worldToBaseMapNormalized(v, host);
        if (!p) return;
        points.push({
          x: p.x * imageSize.width,
          y: p.y * imageSize.height,
          offset: p.offset,
        });
      }
      const rails = buildStripPreviewRails({
        points,
        distancePx: getStripDistancePx(draft, meterByPx),
      });
      if (!rails) return;

      // Inverse of worldToBaseMapNormalized (pixel → base map local → world).
      const transform = getBaseMapTransform(host);
      const toWorld = (p) =>
        baseMapLocalToWorld(
          {
            x: (p.x - imageSize.width / 2) * meterByPx,
            y: -(p.y - imageSize.height / 2) * meterByPx,
            z: p.offset,
          },
          transform
        );
      const a = rails.railA.map(toWorld);
      const b = rails.railB.map(toWorld);

      const positions = [];
      const indices = [];
      for (let i = 0; i < a.length; i++) {
        positions.push(a[i].x, a[i].y, a[i].z, b[i].x, b[i].y, b[i].z);
        if (i === a.length - 1) break;
        indices.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        "position",
        new Float32BufferAttribute(positions, 3)
      );
      geometry.setIndex(indices);
      const color = getAnnotationColor(draft) ?? COLOR_IN_PROGRESS;
      const fill = new Mesh(
        geometry,
        new MeshBasicMaterial({
          color,
          transparent: true,
          opacity: STRIP_PREVIEW_OPACITY,
          side: DoubleSide,
          depthTest: false,
          depthWrite: false,
        })
      );
      fill.renderOrder = 997;

      const group = new Group();
      group.add(fill);
      // Far edge and both ends (the drawn edge is the in-progress line).
      const outline = buildConnectedPolyline(
        [a[0], ...b, a[a.length - 1]],
        makeLineMaterial({
          color,
          linewidth: LINEWIDTH_PREVIEW,
          resolution: getCanvasResolution(editor),
        })
      );
      if (outline) {
        outline.renderOrder = 998;
        group.add(outline);
      }
      root.add(group);
      stripPreviewRef.current = group;
    }

    function hideRectDimBadges() {
      rectDimBadgeRefs.current.forEach((b) => b?.hide());
    }

    // Side lengths (metres) of the two sides adjacent to the corner under
    // the cursor, as badges at their midpoint pushed outside the rectangle
    // (away from its screen centre). Corners come in A, B, C, D order with
    // A→B along the first axis: sides AB / CD are the "x" buffer, BC / DA
    // the "y" buffer. Each badge shows the letter of its side (`sideAxes`,
    // the typing key) in the colour of the user axis it runs along. Mirrors
    // the 2D InteractionLayer.handleRectanglePreview.
    function updateRectDimBadges(corners, cursorPos, rect, sideAxes) {
      if (!corners || corners.length !== 4) {
        hideRectDimBadges();
        return;
      }
      const { rectXBuffer, rectYBuffer, rectCurrentAxis } =
        store.getState().mapEditor;
      const buffers = { x: rectXBuffer, y: rectYBuffer };
      let nearest = 0;
      let nearestDist = Infinity;
      corners.forEach((c, i) => {
        const d = c.distanceToSquared(cursorPos);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = i;
        }
      });
      const prevIdx = (nearest + 3) % 4;
      const centerWorld = corners[0]
        .clone()
        .add(corners[2])
        .multiplyScalar(0.5);
      const center = toScreen(centerWorld, rect);
      // [start corner index of the side, start corner, end corner]
      [
        [prevIdx, corners[prevIdx], corners[nearest]],
        [nearest, corners[nearest], corners[(nearest + 1) % 4]],
      ].forEach(([startIdx, p, q], i) => {
        const badge = rectDimBadgeRefs.current[i];
        if (!badge) return;
        const mid = toScreen(p.clone().add(q).multiplyScalar(0.5), rect);
        if (!mid || !center) {
          badge.hide();
          return;
        }
        const sideIndex = startIdx % 2 === 0 ? 0 : 1;
        const axis = sideIndex === 0 ? "x" : "y";
        const sideAxis = axisKeyOf(p, q);
        const ox = mid.sx - center.sx;
        const oy = mid.sy - center.sy;
        const od = Math.hypot(ox, oy) || 1;
        const { value, unit } = formatSegmentLengthDisplay({
          meters: p.distanceTo(q),
          meterByPx: 1,
        });
        const buffer = buffers[axis] || "";
        const label = sideAxes[sideIndex];
        badge.update({
          x: mid.sx + (ox / od) * RECT_DIM_BADGE_OFFSET_PX,
          y: mid.sy + (oy / od) * RECT_DIM_BADGE_OFFSET_PX,
          text: buffer
            ? `${label} ${buffer} ${unit}`
            : `${label} ${value} ${unit}`,
          locked: buffer.length > 0,
          active: rectCurrentAxis === axis,
          anchor: "center",
          color: sideAxis ? AXIS_COLORS[sideAxis] : undefined,
        });
      });
    }

    // The previewed corners and side letters are published
    // (rectangleFrameStore + mapEditor.rectSideAxes): the click commits
    // exactly them, the X / Y / Z keys and the bottom bar follow the letters.
    function publishRectangleFrame(corners) {
      const sideAxes = corners
        ? getRectSideAxes(corners)
        : (rectSideAxesRef.current ?? DEFAULT_RECT_SIDE_AXES);
      setRectangleFrame({
        corners: corners ?? null,
        sideAxes,
        onBaseMap: Boolean(rectPlane?.onBaseMap),
      });
      if (rectSideAxesRef.current?.join() !== sideAxes.join()) {
        rectSideAxesRef.current = sideAxes;
        dispatch(setRectSideAxes(sideAxes));
      }
      return sideAxes;
    }

    // DISC: the dashed radius from the centre to the cursor, then the circle
    // through the cursor in the centre's plane (the draft plane; a free
    // centre without support falls back on the horizontal through it).
    function updateCirclePreview(snap, segmentAxis) {
      const root = rootRef.current;
      if (!root) return;
      clearPreviewLine();
      const snapPos = snap?.position;
      if (!snapPos || !discCenter) return;
      const c = new Vector3(discCenter.x, discCenter.y, discCenter.z);
      const v = snapPos.clone().sub(c);
      const r = v.length();
      if (r < 1e-4) return;
      const n = (draftPlane?.normal ?? new Vector3(0, 1, 0))
        .clone()
        .normalize();
      const u = v.clone().addScaledVector(n, -v.dot(n));
      if (u.length() < 1e-6) return;
      u.normalize();
      const w = new Vector3().crossVectors(n, u).normalize();
      const CIRCLE_SEGMENTS = 64;
      const points = [{ x: c.x, y: c.y, z: c.z }];
      for (let i = 0; i <= CIRCLE_SEGMENTS; i++) {
        const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
        const p = c
          .clone()
          .addScaledVector(u, r * Math.cos(a))
          .addScaledVector(w, r * Math.sin(a));
        points.push({ x: p.x, y: p.y, z: p.z });
      }
      const mat = makeLineMaterial({
        color: colorForSnap(snap, segmentAxis),
        linewidth: LINEWIDTH_PREVIEW,
        dashed: true,
        dashSize: getDashSize(camera.position.distanceTo(snapPos)),
        resolution: getCanvasResolution(editor),
      });
      const line = buildConnectedPolyline(points, mat);
      if (line) {
        line.renderOrder = 1002;
        root.add(line);
        previewLineRef.current = line;
      }
    }

    function updateRectanglePreview(snap, rect) {
      const root = rootRef.current;
      if (!root) return;
      clearPreviewLine();
      if (!snap?.position || !anchor) {
        hideRectDimBadges();
        return;
      }
      const corners = getRectangleCorners(snap.position);
      const sideAxes = publishRectangleFrame(corners);
      updateRectDimBadges(corners, snap.position, rect, sideAxes);
      if (!corners) return;
      const mat = makeLineMaterial({
        color: colorForSnap(snap),
        linewidth: LINEWIDTH_PREVIEW,
        dashed: true,
        resolution: getCanvasResolution(editor),
      });
      const line = buildConnectedPolyline([...corners, corners[0]], mat);
      if (line) {
        line.renderOrder = 1002;
        root.add(line);
        previewLineRef.current = line;
      }
    }

    // The snap and the last vertex must sit on the same host for the typed
    // length to keep the point on it: same base map plane, same face
    // (normal), or the locked "Coupe face" face. A snap with no host
    // information (vertex of another object, FREE / world axis) is allowed —
    // refusing would make the lock flicker as the cursor crosses vertices.
    function sharesHost(snap, last) {
      if (faceLock) return true;
      if (snap.baseMapId && last.baseMapId) {
        return snap.baseMapId === last.baseMapId;
      }
      if (snap.faceNormal && last.faceNormal) {
        const a = snap.faceNormal;
        const b = last.faceNormal;
        return a.x * b.x + a.y * b.y + a.z * b.z > 0.999;
      }
      return true;
    }

    // Typed length (mapEditor.constraintBuffer): the snap only gives the
    // direction from the last vertex, the typed value gives the distance
    // (2D parity: applyFixedLengthConstraint). Never on a scan (not a
    // plane). The point no longer sits on the snapped vertex / edge, so its
    // identity and alignment helpers are dropped: it is an independent
    // point, drawn with the plane colour. Null when the lock does not apply.
    function constrainSnapToLength(snap, last, lengthM) {
      if (!snap?.position || snap.kind === "SCAN" || snap.isScan) return null;
      if (!sharesHost(snap, last)) return null;
      const position = applyFixedLengthConstraint3d({
        last,
        candidate: snap.position,
        lengthM,
      });
      const kind =
        snap.kind === "VERTEX" || snap.kind === "EDGE" || snap.kind === "GRID"
          ? "PLANE"
          : snap.kind;
      const next = { ...snap, position, kind, lengthLocked: true };
      delete next.meshKey;
      delete next.axisA;
      delete next.axisB;
      delete next.alignFrom;
      delete next.isMidpoint;
      return next;
    }

    // Live length of the segment being drawn: the badge next to the cursor
    // and the bottom bar (segmentLengthPxRef). Locked: the badge shows the
    // raw typed buffer like the bottom bar, so "2." stays readable. A
    // segment running along a user axis is prefixed with its letter and
    // takes its colour ("Z 2.500 m"); else plain, black.
    function updateLengthBadge(snap, last, e, rect, locked, segmentAxis) {
      const badge = badgeRef.current;
      if (
        !last ||
        !snap?.position ||
        !(SEGMENT_DRAWING_MODES.includes(enabledDrawingMode) || discCenter)
      ) {
        segmentLengthPxRef.current = 0;
        badge?.hide();
        return;
      }
      const meters = new Vector3(last.x, last.y, last.z).distanceTo(
        snap.position
      );
      const hasScale = Number.isFinite(meterByPx) && meterByPx > 0;
      segmentLengthPxRef.current = hasScale ? meters / meterByPx : 0;
      if (!badge) return;
      // The scene is in metres whatever the main base map's scale.
      const { value, unit } = formatSegmentLengthDisplay({
        meters,
        meterByPx: 1,
      });
      const prefix = segmentAxis ? `${segmentAxis} ` : "";
      const text = locked
        ? `${prefix}${store.getState().mapEditor.constraintBuffer} ${unit}`
        : `${prefix}${value} ${unit}`;
      badge.update({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        text,
        locked,
        color: segmentAxis ? AXIS_COLORS[segmentAxis] : undefined,
      });
    }

    // Arrow-key axis lock: the target on the locked axis through the last
    // vertex `origin`. By default the point of the axis closest to the
    // cursor ray (computeAxisLockSnap, no threshold). When the cursor snaps
    // an existing vertex (the usual screen-proximity vertex snap: mesh
    // index, or a point of the drawing in progress), the target is instead
    // where the plane orthogonal to the axis through that vertex crosses
    // the axis — the vertex is reported as `alignFrom` (marker + leader to
    // the target). Null (no target) when the cursor ray runs along the axis
    // and nothing is snapped.
    // `dir` is the direction followed: the user axis, or for a "Coupe face"
    // path that axis rabatted into the face's plane (getFaceCutLockDir) —
    // the point then keeps the face's host (nodeId / faceNormal of the last
    // vertex, which the cut service and the typed length rely on) and, on a
    // selected face, is no target once off that face.
    function forcedAxisSnapAt(origin, canvasSize, dir) {
      const originVec = new Vector3(origin.x, origin.y, origin.z);
      const axisSnap = {
        kind: `AXIS_${lockedAxis.key}`,
        axis: lockedAxis.key,
        isForcedAxis: true,
        ...(isFaceCut
          ? {
              ...(origin.nodeId ? { nodeId: origin.nodeId } : {}),
              ...(origin.baseMapId ? { baseMapId: origin.baseMapId } : {}),
              ...(origin.faceNormal
                ? {
                    faceNormal: new Vector3(
                      origin.faceNormal.x,
                      origin.faceNormal.y,
                      origin.faceNormal.z
                    ),
                  }
                : {}),
            }
          : {}),
      };
      const onLockedFace = (position) =>
        !faceLock ||
        isPointInsideFace(position, {
          point: faceLock.planeWorld.point,
          normal: faceLock.planeWorld.normal,
          loops: faceLock.loopsWorld,
        });
      const meshVertex = findNearestSnap(ndc, camera, canvasSize)?.position;
      // The origin itself (the last vertex may sit on an indexed vertex) is
      // no target: the point would stick there.
      const snappedVertex =
        meshVertex && meshVertex.distanceToSquared(originVec) >= 1e-12
          ? meshVertex
          : nearestInProgressPoint(originVec, canvasSize);
      if (snappedVertex) {
        const t = snappedVertex.clone().sub(originVec).dot(dir);
        const position = originVec.clone().addScaledVector(dir, t);
        if (!onLockedFace(position)) return null;
        return {
          ...axisSnap,
          position,
          alignFrom: [{ position: snappedVertex, footprint: position }],
        };
      }
      const free = computeAxisLockSnap({
        mouseNdc: ndc,
        camera,
        canvasSize,
        origin: originVec,
        axes: [{ key: lockedAxis.key, dir }],
      });
      if (!free || !onLockedFace(free.position)) return null;
      return { ...axisSnap, position: free.position };
    }

    // Direction the arrow-key lock follows from the last vertex: the user
    // axis, rabatted into the face's plane for a "Coupe face" path (the
    // selected face, else the face `last` was placed on) so the point stays
    // on the face. Null when the axis is perpendicular to that face (the key
    // handler refuses such a lock already) or without a lock.
    function getFaceCutLockDir(last) {
      if (!lockedAxis) return null;
      const normal = isFaceCut
        ? (faceLock?.planeWorld?.normal ?? getSupportNormal(last))
        : null;
      return projectAxisDirInPlane(lockedAxis.dir, normal);
    }

    // Point of the drawing in progress (and the ends of the traits already
    // drawn) under the cursor, the last vertex excluded — the mesh index
    // does not hold them until the path is committed.
    function nearestInProgressPoint(originVec, canvasSize) {
      let best = null;
      let bestDistance = VERTEX_SNAP_THRESHOLD_PX;
      const candidates = isMeshDraw
        ? [...traitPoints, ...inProgressPolyline]
        : inProgressPolyline;
      for (const p of candidates) {
        const v = new Vector3(p.x, p.y, p.z);
        if (v.distanceToSquared(originVec) < 1e-12) continue;
        const { distance, behind } = ndcDistance(v, ndc, camera, canvasSize);
        if (behind || distance >= bestDistance) continue;
        bestDistance = distance;
        best = v;
      }
      return best;
    }

    function onPointerMove(e) {
      const rect = dom.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const canvasSize = { width: rect.width, height: rect.height };
      lastClientRef.current = { clientX: e.clientX, clientY: e.clientY };
      faceLock = canLockFace
        ? resolveFaceCutLockedFace(store.getState(), editor)
        : null;
      rectPlane = resolveRectanglePlane();
      const lockedPlane = faceLock?.planeWorld ?? draftPlane ?? null;
      // Arrow-key axis lock (forcedAxisSnapAt): the target stays on the
      // locked axis through the last vertex, whatever is under the cursor —
      // the whole cascade (edges, planes, faces, locked plane) is bypassed;
      // the explicit lock wins over the polygon's plane too. Only a snapped
      // vertex still counts, through its orthogonal plane. A "Coupe face"
      // path follows the axis rabatted into its face (getFaceCutLockDir).
      const lastVertex = inProgressPolyline[inProgressPolyline.length - 1];
      const lockDir =
        lockedAxis && !anchor && lastVertex
          ? getFaceCutLockDir(lastVertex)
          : null;
      const lockOrigin = lockDir ? lastVertex : null;
      const rawSnap = lockOrigin
        ? forcedAxisSnapAt(lockOrigin, canvasSize, lockDir)
        : computeSnapTarget({
            mouseNdc: ndc,
            camera,
            canvasSize,
            // While a rectangle anchor is set, the lastVertex-anchored modes
            // (AXIS / FREE / ortho) and the snap back onto the anchor itself are
            // meaningless — the second corner lives on the anchor's plan.
            lastVertex: anchor
              ? undefined
              : inProgressPolyline[inProgressPolyline.length - 1],
            // Template-less drawing / face cut: the ends of the traits already
            // drawn are snap targets too.
            inProgressPolyline: anchor
              ? []
              : isMeshDraw
                ? [...traitPoints, ...inProgressPolyline]
                : inProgressPolyline,
            // A cote measures on the section first: the cut contour of the
            // clipping plane (sectionContourSnapStore, empty without a cut)
            // takes priority over the full mesh — vertices and edges.
            // The cut lines (cutLineSnapStore — fat lines, absent from the
            // mesh index) then compete with the mesh: the closest wins.
            findNearestVertex: (mNdc, cam, sz, options) =>
              (isDimensionDraw
                ? findNearestVertexSnapInAdjacency(
                    getSectionContourAdjacency(),
                    mNdc,
                    cam,
                    sz
                  )
                : null) ??
              closestSnap(
                isDimensionDraw
                  ? findNearestVertexSnapInAdjacency(
                      getCutLineSnapAdjacency(),
                      mNdc,
                      cam,
                      sz,
                      undefined,
                      options
                    )
                  : null,
                findNearestSnap(mNdc, cam, sz, undefined, options),
                mNdc,
                cam,
                sz
              ),
            findNearestEdge: (mNdc, cam, sz, options) =>
              (isDimensionDraw
                ? findNearestEdgeSnap(
                    getSectionContourAdjacency(),
                    mNdc,
                    cam,
                    sz,
                    undefined,
                    options
                  )
                : null) ??
              closestSnap(
                isDimensionDraw
                  ? findNearestEdgeSnap(
                      getCutLineSnapAdjacency(),
                      mNdc,
                      cam,
                      sz,
                      undefined,
                      options
                    )
                  : null,
                findNearestEdgeSnap(
                  getMeshAdjacency(),
                  mNdc,
                  cam,
                  sz,
                  undefined,
                  options
                ),
                mNdc,
                cam,
                sz
              ),
            intersectPlane,
            alignAdjacency: getMeshAdjacency(),
            attachFaceToPointSnaps:
              (isMeshDraw ||
                isDimensionDraw ||
                inProgressPolyline.length === 0) &&
              !anchor,
            lockedPlane,
            axes: snapAxes,
            // Off every surface: the natural plane (not while bound to a plane
            // nor for a rectangle's second corner, which has its own plane).
            intersectFallbackPlane:
              anchor || lockedPlane ? null : intersectFallbackPlane,
            // Nodes of the ground grid (null while the « Grille » command is
            // off). A rectangle's second corner lives on the anchor's plane:
            // only the nodes lying on that plane are targets (never projected
            // onto it), flagged `isOnDrawingPlane` for computeSnapTarget.
            findGridNode: (mNdc, cam, sz) => {
              const node =
                editor.sceneManager?.groundGridManager?.findSnap(
                  mNdc,
                  cam,
                  sz
                ) ?? null;
              if (!anchor || !node?.position) return node;
              const plane = anchorPlane ?? rectPlane?.plane ?? null;
              if (
                !plane ||
                Math.abs(plane.distanceToPoint(node.position)) >
                  GRID_PLANE_EPS_M
              ) {
                return null;
              }
              return { ...node, isOnDrawingPlane: true };
            },
          });
      // Typed length: the rubber band (and the click, through lastSnap) is
      // rescaled from the last vertex. A ";" series spans its total — the
      // click then splits it into its segments (expandSeriesVertices). Not
      // for rectangles (second corner).
      const last = anchor
        ? null
        : inProgressPolyline[inProgressPolyline.length - 1];
      const lockedLength = last
        ? (parseConstraintLengths(store.getState().mapEditor.constraintBuffer)
            ?.total ?? null)
        : null;
      const constrained = lockedLength
        ? constrainSnapToLength(rawSnap, last, lockedLength)
        : null;
      const snap = constrained ?? rawSnap;
      // User axis the segment being drawn runs along, whatever the snap.
      const segmentAxis =
        last && snap?.position ? axisKeyOf(last, snap.position) : null;
      setLastSnap(snap);
      updateSnapCircle(snap, rect, segmentAxis);
      updateCross(snap, rect);
      updateAlignMarkers(snap, rect);
      // Pending `*N`: the click appends the repeated vertices, not the
      // cursor — no rubber band, the badge shows the count.
      const repeatCount =
        last && PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode)
          ? parsePatternRepeatCount(
              store.getState().mapEditor.patternRepeatBuffer
            )
          : 0;
      // Pending « Marches »: the steps between the last vertex and the
      // cursor ([] when none fits: aligned segment, other tools).
      const stepsCount =
        last &&
        snap?.position &&
        !repeatCount &&
        PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode)
          ? parseStepsCount(store.getState().mapEditor.stepsBuffer)
          : 0;
      const stepPoints = stepsCount
        ? getStepPoints3d(
            last,
            snap.position,
            stepsCount,
            userAxes.find((a) => a.key === "Y")?.dir
          )
        : [];
      if (anchor) {
        updateRectanglePreview(snap, rect);
      } else {
        hideRectDimBadges();
        if (discCenter) updateCirclePreview(snap, segmentAxis);
        else if (repeatCount) clearPreviewLine();
        else if (stepPoints.length > 0)
          updateStepsPreviewLine(snap, stepPoints, segmentAxis);
        else updatePreviewLine(snap, segmentAxis);
      }
      // Band of a STRIP draft: up to the cursor — a pending `*N` appends
      // nothing at the cursor.
      updateStripPreview(
        anchor || discCenter || repeatCount || !snap?.position
          ? []
          : [
              ...stepPoints,
              { x: snap.position.x, y: snap.position.y, z: snap.position.z },
            ]
      );
      updateLengthBadge(snap, last, e, rect, Boolean(constrained), segmentAxis);
      if (repeatCount && badgeRef.current) {
        badgeRef.current.update({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          text: `×${repeatCount}`,
          locked: true,
        });
      }
      editor.sceneManager.renderScene?.();
    }

    function onPointerLeave() {
      setLastSnap(null);
      lastClientRef.current = null;
      segmentLengthPxRef.current = 0;
      badgeRef.current?.hide();
      hideRectDimBadges();
      if (snapCircleRef.current) snapCircleRef.current.style.display = "none";
      if (snapSquareRef.current) snapSquareRef.current.style.display = "none";
      if (crossARef.current) crossARef.current.style.display = "none";
      if (crossBRef.current) crossBRef.current.style.display = "none";
      [...alignMarkerRefs.current, ...alignLeaderRefs.current].forEach((el) => {
        if (el) el.style.display = "none";
      });
      clearPreviewLine();
      // The band of the placed points stays.
      updateStripPreview([]);
      editor.sceneManager.renderScene?.();
    }

    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerleave", onPointerLeave);
    rerunRef.current = () => {
      if (lastClientRef.current) onPointerMove(lastClientRef.current);
    };
    return () => {
      rerunRef.current = null;
      // Rebuilt by the next hover (rerun below) — never left behind by a
      // commit, a tool switch or the end of the draw.
      clearStripPreview();
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [
    active,
    findNearestSnap,
    inProgressPolyline,
    trait3DSegments,
    enabledDrawingMode,
    baseMaps,
    preferredBaseMapId,
    isMeshDraw,
    isCoteDraw,
    isRulerDraw,
    canDrawOnScan,
    rectDimsKey,
    store,
    dispatch,
    meterByPx,
    yawDeg,
    axisLock,
    isPlaneLockedDraft,
    isCenterRadiusDraft,
    isCircleRadiusDraft,
    isAxisDraft,
  ]);

  // Typed length changed (digit / Backspace / consumed by a click), the
  // arrow-key axis lock set / released, or a rectangle key pressed (side
  // targeted with X / Y / Z, typed dimension, normal axis cycled with N):
  // re-run the hover from the last pointer position so the rubber band, the
  // rectangle and the badges follow the key without a mouse move. Declared after the pointer-move effect: on a
  // click, pushDrawingVertex + clearConstraintBuffer are batched, the effect
  // above re-closes over the new vertex first, then this one redraws the
  // free preview from it.
  useEffect(() => {
    rerunRef.current?.();
  }, [constraintBuffer, patternRepeatBuffer, stepsBuffer, axisLock, rectDimsKey]);

  // Band of a STRIP draft: redrawn from the last pointer position when a
  // point is placed or its side / width / colour changes (S, toolbar) — the
  // pointer-move effect dropped it when it re-closed over the new state.
  useEffect(() => {
    if (!active) return;
    if (stripPreviewKey) rerunRef.current?.();
    getActiveThreedEditor()?.sceneManager?.renderScene?.();
  }, [stripPreviewKey, inProgressPolyline, active]);

  if (!active) return null;
  return (
    <>
      <svg
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          zIndex: 5,
        }}
      >
        <line
          ref={crossARef}
          stroke={COLOR_CROSS}
          strokeWidth="1"
          strokeDasharray="5 4"
          style={{ display: "none" }}
        />
        <line
          ref={crossBRef}
          stroke={COLOR_CROSS}
          strokeWidth="1"
          strokeDasharray="5 4"
          style={{ display: "none" }}
        />
        {Array.from({ length: ALIGN_MARKERS_COUNT }).map((_, i) => (
          <line
            key={`leader-${i}`}
            ref={(el) => (alignLeaderRefs.current[i] = el)}
            stroke={colorHex(COLOR_LOCK)}
            strokeWidth="1"
            strokeDasharray="5 4"
            style={{ display: "none" }}
          />
        ))}
        {Array.from({ length: ALIGN_MARKERS_COUNT }).map((_, i) => (
          <circle
            key={`marker-${i}`}
            ref={(el) => (alignMarkerRefs.current[i] = el)}
            r={SNAP_CIRCLE_RADIUS_PX}
            stroke={colorHex(COLOR_LOCK)}
            strokeWidth="1"
            fill={ALIGN_MARKER_FILL}
            style={{ display: "none" }}
          />
        ))}
        <circle
          ref={snapCircleRef}
          r={SNAP_CIRCLE_RADIUS_PX}
          strokeWidth={SNAP_CIRCLE_STROKE_PX}
          fill="none"
          style={{ display: "none" }}
        />
        <rect
          ref={snapSquareRef}
          width={SNAP_SQUARE_SIZE_PX}
          height={SNAP_SQUARE_SIZE_PX}
          strokeWidth={SNAP_CIRCLE_STROKE_PX}
          fill="none"
          style={{ display: "none" }}
        />
      </svg>
      {/* Length of the segment being drawn, next to the cursor (imperative,
        see updateLengthBadge) */}
      <DrawingLengthBadge ref={badgeRef} />
      {/* Rectangle preview: X / Y side lengths (see updateRectDimBadges) */}
      {[0, 1].map((i) => (
        <DrawingLengthBadge
          key={`rect-dim-${i}`}
          ref={(el) => (rectDimBadgeRefs.current[i] = el)}
        />
      ))}
    </>
  );
}
