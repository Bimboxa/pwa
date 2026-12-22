import { useEffect, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Vector3 } from "three";

import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setToaster } from "Features/layout/layoutSlice";
import commitDrawnRevolutionAxisService from "Features/revolutionAxes/services/commitDrawnRevolutionAxisService";
import commitDrawnBaseMapLinkService from "Features/baseMapLinks/services/commitDrawnBaseMapLinkService";
import { isBaseMapLinkDraftFor3d } from "Features/baseMapLinks/utils/baseMapLinkDrawThreedSelectors";
import {
  appendToConstraintBuffer,
  appendToPatternRepeatBuffer,
  appendToRectXBuffer,
  appendToRectYBuffer,
  clearConstraintBuffer,
  clearPatternRepeatBuffer,
  clearRectDims,
  clearStepsBuffer,
  deleteLastConstraintBuffer,
  deleteLastPatternRepeatBuffer,
  deleteLastRectXBuffer,
  deleteLastRectYBuffer,
  requestStepsFocus,
  setEnabledDrawingMode,
  setRectCurrentAxis,
  cycleRectNormalAxis,
  setRectHasFirstPoint,
  setRectXBuffer,
  setRectYBuffer,
  toggleRectXBufferSign,
  toggleRectYBufferSign,
} from "Features/mapEditor/mapEditorSlice";
import { getActiveThreedEditor } from "Features/threedEditor/services/threedEditorRegistry";
import {
  appendDrawingVertices,
  bumpSnapIndexEpoch,
  cancelInProgressPolyline,
  flushInProgressAsTrait3D,
  pushDrawingVertex,
  setCutLineDrawAxis,
  setCutPlaneAngleAxis,
  setCutPlaneBuffer,
  setCutLineDrawOffset,
  setDrawingAxisLock,
  toggleCutLineDrawSide,
  toggleFaceCutSide,
  toggleLastDrawingVertexType,
} from "Features/threedEditor/threedEditorSlice";
import { getCutLineAxisHover } from "Features/threedCutLines/services/cutLineAxisStore";
import computeCutPlaneCandidatesService, {
  setCutPlaneBufferService,
} from "Features/threedCutLines/services/computeCutPlaneCandidatesService";
import computeCutAngleCandidatesService, {
  getCutAngleAxisWorld,
  recomputeCutPlanePendingService,
} from "Features/threedCutLines/services/computeCutAngleCandidatesService";
import createCutPlaneLinesService from "Features/threedCutLines/services/createCutPlaneLinesService";
import {
  clearCutPlanePending,
  getCutAngleRef,
  getCutPlanePending,
  setCutAngleRef,
} from "Features/threedCutLines/services/cutPlaneStore";
import { appendToCutPlaneBuffer } from "Features/threedCutLines/utils/cutPlaneBuffer";
import { getCutAngleRadial } from "Features/threedCutLines/utils/getCutAngleStations";

import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import useUpdateAnnotation from "Features/annotations/hooks/useUpdateAnnotation";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";

import useDrawingPreferredBaseMapId from "./useDrawingPreferredBaseMapId";
import pickOrbitPointForDrawnVertices from "Features/threedDrawing/utils/pickOrbitPointForDrawnVertices";

import {
  adaptiveArcSamples,
  typeOf,
} from "Features/geometry/utils/arcSampling";
import { getDrawingToolByKey } from "Features/mapEditor/constants/drawingTools";
import parseConstraintLengths from "Features/mapEditor/utils/parseConstraintLengths";
import parseRectBuffer from "Features/mapEditor/utils/parseRectBuffer";
import {
  getPatternSegmentCount,
  parsePatternRepeatCount,
  repeatDrawingPattern,
} from "Features/mapEditor/utils/patternRepeat";
import PATTERN_REPEAT_DRAWING_MODES from "Features/mapEditor/constants/patternRepeatDrawingModes";
import {
  getStepPoints3d,
  parseStepsCount,
} from "Features/mapEditor/utils/drawingSteps";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import { isPencilDraft } from "Features/pencil/constants/pencilTools";
import { isLevelPlaneDraft } from "Features/levelPlanes/utils/levelPlanePredicates";
import getNextLevelPlaneLabelService from "Features/levelPlanes/services/getNextLevelPlaneLabelService";

import createFlatMesh3dAnnotationService from "Features/annotationMesh3d/services/createFlatMesh3dAnnotationService";
import cutFaceAlongPathService from "Features/threedFaceCut/services/cutFaceAlongPathService";
import cutSurfaceAlongPlaneService from "Features/threedFaceCut/services/cutSurfaceAlongPlaneService";
import {
  clearFaceCutHoverCache,
  getFaceCutAxisHover,
} from "Features/threedFaceCut/services/faceCutAxisStore";
import {
  getFaceCutAxis,
  isFaceCutDrawingMode,
} from "Features/threedFaceCut/utils/faceCutTools";
import getFaceCutBasisWorld from "Features/threedFaceCut/utils/getFaceCutBasisWorld";
import getUserAxesWorldDirections from "Features/threedEditor/utils/getUserAxesWorldDirections";
import resolveFaceCutLockedFace from "Features/threedFaceCut/utils/resolveFaceCutLockedFace";
import { isMeshBrushDrawingMode } from "Features/meshPaint/utils/meshBrushTools";
import { isSurfaceLayoutDrawingMode } from "Features/surfaceLayout/constants/surfaceLayoutConstants";

import {
  FACE_COMMIT_NO_2D_ENCODING,
  commitDrawnFace,
} from "../services/commitDrawnFaceService";
import commitDrawnPolylineService, {
  commitDrawnPolyline,
} from "../services/commitDrawnPolylineService";
import commitDrawnCoteService from "../services/commitDrawnCoteService";
import commitDrawnRulerService from "../services/commitDrawnRulerService";
import commitDrawnCutLineService from "Features/threedCutLines/services/commitDrawnCutLineService";
import { isRulerDraftFor3d } from "../utils/templateRulerDrawSelectors";
import expandConstraintLengths3d from "../utils/expandConstraintLengths3d";
import projectAxisDirInPlane from "../utils/projectAxisDirInPlane";
import commitDrawnPointService from "../services/commitDrawnPointService";
import commitDrawnDiscService, {
  DISC_COMMIT_NOT_PARALLEL,
  DISC_COMMIT_NO_SCALE,
} from "../services/commitDrawnDiscService";
import { getLastSnap } from "../services/lastSnapStore";
import {
  DEFAULT_RECT_SIDE_AXES,
  getRectangleFrame,
} from "../services/rectangleFrameStore";
import computeRectangleCornersOnPlane from "../utils/computeRectangleCornersOnPlane";
import { getBaseMapWorldNormal } from "../utils/classifyFaceVsBaseMap";
import expandArcsInPath3d from "../utils/expandArcsInPath3d";
import filterBaseMapsShownIn3d from "../utils/filterBaseMapsShownIn3d";
import getCirclePointsFromCenterRadius3d from "../utils/getCirclePointsFromCenterRadius3d";
import resolveBaseMapForPoint from "../utils/resolveBaseMapForPoint";
import {
  isCircleRadiusDraftFor3d,
  isPointDraftFor3d,
  isRevolutionAxisDraftFor3d,
  isTemplatelessDraft,
  isPolylineClickDraftFor3d,
  isLineDraftType,
  isStripDraftFor3d,
  selectIsThreedAxisLockAvailable,
} from "../utils/templateFaceDrawSelectors";

// Pointer movement (in CSS px) above which a press-release pair is treated as
// a camera drag and NOT as a vertex commit. Mirrors the threshold used by
// MainThreedEditor's selection click vs lasso disambiguation.
const DRAG_THRESHOLD_PX = 4;

// Two drawn points closer than this (m) are the same point.
const SAME_POINT_EPS_M = 1e-4;
// Arrow keys of the axis lock (onAxisLockKey): the drawingMode.arrowAxes
// entry each one locks, ← releases.
const ARROW_KEY_DIRECTIONS = {
  ArrowUp: "up",
  ArrowRight: "right",
  ArrowDown: "down",
  ArrowLeft: "release",
};

// Two clicks on one point within this delay (ms) are a double click.
const DOUBLE_CLICK_MS = 500;

// Wires click + key handlers for the 3D drawing mode. A vertex is committed
// on pointerup only when the pointer hasn't moved past `DRAG_THRESHOLD_PX`
// since pointerdown — drags belong to OrbitControls. The shape never closes
// on its own (existing mesh vertices / edges are snap targets only): it is
// committed by a click back on its first point, Enter or Escape.
//
// Keys mirror the 2D editor: Enter — and Escape with points in progress —
// commit the drawing as an annotation when a template is armed (open
// POLYLINE, or POLYGON with 3+ points); Escape with nothing exits the tool.
// Without a template, Enter keeps its historical behavior of flushing the
// polyline as a persistent wireframe trait.
//
// RECTANGLE-behavior tools get their own two-click flow: first click anchors
// anywhere a first point lands (a plan, a face), second click commits the
// rectangle DrawingOverlayThreed previews on the natural plane of the anchor
// (rectangleFrameStore: its base map image frame, or a plane whose sides
// follow the user axes of the gizmo frame).
//
// Template-less "Dessin" tool (isTemplatelessDraft) — like the 2D tool, the
// drawn shape becomes a template-less annotation of the scope: a POLYLINE
// (Enter, double click, Escape, the 2nd click of "Segment (2 clics)"; closed
// when clicked back on its first point) or a POLYGON (back on its first
// point, Enter, double click), encoded on its plan like a template face
// (commitDrawnFace) — a flat mesh sheet only when it has no plan encoding.
// It never cuts the faces it is drawn on.
//
// "Coupe face" tool (FACE_CUT group): the path drawn on a face — ended by the
// 2nd click of the segment tool, or Enter / double click / back on its first
// point for the polyline tool — cuts that face in two
// (cutFaceAlongPathService). The tool stays armed for the next cut. Its
// rectangle tool anchors on a face and cuts the loop at the 2nd click (or
// Enter with X / Y typed dimensions — the 2D rectangle's bottom bar); its
// axis tools (« Découpe horizontale / verticale ») cut, on a click or Enter,
// the line FaceCutAxisOverlayThreed previews on the hovered face (digits
// type the cut distance, S flips the side of the vertical one). Launched
// while a face is selected, every tool is bound to that face
// (resolveFaceCutLockedFace): the path is drawn on it and only it is cut.
//
// Revolution axis drawn from 3D (REVOLUTION_AXIS draft, REVOLUTION_AXIS_PLAN
// tool — isRevolutionAxisDraftFor3d): the DISC two-click flow without a
// template — 1st click = the centre, on a HORIZONTAL base map plane only;
// 2nd click = a rim point on that plane (radius + diameter direction) →
// commitDrawnRevolutionAxisService, then the tool disarms (one-shot, like
// the 2D tool). Enter is ignored, Escape drops the centre / exits the tool.
//
// Cote (COTE draft, COTE_TWO_CLICK tool — a template row or the "Dessin"
// tool on its cote type): two clicks anywhere the drawing's snap cascade
// lands (a plan, a face, a vertex, an edge, an axis lock, the natural plane,
// free), the 2nd one committing the COTE annotation
// (commitDrawnCoteService) — the typed length constrains it like a segment.
// The tool stays armed for the next cote; Enter is ignored, Escape drops the
// 1st point / exits the tool.
//
// Ruler (RULER draft on the polyline modes — a template row or the "Dessin"
// tool on its ruler type, isRulerDraftFor3d): an N-click chain on the same
// snap cascade, with the template-less key semantics — Enter / double click
// / Escape end it (commitDrawnRulerService), "Règle (2 clics)" commits at
// the 2nd click, a click back on the first point only adds a vertex (2D
// parity: a ruler never closes). Checked before the template-less branch: a
// template-less ruler must not commit as a polyline, and a template ruler
// must never reach the generic template branch (Enter would flush it as a
// wireframe trait).
//
// Template-less, face-cut and cote clicks and keys run one at a time, in
// order (a commit awaits the db): each step reads the live drawing state
// from the store.
// Refusal of a level plane whose drawn face has no POLYGON encoding on a
// base map (vertical face).
const LEVEL_PLANE_NOT_ON_PLAN = "LEVEL_PLANE_NOT_ON_PLAN";

export default function useDrawingPointerHandlers() {
  const dispatch = useDispatch();
  const store = useStore();

  // strings

  const noFaceCutByReasonS = {
    NO_ANNOTATION: "Aucune face coupée : le tracé n'est sur aucune annotation.",
    NOT_EDITABLE:
      "Aucune face coupée : cette annotation ne peut pas être découpée (ouvertures, soustractions, forme générée…).",
    NOT_ON_ONE_FACE:
      "Aucune face coupée : le tracé doit rester sur une seule face.",
    NOT_EDGE_TO_EDGE:
      "Aucune face coupée : le tracé doit aller d'un bord à l'autre de la face (ou y faire une boucle).",
    NOT_ON_SELECTED_FACE:
      "Aucune face coupée : le tracé doit rester sur la face sélectionnée.",
    NO_BASE_MAP:
      "Aucune face coupée : le fond de plan de l'annotation n'est pas affiché.",
  };
  const faceCutFailedS = "La coupe de la face n'a pas pu être enregistrée.";
  const levelPlaneNotOnPlanS =
    "Un plan de niveau doit reposer sur un fond de plan (pas de face verticale).";
  const pencilBakedS =
    "Arête ajoutée : la soustraction a été figée dans le maillage.";
  const axisNoScopeS = "Sélectionnez un scope avant de dessiner un axe";
  const axisNotOnPlanS = "Placez le centre de l'axe sur un plan horizontal";
  const sectionLineNoScopeS =
    "Sélectionnez un plan de repérage avant de dessiner un trait de coupe";
  const sectionLineNotOnPlanS =
    "Dessinez le trait de coupe sur un plan horizontal";

  const active = useSelector((s) => s.threedEditor.drawingMode.active);
  const inProgressPolyline = useSelector(
    (s) => s.threedEditor.drawingMode.inProgressPolyline
  );
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);

  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  // Source of a system instance (armed from a SYSTEM template,
  // Features/systems): stored in the system listing its template belongs to
  // (carried by the draft), not in the selected listing.
  const listingId = useSelector((s) => {
    const draft = s.annotations.newAnnotation;
    return (
      (draft?.systemTemplateId && draft?.listingId) ||
      s.listings.selectedListingId
    );
  });

  const baseMaps = useBaseMaps()?.value;
  const mainBaseMapId = useMainBaseMap()?.id;
  // Host of a point the geometry cannot place by itself (stacked plans,
  // vertex / edge / axis-lock snaps): the base map selected in 3D, else main.
  const preferredBaseMapId = useDrawingPreferredBaseMapId();

  // Template-driven mode (see useTemplateFaceDrawBridge): the committed face
  // carries the armed template + layer instead of isPendingTemplate.
  const createAnnotation = useCreateAnnotation();
  const updateAnnotation = useUpdateAnnotation();
  const newAnnotation = useSelector((s) => s.annotations.newAnnotation);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);

  const newAnnotationRef = useRef(newAnnotation);
  useEffect(() => {
    newAnnotationRef.current = newAnnotation;
  }, [newAnnotation]);
  const activeLayerIdRef = useRef(activeLayerId);
  useEffect(() => {
    activeLayerIdRef.current = activeLayerId;
  }, [activeLayerId]);

  const downPosRef = useRef(null);
  const isDraggingRef = useRef(false);
  // Last axis cut (« Découpe horizontale / verticale »): the 2nd click of a
  // double click on it must not cut the new face again.
  const lastAxisCutTimeRef = useRef(0);

  // A "Coupe face" tool left or switched (toolbar, Tab, letters — the 2D
  // switch helpers clear nothing in 3D): the path in progress, the rectangle
  // anchor and the typed dimensions / distance belong to the previous tool.
  // Same for the axis tool (A) armed over a path in progress, or left for a
  // template: its centre is not a polygon vertex, nor the reverse. Same
  // again for the centre / radius circle tools of a line / surface.
  const prevModeRef = useRef(enabledDrawingMode);
  useEffect(() => {
    const prev = prevModeRef.current;
    prevModeRef.current = enabledDrawingMode;
    if (prev === enabledDrawingMode) return;
    const isAxisMode = (mode) =>
      mode === "REVOLUTION_AXIS_PLAN" ||
      mode === "POLYLINE_CIRCLE_RADIUS" ||
      mode === "POLYGON_CIRCLE_RADIUS";
    if (
      !isFaceCutDrawingMode(prev) &&
      !isFaceCutDrawingMode(enabledDrawingMode) &&
      !isAxisMode(prev) &&
      !isAxisMode(enabledDrawingMode)
    )
      return;
    dispatch(cancelInProgressPolyline());
    dispatch(clearRectDims());
    dispatch(setRectHasFirstPoint(false));
    dispatch(clearConstraintBuffer());
  }, [enabledDrawingMode, dispatch]);
  const prevActiveRef = useRef(active);
  useEffect(() => {
    const prev = prevActiveRef.current;
    prevActiveRef.current = active;
    if (prev && !active) {
      dispatch(clearRectDims());
      dispatch(setRectHasFirstPoint(false));
      dispatch(clearConstraintBuffer());
      dispatch(clearPatternRepeatBuffer());
      if (store.getState().mapEditor.stepsBuffer) dispatch(clearStepsBuffer());
    }
  }, [active, store, dispatch]);
  // A `*N` typed for the path just ended / dropped (commit, Escape, cut).
  useEffect(() => {
    if (!active || inProgressPolyline.length > 0) return;
    if (store.getState().mapEditor.patternRepeatBuffer) {
      dispatch(clearPatternRepeatBuffer());
    }
  }, [active, inProgressPolyline.length, store, dispatch]);
  // Serialized template-less / face-cut steps (clicks and keys).
  const queueRef = useRef(Promise.resolve());
  // Last click that ended the path in progress (commit or cut): the second
  // click of a double click on it must not start a new path.
  const lastPathEndRef = useRef(null);

  useEffect(() => {
    if (!active) return;
    // « Pinceau »: it rides the drawing bridge for its guards only — no
    // vertex drawing, no keys (useMeshBrushPointerHandlers owns its clicks
    // and Escape).
    if (isMeshBrushDrawingMode(enabledDrawingMode)) return;
    // « Calepinage surface »: same (useSurfaceLayoutPointerHandlers).
    if (isSurfaceLayoutDrawingMode(enabledDrawingMode)) return;
    const editor = getActiveThreedEditor();
    // Base maps a drawing may land on: those shown in the scene (a plan
    // hidden in 3D must not host a point resolved by geometry alone).
    // Read at use: the eyes can be toggled while the mode stays armed.
    const getHostBaseMaps = () => filterBaseMapsShownIn3d(editor, baseMaps);
    const dom = editor?.sceneManager?.renderer?.domElement;
    if (!dom) return;

    const behavior = getDrawingToolByKey(enabledDrawingMode)?.behavior;
    // "H" | "V" for the face cut axis tools, null otherwise.
    const faceCutAxis = getFaceCutAxis(enabledDrawingMode);

    function hasTemplate() {
      const na = newAnnotationRef.current;
      return Boolean(
        na?.annotationTemplateId &&
        (na?.type === "POLYGON" ||
          isLineDraftType(na?.type) ||
          na?.type === "DISC")
      );
    }

    // POINT template (ONE_CLICK tool): one click = one annotation.
    function isPointDraw() {
      return isPointDraftFor3d(newAnnotationRef.current, enabledDrawingMode);
    }

    // DISC draft with the centre / radius tool: its own 2-click flow.
    function isDiscDraw() {
      return (
        behavior === "CIRCLE_RADIUS" &&
        newAnnotationRef.current?.type === "DISC" &&
        hasTemplate()
      );
    }

    // COTE draft (template or "Dessin" on its cote type): its own 2-click
    // flow on the generic snap cascade. Checked before the template-less
    // branch — a template-less cote must not commit as a polyline.
    function isCoteDraw() {
      return (
        enabledDrawingMode === "COTE_TWO_CLICK" &&
        newAnnotationRef.current?.type === "COTE"
      );
    }

    // BASE_MAP_LINK draft (« Dessiner un trait de coupe », Fonds de plan
    // module): two clicks on a HORIZONTAL plan, the 2nd one committing the
    // section mark (commitDrawnBaseMapLinkService) and disarming the tool.
    function isSectionLineDraw() {
      return isBaseMapLinkDraftFor3d(newAnnotationRef.current);
    }

    // RULER draft (template or "Dessin" on its ruler type): its own N-click
    // chain flow, see the header. Checked before the template-less branch.
    function isRulerDraw() {
      return isRulerDraftFor3d(newAnnotationRef.current, enabledDrawingMode);
    }

    // CUT_LINE draft with an axis tool armed (Features/threedCutLines,
    // SectionCutLineDrawHelperContent X / Y / Z): the click / Enter commits the chord
    // hovered by CutLineAxisOverlayThreed (no vertex drawn).
    function getCutLineAxis() {
      const na = newAnnotationRef.current;
      if (na?.type !== "CUT_LINE" || na?.cutPlane) return null;
      return store.getState().threedEditor.cutLineDraw?.axis ?? null;
    }

    async function commitCutLineAxisChord() {
      const chord = getCutLineAxisHover()?.chordWorld;
      if (!chord || chord.length < 2) return false;
      // The chord runs edge to edge on its face (« Arrêter à la première
      // arête / ligne » stops it there).
      const committed = await commitTemplateless(
        chord.map((p) => ({ ...p, snapKind: "EDGE" }))
      );
      if (committed) {
        // A typed distance becomes the « Décalage » guide: the next lines
        // chain at the same step from the one just drawn.
        const typed = parseRectBuffer(
          store.getState().mapEditor.constraintBuffer
        );
        if (typed > 0) dispatch(setCutLineDrawOffset(typed));
        dispatch(clearConstraintBuffer());
      }
      return committed;
    }

    // X / Y / Z on a CUT_LINE draft (free mode included): arms the axis
    // tool, the same letter again goes back to the free trace. Refused
    // while a free polyline is in progress (the helper's toggle rule).
    function onCutLineAxisLetterKey(e) {
      if (newAnnotationRef.current?.type !== "CUT_LINE") return false;
      if (newAnnotationRef.current?.cutPlane) return false;
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const letter = e.key.length === 1 ? e.key.toUpperCase() : "";
      if (!["X", "Y", "Z"].includes(letter)) return false;
      e.preventDefault();
      if (e.repeat || inProgressPolyline.length > 0) return true;
      const current = store.getState().threedEditor.cutLineDraw?.axis ?? null;
      dispatch(clearConstraintBuffer());
      dispatch(setCutLineDrawAxis(current === letter ? null : letter));
      return true;
    }

    // Keys of the cut line axis tool: digits type the distance from the
    // reference corner, S flips that corner, Enter commits the chord,
    // Escape drops the typed distance then releases the axis (free mode).
    function onCutLineAxisKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (/^[0-9.,]$/.test(e.key)) {
        e.preventDefault();
        dispatch(appendToConstraintBuffer(e.key === "," ? "." : e.key));
        return true;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        dispatch(deleteLastConstraintBuffer());
        return true;
      }
      if (e.key === "s" || e.key === "S") {
        if (!e.repeat) dispatch(toggleCutLineDrawSide());
        e.preventDefault();
        return true;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        enqueue(commitCutLineAxisChord);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (store.getState().mapEditor.constraintBuffer) {
          dispatch(clearConstraintBuffer());
        } else {
          dispatch(setCutLineDrawAxis(null));
        }
        return true;
      }
      return false;
    }

    // « Plan de coupe » (DRAW_CUT_PLANE, Features/threedCutLines): a CUT_LINE
    // draft flagged `cutPlane`. The first click places P1 (a regular
    // drawing vertex: rubber band, snaps, arrow-key axis lock, typed
    // length); every next click sets P2 and publishes the candidate cut
    // lines — the section of the scene by the planes normal to P1 → P2 —
    // to cutPlaneStore. Space / Enter creates them; nothing is drawn.
    function isCutPlaneDraw() {
      const na = newAnnotationRef.current;
      return na?.type === "CUT_LINE" && Boolean(na?.cutPlane);
    }

    async function onCutPlaneClick(snap) {
      const { inProgress } = getLiveDrawing();
      if (inProgress.length === 0) {
        clearCutPlanePending();
        dispatch(pushDrawingVertex(toDrawingVertex(snap)));
        return;
      }
      const p1 = inProgress[0];
      const p2 = snap.position;
      if (isSamePoint(p1, p2)) return;
      computeCutPlaneCandidatesService({
        editor,
        state: store.getState(),
        p1: { x: p1.x, y: p1.y, z: p1.z },
        p2: { x: p2.x, y: p2.y, z: p2.z },
      });
    }

    async function commitCutPlane() {
      const pending = getCutPlanePending();
      const candidates = pending?.candidates;
      if (!candidates?.length) return false;
      const draft = getLiveDrawing().draft;
      // « Afficher les cotes » (« Plan de coupe » only): a ruler along the
      // axis, one vertex per plane.
      const showCotes = store.getState().threedEditor.cutPlaneDraw.showCotes;
      const { newAnnotationIds } = await createCutPlaneLinesService({
        lines: candidates,
        baseMaps: getHostBaseMaps(),
        projectId,
        scopeId,
        templateProps: draft,
        layerId: activeLayerIdRef.current ?? null,
        preferredBaseMapId,
        rulerPoints: showCotes ? (pending.axisPoints ?? null) : null,
        dispatch,
      });
      if (!newAnnotationIds.length) return false;
      // The tool stays armed for the next axis.
      clearCutPlanePending();
      setCutAngleRef(null);
      dispatch(cancelInProgressPolyline());
      setCutPlaneBufferService(dispatch, "");
      return true;
    }

    // Keys of « Plan de coupe »: digits / separator type the axis length,
    // `*N` / `/N` the number of planes (repeated beyond P2 / dividing
    // P1 → P2), Space / Enter creates the candidate lines, Escape drops the
    // candidates, then P1, then the typed buffer, then leaves the command.
    function onCutPlaneKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const buffer = store.getState().threedEditor.cutPlaneDraw.buffer;
      const refresh = () => {
        if (!getCutPlanePending()) return;
        computeCutPlaneCandidatesService({ editor, state: store.getState() });
      };
      if (/^[0-9.,*/]$/.test(e.key)) {
        e.preventDefault();
        setCutPlaneBufferService(
          dispatch,
          appendToCutPlaneBuffer(buffer, e.key)
        );
        refresh();
        return true;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        setCutPlaneBufferService(dispatch, buffer.slice(0, -1));
        refresh();
        return true;
      }
      if (e.key === " " || e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        // A focused button (the toolbar command just clicked) would be
        // "clicked" by the Space keyup and disarm the tool.
        if (document.activeElement?.tagName === "BUTTON") {
          document.activeElement.blur();
        }
        if (!e.repeat) enqueue(commitCutPlane);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (getCutPlanePending()) {
          clearCutPlanePending();
        } else if (inProgressPolyline.length > 0) {
          dispatch(cancelInProgressPolyline());
        } else if (buffer) {
          setCutPlaneBufferService(dispatch, "");
        } else {
          dispatch(setEnabledDrawingMode(null));
          dispatch(setNewAnnotation({}));
        }
        return true;
      }
      return false;
    }

    // « Coupe par angle » (DRAW_CUT_ANGLE): a cut plane draft of kind
    // "ANGLE". First click = the pivot P1 of the rotation axis (a regular
    // drawing vertex: rubber band, snaps, arrow-key axis lock), second
    // click = the reference direction (kept in cutPlaneStore, no vertex),
    // every next click = the angle: the candidate cut lines — the section
    // of the scene by the half-planes turning around the axis — are
    // published to cutPlaneStore. Space / Enter creates them.
    function isCutAngleDraw() {
      return (
        isCutPlaneDraw() && newAnnotationRef.current?.cutPlaneKind === "ANGLE"
      );
    }

    async function onCutAngleClick(snap) {
      const { inProgress } = getLiveDrawing();
      if (inProgress.length === 0) {
        clearCutPlanePending();
        setCutAngleRef(null);
        dispatch(pushDrawingVertex(toDrawingVertex(snap)));
        return;
      }
      const toPoint = (p) => ({ x: p.x, y: p.y, z: p.z });
      const p1 = toPoint(inProgress[0]);
      const point = toPoint(snap.position);
      const state = store.getState();
      // A point on the rotation axis defines no direction.
      const radial = getCutAngleRadial({
        origin: p1,
        axis: getCutAngleAxisWorld(state),
        point,
      });
      if (Math.hypot(radial.x, radial.y, radial.z) < 1e-6) return;
      const p2 = getCutAngleRef();
      if (!p2) {
        setCutAngleRef(point);
        return;
      }
      computeCutAngleCandidatesService({ editor, state, p1, p2, p3: point });
    }

    // Keys of « Coupe par angle »: digits / separator type the angle (°),
    // `*N` / `/N` the number of half-planes (repeated every angle / dividing
    // it), X / Y / Z pick the rotation axis, Space / Enter creates the
    // candidate lines, Escape drops the candidates, then the reference,
    // then the pivot, then the typed buffer, then leaves the command.
    function onCutAngleKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const buffer = store.getState().threedEditor.cutPlaneDraw.buffer;
      const refresh = () =>
        recomputeCutPlanePendingService({ editor, state: store.getState() });
      if (/^[0-9.,*/]$/.test(e.key)) {
        e.preventDefault();
        dispatch(setCutPlaneBuffer(appendToCutPlaneBuffer(buffer, e.key)));
        refresh();
        return true;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        dispatch(setCutPlaneBuffer(buffer.slice(0, -1)));
        refresh();
        return true;
      }
      const letter = e.key.length === 1 ? e.key.toUpperCase() : "";
      if (["X", "Y", "Z"].includes(letter)) {
        e.preventDefault();
        if (!e.repeat) {
          dispatch(setCutPlaneAngleAxis(letter));
          refresh();
        }
        return true;
      }
      if (e.key === " " || e.code === "Space" || e.key === "Enter") {
        e.preventDefault();
        if (document.activeElement?.tagName === "BUTTON") {
          document.activeElement.blur();
        }
        if (!e.repeat) enqueue(commitCutPlane);
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (getCutPlanePending()) {
          clearCutPlanePending();
        } else if (getCutAngleRef()) {
          setCutAngleRef(null);
        } else if (inProgressPolyline.length > 0) {
          dispatch(cancelInProgressPolyline());
        } else if (buffer) {
          dispatch(setCutPlaneBuffer(""));
        } else {
          dispatch(setEnabledDrawingMode(null));
          dispatch(setNewAnnotation({}));
        }
        return true;
      }
      return false;
    }

    // REVOLUTION_AXIS draft (A): the disc's 2-click flow, no template.
    function isAxisDraw() {
      return (
        behavior === "CIRCLE_RADIUS" &&
        isRevolutionAxisDraftFor3d(newAnnotationRef.current, enabledDrawingMode)
      );
    }

    // Line / surface (template or "Dessin") on its centre / radius circle
    // tool: the disc's two clicks, committed as a 4-point S-C-S-C circle.
    function isCircleRadiusDraw() {
      return (
        behavior === "CIRCLE_RADIUS" &&
        isCircleRadiusDraftFor3d(newAnnotationRef.current, enabledDrawingMode)
      );
    }

    // The 4 control points of the circle (world) from its centre and the
    // rim point under the cursor, in the centre's plane: the face it sits
    // on, else its plan, else parallel to the preferred plan (a centre in
    // the air) — the plane DrawingOverlayThreed previews. Null when
    // degenerate.
    function getCircleVertices(center, rim) {
      const supportBaseMap =
        (baseMaps || []).find((bm) => bm.id === center.baseMapId) ??
        (baseMaps || []).find((bm) => bm.id === preferredBaseMapId) ??
        baseMaps?.[0] ??
        null;
      const normal =
        center.faceNormal ??
        (supportBaseMap ? getBaseMapWorldNormal(supportBaseMap) : null);
      const points = getCirclePointsFromCenterRadius3d(center, rim, normal);
      if (!points) return null;
      return points.map((p) => ({
        ...p,
        snapKind: center.snapKind,
        ...(center.nodeId ? { nodeId: center.nodeId } : {}),
        ...(center.baseMapId ? { baseMapId: center.baseMapId } : {}),
      }));
    }

    // Line drawn click by click (template or "Dessin"): T toggles its last
    // point to an arc point (onArcToggleKey).
    function isPolylineClickDraw() {
      return isPolylineClickDraftFor3d(
        newAnnotationRef.current,
        enabledDrawingMode
      );
    }

    // Plan REVOLUTION_AXIS row from the centre's base map (its image frame
    // and scale) — colour / ht. / Offset from the armed draft.
    async function commitAxis(center, rim) {
      const host = (baseMaps || []).find((bm) => bm.id === center.baseMapId);
      return await commitDrawnRevolutionAxisService({
        center,
        edge: rim,
        host,
        projectId,
        scopeId,
        draft: newAnnotationRef.current,
        layerId: activeLayerIdRef.current ?? null,
        createAnnotationFn: createAnnotation,
      });
    }

    // COTE from its two endpoints (world): in-plane cotes share the 2D
    // encoding, lifted / vertical ones carry offsets (commitDrawnCoteService).
    async function commitCote(a, b) {
      return await commitDrawnCoteService({
        a,
        b,
        baseMaps: getHostBaseMaps(),
        projectId,
        listingId,
        scopeId,
        templateProps: newAnnotationRef.current,
        layerId: activeLayerIdRef.current ?? null,
        createAnnotationFn: createAnnotation,
        // Endpoints snapped on annotations / axis locks carry no base map:
        // the cote then belongs to the plan selected in 3D, else in 2D.
        preferredBaseMapId,
      });
    }

    // RULER from its drawn chain (world): in-plane chains share the 2D
    // encoding, lifted ones carry offsets (commitDrawnRulerService). True
    // when committed.
    async function endRuler(points) {
      if (points.length < 2) return false;
      try {
        const created = await commitDrawnRulerService({
          verticesInOrder: points,
          baseMaps: getHostBaseMaps(),
          projectId,
          listingId,
          scopeId,
          templateProps: newAnnotationRef.current,
          layerId: activeLayerIdRef.current ?? null,
          createAnnotationFn: createAnnotation,
          // Vertices snapped on annotations / axis locks carry no base map:
          // the ruler then belongs to the plan selected in 3D, else in 2D.
          preferredBaseMapId,
        });
        if (!created) {
          console.warn(
            "[threedDrawing] ruler commit returned null (see abort reason above)"
          );
          return false;
        }
        console.log(
          `[threedDrawing] ruler annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})`
        );
        warnIfOffMainBaseMap(created);
        finishCommit();
        return true;
      } catch (err) {
        console.error("[threedDrawing] ruler commit failed", err);
        return false;
      }
    }

    // POINT: the clicked point (stamped with its plan, like a rectangle
    // anchor) is the annotation — the tool stays armed for the next one.
    async function onPointClick(snap) {
      const { x, y, z, baseMapId } = toRectangleAnchor(snap);
      try {
        const { annotation: created } = await commitDrawnPointService({
          position: { x, y, z, ...(baseMapId ? { baseMapId } : {}) },
          baseMaps: getHostBaseMaps(),
          projectId,
          listingId,
          templateProps: newAnnotationRef.current,
          layerId: activeLayerIdRef.current ?? null,
          createAnnotationFn: createAnnotation,
          preferredBaseMapId,
        });
        if (!created) return;
        console.log(
          `[threedDrawing] point annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})`
        );
        warnIfOffMainBaseMap(created);
        finishCommit();
      } catch (err) {
        console.error("[threedDrawing] point commit failed", err);
      }
    }

    async function commitDisc(center, rim) {
      const { annotation, reason } = await commitDrawnDiscService({
        center,
        rim,
        baseMaps: getHostBaseMaps(),
        projectId,
        listingId,
        templateProps: newAnnotationRef.current,
        layerId: activeLayerIdRef.current ?? null,
        createAnnotationFn: createAnnotation,
        preferredBaseMapId,
      });
      if (!annotation) {
        const message =
          reason === DISC_COMMIT_NOT_PARALLEL
            ? "Un disque se dessine parallèlement à son fond de plan : placez le centre sur un plan."
            : reason === DISC_COMMIT_NO_SCALE
              ? "Le fond de plan n'a pas d'échelle : impossible de créer un disque."
              : null;
        if (message) dispatch(setToaster({ message, severity: "warning" }));
      }
      return annotation;
    }

    // Path with arc points (a centre / radius circle, an arc of a line) as
    // straight segments, for the commits that have no arc encoding (mesh
    // sheets, mesh edges). A sample of an arc keeps the host (node, base
    // map) of the vertex its arc starts from.
    function bakeArcVertices(vertices, { closed = true } = {}) {
      if (!vertices.some((v) => typeOf(v) === "circle")) return vertices;
      let host = {};
      return expandArcsInPath3d(vertices, adaptiveArcSamples, closed).map(
        (v) => {
          if (v.nodeId || v.baseMapId) {
            host = {
              ...(v.nodeId ? { nodeId: v.nodeId } : {}),
              ...(v.baseMapId ? { baseMapId: v.baseMapId } : {}),
            };
          }
          return { ...host, ...v, type: "square" };
        }
      );
    }

    // Templated face: encoded on its plan when it can be — else (a vertical
    // face the band cannot reproduce) a flat mesh sheet keeping the template
    // and its listing, whose plan projection is a segment.
    async function commitFace(cornersInOrder) {
      const common = {
        baseMaps: getHostBaseMaps(),
        projectId,
        listingId,
        layerId: activeLayerIdRef.current ?? null,
        createAnnotationFn: createAnnotation,
        // The shape belongs to the plan selected in 3D, else in 2D — whatever
        // plan its points were clicked on (a section plane shown as a
        // drawing aid, another floor…).
        preferredBaseMapId,
        preferSelectedBaseMap: true,
      };
      const { annotation, reason } = await commitDrawnFace({
        ...common,
        cornersInOrder,
        templateProps: newAnnotationRef.current,
      });
      if (annotation || reason !== FACE_COMMIT_NO_2D_ENCODING) {
        return annotation;
      }
      return await createFlatMesh3dAnnotationService({
        ...common,
        editor,
        vertices: bakeArcVertices(cornersInOrder),
        scopeId,
        draftProps: newAnnotationRef.current,
      });
    }

    async function commitPolyline(verticesInOrder, { closeLine = false } = {}) {
      return await commitDrawnPolylineService({
        verticesInOrder,
        baseMaps: getHostBaseMaps(),
        projectId,
        listingId,
        templateProps: newAnnotationRef.current,
        layerId: activeLayerIdRef.current ?? null,
        createAnnotationFn: createAnnotation,
        closeLine,
        preferredBaseMapId,
        preferSelectedBaseMap: true,
      });
    }

    function isTemplatelessDraw() {
      return isTemplatelessDraft(newAnnotationRef.current);
    }

    function isFaceCutDraw() {
      return isFaceCutDrawingMode(enabledDrawingMode);
    }

    // « Répétition du motif » (`*N`, utils/patternRepeat — 2D parity):
    // click-drawn POLYLINE / POLYGON paths, template or template-less.
    function isPatternRepeatDraw() {
      return (
        PATTERN_REPEAT_DRAWING_MODES.includes(enabledDrawingMode) &&
        behavior !== "RECTANGLE" &&
        !isFaceCutDraw() &&
        !isDiscDraw() &&
        !isAxisDraw() &&
        !isCoteDraw() &&
        !isSectionLineDraw()
      );
    }

    // Click / Enter with a `*N` typed: the repeated vertices are appended,
    // nothing at the cursor. Returns the path after it (unchanged when
    // nothing repeats: "*0", closed pattern), or null when no repetition
    // was pending.
    function applyPendingPatternRepeat() {
      const buffer = store.getState().mapEditor.patternRepeatBuffer;
      if (!buffer) return null;
      dispatch(clearPatternRepeatBuffer());
      const { inProgress } = getLiveDrawing();
      if (!isPatternRepeatDraw()) return inProgress;
      const count = parsePatternRepeatCount(buffer);
      const repeated = count ? repeatDrawingPattern(inProgress, count) : [];
      if (repeated.length === 0) return inProgress;
      dispatch(appendDrawingVertices(repeated));
      return [...inProgress, ...repeated];
    }

    // « Marches » (count typed in the drawing helper, utils/drawingSteps —
    // 2D parity): the vertices to push for a click placing `newVertex`
    // after `last` — the steps then the vertex, the count being consumed —
    // or null when no count is pending (plain click).
    function takePendingStepVertices(snap, last, newVertex) {
      const s = store.getState();
      if (!last || !s.mapEditor.stepsBuffer || !isPatternRepeatDraw()) {
        return null;
      }
      const count = parseStepsCount(s.mapEditor.stepsBuffer);
      dispatch(clearStepsBuffer());
      const userY = getUserAxesWorldDirections(
        s.threedEditor.axesSettings.yawDeg
      ).find((a) => a.key === "Y");
      const steps = getStepPoints3d(last, newVertex, count, userY?.dir).map(
        (p) => {
          const vertex = toDrawingVertex({ ...snap, position: p });
          delete vertex.meshKey;
          delete vertex.nodeId;
          return vertex;
        }
      );
      return [...steps, newVertex];
    }

    // Pushes the clicked vertex, preceded by the pending steps if any.
    function pushVertexWithSteps(snap, last, newVertex) {
      const vertices = takePendingStepVertices(snap, last, newVertex);
      if (vertices) dispatch(appendDrawingVertices(vertices));
      else dispatch(pushDrawingVertex(newVertex));
    }

    // One step at a time, in order: a click landing while the previous
    // commit is still resolving runs after it, on the state it left.
    function enqueue(task) {
      queueRef.current = queueRef.current
        .then(() => {
          if (!store.getState().threedEditor.drawingMode.active) return;
          return task();
        })
        .catch((err) =>
          console.error("[threedDrawing] drawing step failed", err)
        );
      return queueRef.current;
    }

    function getLiveDrawing() {
      const s = store.getState();
      return {
        inProgress: s.threedEditor.drawingMode.inProgressPolyline,
        draft: s.annotations.newAnnotation,
      };
    }

    const isSamePoint = (p, q) =>
      Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < SAME_POINT_EPS_M;

    // A click step, queued. A click that ended the path in progress is
    // remembered: the second click of a double click on it is dropped
    // instead of starting a new path there.
    function enqueueClick(handler, snap, clickTime) {
      return enqueue(async () => {
        const before = getLiveDrawing().inProgress.length;
        const lastEnd = lastPathEndRef.current;
        if (
          before === 0 &&
          lastEnd &&
          clickTime - lastEnd.time < DOUBLE_CLICK_MS &&
          isSamePoint(lastEnd.position, snap.position)
        ) {
          lastPathEndRef.current = null;
          return;
        }
        await handler(snap);
        if (before > 0 && getLiveDrawing().inProgress.length === 0) {
          const { x, y, z } = snap.position;
          lastPathEndRef.current = { position: { x, y, z }, time: clickTime };
        }
      });
    }

    // "Dessin" tool, line type, with a point picked on a scan base map: the
    // path becomes a templateless POLYLINE annotation lying on the scan
    // (straight segments between the picked points).
    function isScanPath(vertices) {
      return (
        getLiveDrawing().draft?.type === "POLYLINE" &&
        vertices.some((v) => v.snapKind === "SCAN")
      );
    }

    async function commitScanPath(vertices) {
      if (vertices.length < 2) return false;
      try {
        const { annotation: created } = await commitDrawnPolyline({
          verticesInOrder: vertices,
          baseMaps: getHostBaseMaps(),
          projectId,
          scopeId,
          templateProps: getLiveDrawing().draft,
          layerId: activeLayerIdRef.current ?? null,
          createAnnotationFn: createAnnotation,
          preferredBaseMapId,
          preferSelectedBaseMap: true,
        });
        if (!created) return false;
        console.log(
          `[threedDrawing] scan polyline created: ${created.id} on baseMap ${created.baseMapId}`
        );
        warnIfOffMainBaseMap(created);
        finishCommit();
        return true;
      } catch (err) {
        console.error("[threedDrawing] scan polyline commit failed", err);
        return false;
      }
    }

    // The drawn shape as a template-less annotation (2D Dessin parity), by
    // the draft type: a POLYGON (3+ points) encoded on its plan — a flat mesh
    // sheet only when it has none —, else a POLYLINE (2+ points, closed with
    // `closed`). True when committed.
    async function commitTemplateless(points, { closed = false } = {}) {
      const draft = getLiveDrawing().draft;
      if (isPencilDraft(draft)) {
        return await commitPencil(points, { closed, draft });
      }
      return await commitTemplatelessDraft(points, { closed, draft });
    }

    // « Crayon » (SketchUp-like line): a trace on a face of an annotation
    // becomes an edge of that annotation's mesh — its face in two, still one
    // annotation (`meshOnly`: never the two-annotation split of « Coupe
    // face »). The trace may run over several faces of that annotation, each
    // segment an edge of its face — all or nothing. Else — or when it cuts
    // nothing (a segment off the faces, an end left inside a face…) — it is
    // committed as drawn: a template-less surface when closed, a
    // template-less line otherwise. True when committed.
    async function commitPencil(points, { closed, draft }) {
      // `isPencil` is transport-only: never stored on the annotation.
      // eslint-disable-next-line no-unused-vars
      const { isPencil, ...lineDraft } = draft;

      // A band is committed as drawn: it is neither an edge of a face nor a
      // surface.
      if (lineDraft.type === "STRIP") {
        return await commitTemplatelessDraft(points, {
          closed,
          draft: lineDraft,
        });
      }

      if (points.length >= 2 && points.some((point) => point.nodeId)) {
        // A mesh edge is straight: the arcs of the trace (circle tool, arc
        // points) are cut along their chords.
        const result = await runFaceCut(bakeArcVertices(points, { closed }), {
          closed,
          meshOnly: true,
        });
        console.log(`[threedDrawing] pencil face edge: ${result.kind}`);
        if (result.kind === "FAILED") {
          dispatch(
            setToaster({
              message: result.message || faceCutFailedS,
              severity: "error",
            })
          );
          finishCommit();
          return true;
        }
        if (result.kind !== "NONE") {
          // The host was carved by a subtraction: it was frozen into the
          // mesh with the edge — said, since the cut no longer follows its
          // cutter.
          if (result.bakedSubtraction) {
            dispatch(setToaster({ message: pencilBakedS, severity: "info" }));
          }
          finishCommit(points);
          return true;
        }
      }

      if (closed && points.length >= 3) {
        const surfaceDraft = {
          ...getTemplatelessDraft(
            "POLYGON",
            store.getState().mapEditor.draftPropsByTemplateId?.[
              getTemplatelessDraftKey("POLYGON")
            ]
          ),
          type: "POLYGON",
        };
        const committed = await commitTemplatelessDraft(points, {
          closed: true,
          draft: surfaceDraft,
        });
        // No surface encoding (non-planar loop): a closed line below.
        if (committed) return true;
      }
      return await commitTemplatelessDraft(points, {
        closed,
        draft: lineDraft,
      });
    }

    async function commitTemplatelessDraft(points, { closed = false, draft }) {
      const common = {
        baseMaps: getHostBaseMaps(),
        projectId,
        scopeId,
        templateProps: draft,
        layerId: activeLayerIdRef.current ?? null,
        createAnnotationFn: createAnnotation,
        preferredBaseMapId,
      };
      let created = null;
      try {
        if (draft?.type === "POLYGON") {
          if (points.length < 3) return false;
          // Level plane (Features/levelPlanes): a sheet lying on a plan —
          // parallel to its base map or tilted — named "PN-01"…; never a
          // vertical band nor a mesh sheet.
          const isPlane = isLevelPlaneDraft(draft);
          const { annotation, reason } = await commitDrawnFace({
            ...common,
            cornersInOrder: points,
            preferSelectedBaseMap: true,
            ...(isPlane
              ? {
                  ignoreTemplateHeight: true,
                  extraFields: {
                    label: await getNextLevelPlaneLabelService({
                      projectId,
                      scopeId,
                    }),
                  },
                  checkBeforeCommit: ({ annotationFields }) =>
                    annotationFields?.type === "POLYGON"
                      ? null
                      : LEVEL_PLANE_NOT_ON_PLAN,
                }
              : {}),
          });
          created = annotation;
          if (!created && isPlane) {
            dispatch(
              setToaster({ message: levelPlaneNotOnPlanS, severity: "error" })
            );
            return false;
          }
          if (!created && reason === FACE_COMMIT_NO_2D_ENCODING) {
            created = await createFlatMesh3dAnnotationService({
              editor,
              vertices: bakeArcVertices(points),
              baseMaps: common.baseMaps,
              projectId,
              scopeId,
              draftProps: draft,
              layerId: common.layerId,
              createAnnotationFn: createAnnotation,
              preferredBaseMapId: common.preferredBaseMapId,
              preferSelectedBaseMap: true,
            });
          }
        } else if (draft?.type === "CUT_LINE") {
          // Cut line (Maillage module): its own commit extends both ends
          // along the faces of the scene (Features/threedCutLines).
          if (points.length < 2) return false;
          created = await commitDrawnCutLineService({
            ...common,
            editor,
            verticesInOrder: points,
            // Each command has its own sticky switch (on by default for
            // « Segment de coupe »).
            stopAtFirst: Boolean(
              store.getState().threedEditor.cutLineDraw?.[
                draft.cutSegment ? "segmentStopAtFirst" : "stopAtFirst"
              ]
            ),
          });
        } else {
          if (points.length < 2) return false;
          const { annotation } = await commitDrawnPolyline({
            ...common,
            verticesInOrder: points,
            closeLine: closed,
            preferSelectedBaseMap: true,
          });
          created = annotation;
        }
      } catch (err) {
        console.error("[threedDrawing] template-less commit failed", err);
        return false;
      }
      if (!created) return false;
      console.log(
        `[threedDrawing] template-less ${created.type} created: ${created.id} on baseMap ${created.baseMapId}${created.isMesh3d ? " (mesh sheet)" : ""}`
      );
      warnIfOffMainBaseMap(created);
      finishCommit(points);
      return true;
    }

    // End of a click-drawn template-less path (Enter, double click, Escape,
    // back on its first point). A POLYGON closes by nature, a POLYLINE only
    // back on its first point. True when committed.
    async function endPath(points, { closed = false } = {}) {
      if (isScanPath(points)) return await commitScanPath(points);
      const closes = closed || getLiveDrawing().draft?.type === "POLYGON";
      if (closes && points.length < 3) return false;
      return await commitTemplateless(points, { closed: closes });
    }

    function toDrawingVertex(snap, extra = {}) {
      const n = snap.faceNormal;
      return {
        x: snap.position.x,
        y: snap.position.y,
        z: snap.position.z,
        meshKey: snap.meshKey,
        snapKind: snap.kind,
        ...(snap.baseMapId ? { baseMapId: snap.baseMapId } : {}),
        ...(snap.nodeId ? { nodeId: snap.nodeId } : {}),
        ...(n ? { faceNormal: { x: n.x, y: n.y, z: n.z } } : {}),
        ...extra,
      };
    }

    // Rectangle anchor: the first point, with the base map plane it sits on
    // when the snap carries none (a vertex of an existing annotation) — the
    // natural plane of the rectangle then prefers that plan.
    function toRectangleAnchor(snap) {
      let baseMapId = snap.baseMapId ?? null;
      if (!snap.faceNormal && !baseMapId) {
        baseMapId =
          resolveBaseMapForPoint(snap.position, getHostBaseMaps(), {
            preferredBaseMapId,
          })?.baseMap?.id ?? null;
      }
      return toDrawingVertex(snap, baseMapId ? { baseMapId } : {});
    }

    // Cote: 1st click = the first endpoint (as snapped — a plane snap
    // carries its base map, a vertex / axis one none), 2nd click = the
    // other endpoint → commit, the tool staying armed for the next cote.
    async function onCoteClick(snap) {
      const { inProgress } = getLiveDrawing();
      if (inProgress.length === 0) {
        dispatch(pushDrawingVertex(toDrawingVertex(snap)));
        return;
      }
      const a = inProgress[0];
      const b = {
        x: snap.position.x,
        y: snap.position.y,
        z: snap.position.z,
        ...(snap.baseMapId ? { baseMapId: snap.baseMapId } : {}),
      };
      if (isSamePoint(a, b)) return; // stay armed
      // The typed length was applied to this point (preview snap): consumed.
      releaseLengthConstraint();
      try {
        const created = await commitCote(a, b);
        if (created) {
          console.log(
            `[threedDrawing] cote annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})`
          );
          warnIfOffMainBaseMap(created);
          finishCommit();
        } else {
          console.warn(
            "[threedDrawing] cote commit returned null (see abort reason above)"
          );
        }
      } catch (err) {
        console.error("[threedDrawing] cote commit failed", err);
      }
    }

    // Section mark: 1st click = one end, on a HORIZONTAL plan (the plan
    // hosting the mark); 2nd click = the other end, projected onto that plan
    // at commit. One-shot tool, like the 2D one.
    async function onSectionLineClick(snap) {
      const { inProgress } = getLiveDrawing();
      if (inProgress.length === 0) {
        if (!scopeId) {
          dispatch(
            setToaster({ message: sectionLineNoScopeS, severity: "warning" })
          );
          return;
        }
        const horizontalBaseMaps = getHostBaseMaps().filter(
          (bm) => bm.orientation !== "VERTICAL" && !bm.isPhoto
        );
        const hostId =
          snap.baseMapId ??
          resolveBaseMapForPoint(snap.position, horizontalBaseMaps, {
            preferredBaseMapId,
          })?.baseMap?.id ??
          null;
        if (!hostId || !horizontalBaseMaps.some((bm) => bm.id === hostId)) {
          dispatch(
            setToaster({ message: sectionLineNotOnPlanS, severity: "warning" })
          );
          return;
        }
        dispatch(
          pushDrawingVertex(toDrawingVertex(snap, { baseMapId: hostId }))
        );
        return;
      }
      const a = inProgress[0];
      const b = { x: snap.position.x, y: snap.position.y, z: snap.position.z };
      if (isSamePoint(a, b)) return; // stay armed
      // The typed length was applied to this point (preview snap): consumed.
      releaseLengthConstraint();
      try {
        const created = await commitDrawnBaseMapLinkService({
          a,
          b,
          host: (baseMaps || []).find((bm) => bm.id === a.baseMapId),
          projectId,
          scopeId,
          draft: newAnnotationRef.current,
          createAnnotationFn: createAnnotation,
        });
        if (created) {
          finishCommit();
          // One-shot tool (2D parity): clearing the 2D drawing state makes
          // the bridge close the 3D mode.
          dispatch(setEnabledDrawingMode(null));
          dispatch(setNewAnnotation({}));
        } else {
          console.warn("[threedDrawing] section mark commit refused", {
            hostId: a.baseMapId,
          });
        }
      } catch (err) {
        console.error("[threedDrawing] section mark commit failed", err);
      }
    }

    // Ruler: the chain grows click by click; a double click ends it, "Règle
    // (2 clics)" commits at the 2nd point. No closure, no scan path, no
    // rectangle (the ruler tools are the two polyline click modes).
    async function onRulerClick(snap) {
      const { inProgress } = getLiveDrawing();
      const newVertex = toDrawingVertex(snap);
      const last = inProgress[inProgress.length - 1];
      if (last && isSamePoint(last, newVertex)) {
        // Double click: ends a click-drawn chain.
        if (behavior !== "SEGMENT" && inProgress.length >= 2) {
          await endRuler(inProgress);
        }
        return;
      }
      // A ";" series: its segments at once, then the next click is free.
      const rulerSeries =
        behavior !== "SEGMENT" && expandSeriesVertices(snap, last);
      if (rulerSeries) {
        dispatch(appendDrawingVertices(rulerSeries));
        releaseLengthConstraint();
        return;
      }
      // The typed length was applied to this point (preview snap): consumed.
      if (last) releaseLengthConstraint();

      if (inProgress.length === 0) {
        dispatch(pushDrawingVertex(newVertex));
        return;
      }
      // "Règle (2 clics)": a one-segment ruler, committed here.
      if (behavior === "SEGMENT") {
        if (!(await endRuler([...inProgress, newVertex]))) {
          dispatch(cancelInProgressPolyline());
        }
        return;
      }
      dispatch(pushDrawingVertex(newVertex));
    }

    async function onTemplatelessClick(snap) {
      const { inProgress } = getLiveDrawing();

      if (behavior === "RECTANGLE") {
        if (inProgress.length === 0) {
          dispatch(pushDrawingVertex(toRectangleAnchor(snap)));
          dispatch(setRectHasFirstPoint(true));
          return;
        }
        const anchor = inProgress[0];
        // The corners previewed by the overlay (typed dimensions applied).
        const corners = getRectangleFrame()?.corners;
        if (!corners) return; // degenerate: stay armed
        releaseRectDims();
        const vertices = corners.map((c) => ({
          x: c.x,
          y: c.y,
          z: c.z,
          snapKind: anchor.snapKind,
          ...(anchor.nodeId ? { nodeId: anchor.nodeId } : {}),
          ...(anchor.baseMapId ? { baseMapId: anchor.baseMapId } : {}),
        }));
        if (!(await commitTemplateless(vertices, { closed: true }))) {
          console.warn(
            "[threedDrawing] rectangle committed nothing: cancelled"
          );
          dispatch(cancelInProgressPolyline());
        }
        return;
      }

      // Centre / radius circle: 1st click = the centre, 2nd = a rim point
      // on the centre's plane (previewed by the overlay) → commit.
      if (isCircleRadiusDraw()) {
        if (inProgress.length === 0) {
          dispatch(pushDrawingVertex(toRectangleAnchor(snap)));
          return;
        }
        const vertices = getCircleVertices(inProgress[0], snap.position);
        if (!vertices) return; // degenerate: stay armed
        // The typed radius was applied to this point (preview snap): consumed.
        releaseLengthConstraint();
        if (!(await commitTemplateless(vertices, { closed: true }))) {
          console.warn("[threedDrawing] circle committed nothing: cancelled");
          dispatch(cancelInProgressPolyline());
        }
        return;
      }

      const newVertex = toDrawingVertex(snap);
      const last = inProgress[inProgress.length - 1];
      if (last && isSamePoint(last, newVertex)) {
        // Double click: ends a click-drawn path.
        if (behavior !== "SEGMENT" && inProgress.length >= 2) {
          await endPath(inProgress);
        }
        return;
      }
      // A ";" series: its segments at once, then the next click is free.
      // Never on a scan (constrainSnapToLength does not apply there).
      const pathSeries =
        behavior !== "SEGMENT" && expandSeriesVertices(snap, last);
      if (pathSeries) {
        dispatch(appendDrawingVertices(pathSeries));
        releaseLengthConstraint();
        return;
      }
      // NB: while a length is typed the snap is always exactly that far from
      // `last`, so the double click / back-on-first-point closures cannot
      // trigger — Enter ends the path, as in 2D.
      if (last) releaseLengthConstraint();

      if (inProgress.length === 0) {
        dispatch(pushDrawingVertex(newVertex));
        return;
      }

      const drawn = [...inProgress, newVertex];
      // Line on a scan base map: "Segment (2 clics)" commits on the second
      // click, "Polyligne clic" keeps adding points until Enter.
      if (isScanPath(drawn)) {
        if (behavior === "SEGMENT") {
          await commitScanPath(drawn);
        } else {
          dispatch(pushDrawingVertex(newVertex));
        }
        return;
      }

      // Back on the first point: the contour is closed. One that commits
      // nothing stays as drawn (Escape discards it). A cut line never
      // closes (its ends are what the commit extends).
      if (
        inProgress.length >= 3 &&
        getLiveDrawing().draft?.type !== "CUT_LINE" &&
        isSamePoint(inProgress[0], newVertex)
      ) {
        await endPath(inProgress, { closed: true });
        return;
      }

      // "Segment (2 clics)" / « Segment de coupe » (CUT_LINE draft flagged
      // `cutSegment`): the segment ends here.
      if (behavior === "SEGMENT" || getLiveDrawing().draft?.cutSegment) {
        if (!(await commitTemplateless(drawn))) {
          dispatch(cancelInProgressPolyline());
        }
        return;
      }
      pushVertexWithSteps(snap, last, newVertex);
    }

    // "Coupe face" launched on a selected face: the cut is bound to it
    // (resolveFaceCutLockedFace — the overlays bound the drawing to the
    // same face). Read at cut time: the selection is cleared by the cut.
    function getFaceCutTarget() {
      const lock = resolveFaceCutLockedFace(store.getState(), editor);
      return lock
        ? {
            annotationId: lock.annotationId,
            faceIndex: lock.faceIndex,
            isMesh3d: lock.isMesh3d,
            displayedMesh: lock.displayed.mesh,
          }
        : null;
    }

    // "Coupe face": cut of the face the path lies on (the selected face
    // only when the tool was launched on one), whatever the outcome the
    // path is consumed and the tool stays armed.
    async function cutFace(points, { closed = false } = {}) {
      const result = await runFaceCut(points, {
        closed,
        target: getFaceCutTarget(),
      });
      console.log(
        `[threedDrawing] face cut: ${result.kind}${result.annotationId ? ` ${result.annotationId}` : ""}`
      );
      if (result.kind === "NONE") {
        const message =
          noFaceCutByReasonS[result.reason] ??
          noFaceCutByReasonS.NOT_EDGE_TO_EDGE;
        dispatch(setToaster({ message, severity: "warning" }));
      } else if (result.kind === "FAILED") {
        dispatch(
          setToaster({
            message: result.message || faceCutFailedS,
            severity: "error",
          })
        );
      }
      finishCommit();
    }

    // Cut of the face the path lies on (`target`: a given face only;
    // `meshOnly`: as an edge of the annotation's mesh), with no feedback: the
    // service result, a throw turned into `{ kind: "FAILED", message }`.
    async function runFaceCut(
      points,
      { closed = false, target = null, meshOnly = false } = {}
    ) {
      try {
        return await cutFaceAlongPathService({
          editor,
          vertices: points,
          closed,
          projectId,
          dispatch,
          createAnnotationFn: createAnnotation,
          updateAnnotationFn: updateAnnotation,
          target,
          meshOnly,
        });
      } catch (err) {
        console.error("[threedDrawing] face cut failed", err);
        return { kind: "FAILED", message: err?.message };
      }
    }

    // "Coupe face" rectangle: the loop anchored on a face, its sides along
    // the face's frame (getFaceCutBasisWorld), the typed X / Y dimensions
    // replacing the cursor's. True when a cut was attempted (the anchor is
    // consumed either way); false when the corners are degenerate.
    async function cutRectangle(anchor, cursorPosition) {
      const { rectXBuffer, rectYBuffer } = store.getState().mapEditor;
      const baseMapGroup =
        editor.sceneManager?.imagesManager?.getGroup?.(anchor.baseMapId) ??
        null;
      const basis = getFaceCutBasisWorld(
        anchor.faceNormal,
        anchor,
        baseMapGroup,
        getUserAxesWorldDirections(
          store.getState().threedEditor.axesSettings.yawDeg
        )
      );
      const corners = computeRectangleCornersOnPlane(
        anchor,
        cursorPosition,
        anchor.faceNormal,
        {
          forcedDu: parseRectBuffer(rectXBuffer),
          forcedDv: parseRectBuffer(rectYBuffer),
          basis,
        }
      );
      if (!corners) return false;
      const vertices = corners.map((c) => ({
        x: c.x,
        y: c.y,
        z: c.z,
        snapKind: anchor.snapKind,
        ...(anchor.nodeId ? { nodeId: anchor.nodeId } : {}),
        ...(anchor.baseMapId ? { baseMapId: anchor.baseMapId } : {}),
        faceNormal: anchor.faceNormal,
      }));
      await cutFace(vertices, { closed: true });
      releaseRectDims();
      return true;
    }

    // « Découpe horizontale / verticale » on a SURFACE host (lathe, shell…):
    // the plane previewed on the hovered piece is stored on the annotation
    // (cutSurfaceAlongPlaneService); the 3D build replays it.
    async function cutSurface(surfaceCut) {
      try {
        const result = await cutSurfaceAlongPlaneService({
          editor,
          ...surfaceCut,
          updateAnnotationFn: updateAnnotation,
        });
        console.log(
          `[threedDrawing] surface cut: ${result.kind}${result.annotationId ? ` ${result.annotationId}` : ""}`
        );
        if (result.kind === "NONE") {
          const message =
            noFaceCutByReasonS[result.reason] ??
            noFaceCutByReasonS.NOT_EDITABLE;
          dispatch(setToaster({ message, severity: "warning" }));
        }
      } catch (err) {
        console.error("[threedDrawing] surface cut failed", err);
        dispatch(
          setToaster({
            message: err?.message || faceCutFailedS,
            severity: "error",
          })
        );
      }
      finishCommit();
    }

    // « Découpe horizontale / verticale »: the line previewed on the hovered
    // face (FaceCutAxisOverlayThreed) cuts it.
    async function cutFaceAlongAxis() {
      const hover = getFaceCutAxisHover();
      if (hover?.surfaceCut) {
        lastAxisCutTimeRef.current = performance.now();
        await cutSurface(hover.surfaceCut);
        clearFaceCutHoverCache();
        return;
      }
      if (!hover?.chordWorld) return;
      if (hover.endsOnHole) {
        dispatch(
          setToaster({
            message: noFaceCutByReasonS.NOT_EDGE_TO_EDGE,
            severity: "warning",
          })
        );
        return;
      }
      lastAxisCutTimeRef.current = performance.now();
      await cutFace(hover.chordWorld);
      clearFaceCutHoverCache();
    }

    async function onFaceCutClick(snap) {
      const { inProgress } = getLiveDrawing();

      if (behavior === "RECTANGLE") {
        if (inProgress.length === 0) {
          // The anchor needs a face: the rectangle lives on its plane.
          if (!snap.faceNormal) {
            console.warn(
              "[threedDrawing] face cut rectangle anchor ignored: on no face"
            );
            return;
          }
          dispatch(pushDrawingVertex(toDrawingVertex(snap)));
          dispatch(setRectHasFirstPoint(true));
          return;
        }
        if (!(await cutRectangle(inProgress[0], snap.position))) {
          console.warn(
            "[threedDrawing] face cut rectangle 2nd click ignored: degenerate corners"
          );
        }
        return;
      }

      const newVertex = toDrawingVertex(snap);
      const last = inProgress[inProgress.length - 1];
      if (last && isSamePoint(last, newVertex)) {
        // Double click: ends the polyline there.
        if (behavior !== "SEGMENT" && inProgress.length >= 2) {
          await cutFace(inProgress);
        }
        return;
      }
      // A ";" series (polyline): its segments at once, then the next click
      // is free. The vertices keep the face of the last vertex (the cut
      // service finds the host through the nodeIds).
      const pathSeries =
        behavior !== "SEGMENT" && expandSeriesVertices(snap, last);
      if (pathSeries) {
        dispatch(
          appendDrawingVertices(
            pathSeries.map((v) => ({
              ...v,
              ...(last.nodeId ? { nodeId: last.nodeId } : {}),
              ...(last.faceNormal ? { faceNormal: last.faceNormal } : {}),
            }))
          )
        );
        releaseLengthConstraint();
        return;
      }
      // NB: while a length is typed the snap is always exactly that far from
      // `last`, so the double click / back-on-first-point closures cannot
      // trigger — Enter ends the polyline.
      if (last) releaseLengthConstraint();
      if (inProgress.length === 0) {
        dispatch(pushDrawingVertex(newVertex));
        return;
      }
      if (behavior === "SEGMENT") {
        await cutFace([...inProgress, newVertex]);
        return;
      }
      // Back on the first point: a loop, cut out of the face.
      if (inProgress.length >= 3 && isSamePoint(inProgress[0], newVertex)) {
        await cutFace(inProgress, { closed: true });
        return;
      }
      dispatch(pushDrawingVertex(newVertex));
    }

    function warnIfOffMainBaseMap(created) {
      if (!created || !mainBaseMapId || created.baseMapId === mainBaseMapId)
        return;
      console.warn(
        `[threedDrawing] annotation ${created.id} committed on base map ${created.baseMapId}, which is NOT the 2D-selected one (${mainBaseMapId}) — select that base map in 2D to see it`
      );
    }

    // `vertices` (POLYGON / surface / POLYLINE commits): the orbit / zoom
    // target moves onto the shape just drawn — its vertex closest to the
    // viewport centre — without moving the view.
    function finishCommit(vertices = null) {
      dispatch(cancelInProgressPolyline());
      if (vertices?.length) {
        const point = pickOrbitPointForDrawnVertices(
          vertices,
          editor?.sceneManager?.camera
        );
        if (point) {
          editor?.sceneManager?.controlsManager?.setRotationPivot?.(point, {
            keepCameraStill: true,
          });
        }
      }
      // Schedule a snap-index rebuild so the freshly-created annotation's
      // vertices/edges become snappable. Delay lets the db → liveQuery →
      // AnnotationsManager pipeline add the new mesh to the scene before we
      // re-traverse it.
      setTimeout(() => dispatch(bumpSnapIndexEpoch()), 350);
    }

    // Enter/Escape commit of the in-progress polyline (2D parity): POLYGON
    // templates need 3+ points and go through the face classification;
    // POLYLINE templates commit as an OPEN polyline from 2 points — CLOSED
    // (3+ points) when the path came back on its first point.
    // `points`: the path when it changed in this same step (a `*N` appended
    // by Enter) — `inProgressPolyline` is this render's snapshot.
    async function commitInProgressAsAnnotation({
      closed = false,
      points = null,
    } = {}) {
      if (!hasTemplate()) {
        console.warn(
          "[threedDrawing] commit skipped: no armed POLYGON/POLYLINE template"
        );
        return false;
      }
      const na = newAnnotationRef.current;
      const pts = points ?? inProgressPolyline;
      try {
        let created = null;
        if (na.type === "POLYGON" && pts.length >= 3) {
          created = await commitFace(pts);
        } else if (isLineDraftType(na.type) && pts.length >= (closed ? 3 : 2)) {
          created = await commitPolyline(pts, { closeLine: closed });
        } else {
          console.warn(
            `[threedDrawing] commit skipped: ${na.type} needs ${
              na.type === "POLYGON" || closed ? 3 : 2
            }+ points (got ${pts.length})`
          );
        }
        if (created) {
          console.log(
            `[threedDrawing] annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})${created.isMesh3d ? " (mesh sheet)" : ""}`
          );
          warnIfOffMainBaseMap(created);
          finishCommit(pts);
          return true;
        }
      } catch (err) {
        console.error("[threedDrawing] drawing commit failed", err);
      }
      return false;
    }

    // Typed X / Y rectangle dimensions are consumed by the rectangle (or
    // dropped with it): back to the "click the 1st corner" state.
    function releaseRectDims() {
      dispatch(clearRectDims());
      dispatch(setRectHasFirstPoint(false));
    }

    // The typed segment length is consumed by the point just placed: the
    // next segment is free again (2D parity, InteractionLayer).
    function releaseLengthConstraint() {
      if (store.getState().mapEditor.constraintBuffer) {
        dispatch(clearConstraintBuffer());
      }
    }

    // A ";" series typed while a chain is in progress: the vertices it
    // places in one click, collinear from `last` towards the previewed snap
    // (already rescaled to the series total, so only its direction is read).
    // They inherit the snap's plan / face (but not its vertex / edge
    // identity: constrainSnapToLength dropped it). Null when the buffer
    // holds a single value (or nothing): the caller places the snap itself.
    function expandSeriesVertices(snap, last) {
      if (!last || !snap?.position) return null;
      const parsed = parseConstraintLengths(
        store.getState().mapEditor.constraintBuffer
      );
      if (!parsed || parsed.lengths.length < 2) return null;
      const points = expandConstraintLengths3d({
        last,
        direction: snap.position,
        lengths: parsed.lengths,
      });
      if (points.length === 0) return null;
      return points.map((p) => {
        const vertex = toDrawingVertex({ ...snap, position: p });
        delete vertex.meshKey;
        delete vertex.nodeId;
        return vertex;
      });
    }

    // ";" chains several typed lengths ("6;0.2;2" → one click places that
    // many collinear segments, 2D parity): only for the N-click chains
    // (templated / template-less polyline, ruler, "Coupe face" polyline). A
    // cote, a 2-click segment and a disc / axis radius take one value (the
    // face axis cuts and rectangle never reach onLengthKey).
    function canChainLengths() {
      return (
        behavior !== "SEGMENT" &&
        !isCoteDraw() &&
        !isDiscDraw() &&
        !isAxisDraw() &&
        !isCircleRadiusDraw()
      );
    }

    // Typed segment length (2D parity): digits / "." / "," (and ";" for the
    // chains, canChainLengths) feed mapEditor.constraintBuffer
    // (SectionSegmentLengthConstraint + the cursor badge), DrawingOverlayThreed
    // rescales the preview to it (the series total) and the next click
    // consumes it (expandSeriesVertices for a series). Not for rectangles
    // (their second corner is the cursor). True when consumed.
    function onLengthKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (behavior === "RECTANGLE") return false;
      const accepted =
        e.key === ";" ? canChainLengths() : /^[0-9.,]$/.test(e.key);
      if (accepted) {
        e.preventDefault();
        dispatch(appendToConstraintBuffer(e.key === "," ? "." : e.key));
        return true;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        dispatch(deleteLastConstraintBuffer());
        return true;
      }
      return false;
    }

    // Arrow keys: ↑ / → / ↓ force the next point on a user axis through
    // the last vertex (the axis each arrow stands for follows the camera —
    // drawingMode.arrowAxes, published by DrawingOverlayThreed; the snap is
    // done there too), ← releases it. Only once a point is placed (the lock
    // is released by every click), for the flows anchored on a last vertex
    // (selectIsThreedAxisLockAvailable: not the rectangles, disc / axis,
    // face axis cuts) and never in walk mode (its arrows move the walker).
    // A "Coupe face" path follows the axis rabatted into its face: an axis
    // perpendicular to the face (Z on a slab) locks nothing. True when
    // consumed.
    function onAxisLockKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
      const dir = ARROW_KEY_DIRECTIONS[e.key];
      if (!dir) return false;
      const s = store.getState();
      if (!selectIsThreedAxisLockAvailable(s)) return false;
      const { inProgressPolyline: inProgress } = s.threedEditor.drawingMode;
      if (inProgress.length === 0) return false;
      e.preventDefault();
      if (e.repeat) return true;
      const axis =
        dir === "release" ? null : s.threedEditor.drawingMode.arrowAxes?.[dir];
      if (axis === undefined) return true;
      if (axis && isFaceCutDraw() && !isFaceCutLockableAxis(s, axis)) {
        return true;
      }
      if (s.threedEditor.drawingMode.axisLock !== axis) {
        dispatch(setDrawingAxisLock(axis));
      }
      return true;
    }

    // "Coupe face": whether the user axis `axisKey` has a direction in the
    // face's plane — the selected face, else the face the last vertex was
    // placed on (none known: any axis) — the overlay follows
    // (projectAxisDirInPlane).
    function isFaceCutLockableAxis(s, axisKey) {
      const { inProgressPolyline: inProgress } = s.threedEditor.drawingMode;
      const last = inProgress[inProgress.length - 1];
      const normal =
        resolveFaceCutLockedFace(s, editor)?.planeWorld?.normal ??
        last?.faceNormal ??
        null;
      if (!normal) return true;
      const axis = getUserAxesWorldDirections(
        s.threedEditor.axesSettings.yawDeg
      ).find((a) => a.key === axisKey);
      return Boolean(axis && projectAxisDirInPlane(axis.dir, normal));
    }

    // T (2D parity, InteractionLayer): the last placed point of a line
    // becomes an arc point, or a corner again — DrawingOverlayThreed curves
    // the band through it, the commit keeps it as a "circle" point. Not
    // before the first point, nor for the disc / axis flows. True when
    // consumed.
    function onArcToggleKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key !== "t" && e.key !== "T") return false;
      if (!isPolylineClickDraw() || isDiscDraw() || isAxisDraw()) return false;
      // A cut line has no arcs (its commit extends straight segments).
      if (newAnnotationRef.current?.type === "CUT_LINE") return false;
      if (getLiveDrawing().inProgress.length === 0) return false;
      e.preventDefault();
      if (!e.repeat) dispatch(toggleLastDrawingVertexType());
      return true;
    }

    // S (2D parity, InteractionLayer): flips the side of the band being
    // drawn (STRIP draft) — DrawingOverlayThreed redraws its preview from
    // the draft. True when consumed.
    function onStripFlipKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key !== "s" && e.key !== "S") return false;
      const na = newAnnotationRef.current;
      if (!isStripDraftFor3d(na, enabledDrawingMode)) return false;
      e.preventDefault();
      if (e.repeat) return true;
      const next = { ...na, stripOrientation: (na.stripOrientation ?? 1) * -1 };
      // The ref only syncs one render later.
      newAnnotationRef.current = next;
      dispatch(setNewAnnotation(next));
      return true;
    }

    // Keys of « Répétition du motif »: "*" opens the count (only with a
    // pattern to repeat: one segment at least, not closed), then digits / Backspace / Escape act on it —
    // not on the typed length. Enter is left to the callers (validate, then
    // end the path). True when consumed.
    // M (2D parity): focuses the « Marches » field of the drawing helper —
    // the count typed there is consumed by the next click. True when
    // consumed.
    function onStepsKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
      if (e.key !== "m" && e.key !== "M") return false;
      if (!isPatternRepeatDraw()) return false;
      e.preventDefault();
      if (!e.repeat) dispatch(requestStepsFocus());
      return true;
    }

    function onPatternRepeatKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (!isPatternRepeatDraw()) return false;
      if (e.key === "*") {
        if (getPatternSegmentCount(getLiveDrawing().inProgress) === 0) {
          return false;
        }
        e.preventDefault();
        dispatch(appendToPatternRepeatBuffer("*"));
        return true;
      }
      if (!store.getState().mapEditor.patternRepeatBuffer) return false;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        dispatch(appendToPatternRepeatBuffer(e.key));
        return true;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        dispatch(deleteLastPatternRepeatBuffer());
        return true;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        dispatch(clearPatternRepeatBuffer());
        return true;
      }
      // No typed length while a repetition is pending.
      if (/^[.,;]$/.test(e.key)) {
        e.preventDefault();
        return true;
      }
      return false;
    }

    // Keys of « Découpe horizontale / verticale »: digits type the cut
    // distance (mapEditor.constraintBuffer, shown in SectionFaceCutAxisConstraint),
    // S flips the side of the vertical cut, Enter cuts like a click. True
    // when consumed.
    function onFaceCutAxisKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (/^[0-9.,]$/.test(e.key)) {
        e.preventDefault();
        dispatch(appendToConstraintBuffer(e.key === "," ? "." : e.key));
        return true;
      }
      if (e.key === "Backspace") {
        e.preventDefault();
        dispatch(deleteLastConstraintBuffer());
        return true;
      }
      if ((e.key === "s" || e.key === "S") && faceCutAxis === "V") {
        if (!e.repeat) dispatch(toggleFaceCutSide());
        e.preventDefault();
        return true;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        enqueue(cutFaceAlongAxis);
        return true;
      }
      return false;
    }

    // Keys of a rectangle once its anchor is placed (2D rectangle parity,
    // InteractionLayer): the letter of a side (X / Y / Z — the user axis it
    // runs along, as shown on its badge and in the bottom bar) targets its
    // dimension, digits type it, "-" flips its sign, Backspace erases.
    // Shared by the template, "Dessin" and "Coupe face" rectangles. True
    // when consumed.
    function onRectangleDimsKey(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      const letter = e.key.length === 1 ? e.key.toUpperCase() : "";
      if (["X", "Y", "Z"].includes(letter)) {
        const sideAxes =
          getRectangleFrame()?.sideAxes ?? DEFAULT_RECT_SIDE_AXES;
        const side = sideAxes.indexOf(letter);
        // A letter of no side: X / Y are still consumed (they are rectangle
        // keys), Z is left to the other handlers.
        if (side < 0) {
          if (letter === "Z") return false;
          e.preventDefault();
          return true;
        }
        e.preventDefault();
        dispatch(setRectCurrentAxis(side === 0 ? "x" : "y"));
        dispatch(side === 0 ? setRectXBuffer("") : setRectYBuffer(""));
        return true;
      }
      const axis = store.getState().mapEditor.rectCurrentAxis;
      if (axis) {
        const isX = axis === "x";
        if (e.key === "-") {
          e.preventDefault();
          dispatch(isX ? toggleRectXBufferSign() : toggleRectYBufferSign());
          return true;
        }
        if (/^[0-9.,]$/.test(e.key)) {
          e.preventDefault();
          const char = e.key === "," ? "." : e.key;
          dispatch(isX ? appendToRectXBuffer(char) : appendToRectYBuffer(char));
          return true;
        }
        if (e.key === "Backspace") {
          e.preventDefault();
          dispatch(isX ? deleteLastRectXBuffer() : deleteLastRectYBuffer());
          return true;
        }
        if (e.key === " ") {
          e.preventDefault();
          return true;
        }
      }
      return false;
    }

    // "Coupe face" rectangle keys: the dims keys above, plus Enter which
    // cuts with the typed dimensions (a missing one follows the cursor).
    // True when consumed.
    async function onFaceCutRectangleKey(e) {
      if (onRectangleDimsKey(e)) return true;
      if (e.key === "Enter") {
        const { rectXBuffer, rectYBuffer } = store.getState().mapEditor;
        if (
          parseRectBuffer(rectXBuffer) == null &&
          parseRectBuffer(rectYBuffer) == null
        ) {
          return true; // nothing typed: the 2nd click commits
        }
        e.preventDefault();
        await enqueue(async () => {
          const { inProgress } = getLiveDrawing();
          const anchor = inProgress[0];
          // The free dimension follows the cursor (its last snap).
          const cursor = getLastSnap()?.position ?? anchor;
          if (!anchor) return;
          if (!(await cutRectangle(anchor, cursor))) {
            console.warn(
              "[threedDrawing] face cut rectangle Enter ignored: degenerate corners"
            );
          }
        });
        return true;
      }
      return false;
    }

    function onPointerDown(e) {
      // Orbit / pan around the point under the cursor: MainThreedEditor's
      // handlePointerDown stands aside while drawing (same pattern as the
      // brush). Prefer the snap shown under the marker — the point a click
      // would place — and fall back to the raycast under the cursor.
      const controlsManager = editor.sceneManager?.controlsManager;
      if (controlsManager?.isPivotGesture?.(e)) {
        const snapPosition = getLastSnap()?.position;
        // `event`: a pan remembers the snap as its anchor (ControlsManager).
        if (snapPosition) {
          controlsManager.setRotationPivot(snapPosition, { event: e });
        } else controlsManager.updateRotationPivotFromEvent?.(e);
      }
      if (e.button !== 0) return;
      downPosRef.current = { x: e.clientX, y: e.clientY };
      isDraggingRef.current = false;
    }

    function onPointerMove(e) {
      if (!downPosRef.current) return;
      const dx = Math.abs(e.clientX - downPosRef.current.x);
      const dy = Math.abs(e.clientY - downPosRef.current.y);
      if (dx > DRAG_THRESHOLD_PX || dy > DRAG_THRESHOLD_PX) {
        isDraggingRef.current = true;
      }
    }

    async function onPointerUp(e) {
      if (e.button !== 0) return;
      const wasDrag = isDraggingRef.current;
      downPosRef.current = null;
      isDraggingRef.current = false;
      if (wasDrag) return;

      const clickTime = performance.now();
      const snap = getLastSnap();
      // One decision line per click so a "nothing happened" report pinpoints
      // the exit taken (temporary diagnostics while the feature stabilizes).
      console.log("[threedDrawing] click", {
        snapKind: snap?.kind ?? null,
        snapBaseMapId: snap?.baseMapId ?? null,
        mainBaseMapId: mainBaseMapId ?? null,
        preferredBaseMapId,
        behavior: behavior ?? null,
        hasTemplate: hasTemplate(),
        type: newAnnotationRef.current?.type ?? null,
        points: inProgressPolyline.length,
        baseMapsCount: baseMaps?.length ?? 0,
      });
      // Axis cut: no drawn vertex, the hovered line is the cut.
      if (faceCutAxis) {
        if (clickTime - lastAxisCutTimeRef.current < DOUBLE_CLICK_MS) return;
        await enqueue(cutFaceAlongAxis);
        return;
      }
      // A pending `*N`: this click validates the repeated vertices only
      // (wherever it lands).
      if (
        isPatternRepeatDraw() &&
        store.getState().mapEditor.patternRepeatBuffer
      ) {
        if (isTemplatelessDraw()) await enqueue(applyPendingPatternRepeat);
        else applyPendingPatternRepeat();
        return;
      }
      // Cut line axis tool: the hovered chord is the line (no snap: the
      // drawing overlay is inert while an axis is armed).
      if (getCutLineAxis()) {
        await enqueue(commitCutLineAxisChord);
        return;
      }
      if (!snap?.position) {
        console.warn("[threedDrawing] click ignored: no snap under cursor");
        return;
      }

      if (isPointDraw()) {
        await enqueue(() => onPointClick(snap));
        return;
      }
      if (isCutAngleDraw()) {
        await enqueue(() => onCutAngleClick(snap));
        return;
      }
      if (isCutPlaneDraw()) {
        await enqueue(() => onCutPlaneClick(snap));
        return;
      }
      if (isSectionLineDraw()) {
        await enqueueClick(onSectionLineClick, snap, clickTime);
        return;
      }
      if (isCoteDraw()) {
        await enqueueClick(onCoteClick, snap, clickTime);
        return;
      }
      if (isRulerDraw()) {
        await enqueueClick(onRulerClick, snap, clickTime);
        return;
      }
      if (isFaceCutDraw()) {
        await enqueueClick(onFaceCutClick, snap, clickTime);
        return;
      }
      if (isTemplatelessDraw()) {
        await enqueueClick(onTemplatelessClick, snap, clickTime);
        return;
      }

      if (behavior === "RECTANGLE" && hasTemplate()) {
        if (inProgressPolyline.length === 0) {
          dispatch(pushDrawingVertex(toRectangleAnchor(snap)));
          dispatch(setRectHasFirstPoint(true));
          return;
        }
        // Second click: auto-commit the 4 corners previewed by the overlay
        // (2D parity — the RECTANGLE behavior never falls through to face
        // detection).
        const anchor = inProgressPolyline[0];
        const frame = getRectangleFrame();
        const corners = frame?.corners;
        if (!corners) {
          console.warn(
            "[threedDrawing] rectangle 2nd click ignored: degenerate corners"
          );
          return; // stay armed
        }
        releaseRectDims();
        const na = newAnnotationRef.current;
        const vertices = corners.map((c) => ({
          x: c.x,
          y: c.y,
          z: c.z,
          ...(anchor.baseMapId ? { baseMapId: anchor.baseMapId } : {}),
        }));
        try {
          // A POLYLINE template off its plan (a vertical rectangle): the
          // polyline commit would collapse the corner pairs sharing a plan
          // position into a 2-point line — the face commit encodes it as a
          // band instead.
          const asFace = na.type === "POLYGON" || !frame.onBaseMap;
          const created = asFace
            ? await commitFace(vertices)
            : await commitPolyline(vertices, { closeLine: true });
          if (created) {
            console.log(
              `[threedDrawing] rectangle annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})`
            );
            warnIfOffMainBaseMap(created);
            finishCommit(vertices);
          } else {
            console.warn(
              "[threedDrawing] rectangle commit returned null (see abort reason above)"
            );
          }
        } catch (err) {
          console.error("[threedDrawing] rectangle commit failed", err);
        }
        return;
      }

      // REVOLUTION_AXIS: the disc's two clicks — the centre must sit on a
      // HORIZONTAL base map plane (the axis is a plan row); the 2nd click
      // commits the axis and disarms the tool (one-shot, 2D parity).
      if (isAxisDraw()) {
        if (inProgressPolyline.length === 0) {
          if (!scopeId) {
            dispatch(
              setToaster({ message: axisNoScopeS, severity: "warning" })
            );
            return;
          }
          const horizontalBaseMaps = getHostBaseMaps().filter(
            (bm) => bm.orientation !== "VERTICAL"
          );
          const centerBaseMapId =
            snap.baseMapId ??
            (snap.faceNormal
              ? null
              : (resolveBaseMapForPoint(snap.position, horizontalBaseMaps, {
                  preferredBaseMapId,
                })?.baseMap?.id ?? null));
          const onHorizontalPlan =
            Boolean(centerBaseMapId) &&
            horizontalBaseMaps.some((bm) => bm.id === centerBaseMapId);
          if (!onHorizontalPlan) {
            dispatch(
              setToaster({ message: axisNotOnPlanS, severity: "warning" })
            );
            return;
          }
          dispatch(
            pushDrawingVertex(
              toDrawingVertex(snap, { baseMapId: centerBaseMapId })
            )
          );
          return;
        }
        const center = inProgressPolyline[0];
        const rim = snap.position;
        const radius = new Vector3(center.x, center.y, center.z).distanceTo(
          rim
        );
        if (!(radius > 1e-3)) return; // stay armed
        // The typed radius was applied to this point (preview snap): consumed.
        releaseLengthConstraint();
        try {
          const created = await commitAxis(center, {
            x: rim.x,
            y: rim.y,
            z: rim.z,
          });
          if (created) {
            console.log(
              `[threedDrawing] revolution axis created: ${created.id} on baseMap ${created.baseMapId}`
            );
            warnIfOffMainBaseMap(created);
            finishCommit();
            // One-shot tool (2D parity): clearing the 2D drawing state makes
            // the bridge close the 3D mode.
            dispatch(setEnabledDrawingMode(null));
            dispatch(setNewAnnotation({}));
          } else {
            console.warn("[threedDrawing] revolution axis commit refused", {
              hostId: center.baseMapId,
            });
          }
        } catch (err) {
          console.error("[threedDrawing] revolution axis commit failed", err);
        }
        return;
      }

      // DISC: 1st click = the centre (stamped with its plan, like a
      // rectangle anchor), 2nd click = a rim point on the centre's plane
      // (the overlay locks the plane and previews the circle) → commit.
      if (isDiscDraw()) {
        if (inProgressPolyline.length === 0) {
          dispatch(pushDrawingVertex(toRectangleAnchor(snap)));
          return;
        }
        const center = inProgressPolyline[0];
        const rim = snap.position;
        const radius = new Vector3(center.x, center.y, center.z).distanceTo(
          rim
        );
        if (!(radius > 1e-3)) return; // stay armed
        // The typed radius was applied to this point (preview snap): consumed.
        releaseLengthConstraint();
        try {
          const created = await commitDisc(center, {
            x: rim.x,
            y: rim.y,
            z: rim.z,
          });
          if (created) {
            console.log(
              `[threedDrawing] disc annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})`
            );
            warnIfOffMainBaseMap(created);
            finishCommit();
          }
        } catch (err) {
          console.error("[threedDrawing] disc commit failed", err);
        }
        return;
      }

      // Line / surface circle (centre / radius tool): the disc's two clicks,
      // committed as the 2D circle encoding (4 points S-C-S-C, closed).
      if (isCircleRadiusDraw() && hasTemplate()) {
        if (inProgressPolyline.length === 0) {
          dispatch(pushDrawingVertex(toRectangleAnchor(snap)));
          return;
        }
        const vertices = getCircleVertices(
          inProgressPolyline[0],
          snap.position
        );
        if (!vertices) return; // stay armed
        // The typed radius was applied to this point (preview snap): consumed.
        releaseLengthConstraint();
        try {
          const created =
            newAnnotationRef.current?.type === "POLYGON"
              ? await commitFace(vertices)
              : await commitPolyline(vertices, { closeLine: true });
          if (created) {
            console.log(
              `[threedDrawing] circle annotation created: ${created.id} on baseMap ${created.baseMapId} (listing ${created.listingId})`
            );
            warnIfOffMainBaseMap(created);
            finishCommit(vertices);
          } else {
            console.warn(
              "[threedDrawing] circle commit returned null (see abort reason above)"
            );
          }
        } catch (err) {
          console.error("[threedDrawing] circle commit failed", err);
        }
        return;
      }

      const newVertex = {
        x: snap.position.x,
        y: snap.position.y,
        z: snap.position.z,
        meshKey: snap.meshKey,
        snapKind: snap.kind,
        ...(snap.baseMapId ? { baseMapId: snap.baseMapId } : {}),
      };
      // Closure is explicit only (Enter / Escape, or a click back on the
      // first point): existing mesh vertices / edges never close the shape.
      const last = inProgressPolyline[inProgressPolyline.length - 1];
      if (last && isSamePoint(last, newVertex)) return; // no duplicate point
      // A ";" series: its segments at once, then the next click is free.
      const polylineSeries =
        behavior !== "SEGMENT" && expandSeriesVertices(snap, last);
      if (polylineSeries) {
        dispatch(appendDrawingVertices(polylineSeries));
        releaseLengthConstraint();
        return;
      }
      // The typed length was applied to this point (preview snap): consumed.
      // NB: while locked the point is always exactly that far from `last`,
      // so the back-on-first-point closure below cannot trigger — Enter ends.
      if (last) releaseLengthConstraint();
      if (
        inProgressPolyline.length >= 3 &&
        isSamePoint(inProgressPolyline[0], newVertex)
      ) {
        // Back on the first point: the contour is closed. One that commits
        // nothing stays as drawn (Escape discards it).
        await commitInProgressAsAnnotation({ closed: true });
        return;
      }
      // "Segment (2 clics)": the 2nd click ends the segment (2D parity —
      // InteractionLayer commits POLYLINE_SEGMENT at 2 points). The path is
      // passed explicitly: `inProgressPolyline` is this render's snapshot.
      if (behavior === "SEGMENT" && inProgressPolyline.length >= 1) {
        const committed = await commitInProgressAsAnnotation({
          points: [...inProgressPolyline, newVertex],
        });
        if (!committed) dispatch(cancelInProgressPolyline());
        return;
      }
      pushVertexWithSteps(snap, last, newVertex);
    }

    function onPointerCancel() {
      downPosRef.current = null;
      isDraggingRef.current = false;
    }

    async function onKeyDown(e) {
      if (["INPUT", "TEXTAREA"].includes(e.target?.tagName)) return;
      // « Plan de coupe »: the arrow-key axis lock, then its own keys —
      // nothing else of the polyline flow applies.
      if (isCutPlaneDraw()) {
        if (onAxisLockKey(e)) return;
        if (isCutAngleDraw()) onCutAngleKey(e);
        else onCutPlaneKey(e);
        return;
      }
      if (onCutLineAxisLetterKey(e)) return;
      // Cut line axis tool (X / Y / Z armed): its own keys, nothing drawn.
      if (getCutLineAxis()) {
        if (onCutLineAxisKey(e)) return;
      }
      if (isFaceCutDraw()) {
        if (faceCutAxis) {
          if (onFaceCutAxisKey(e)) return;
        } else if (behavior === "RECTANGLE") {
          if (
            inProgressPolyline.length === 1 &&
            (await onFaceCutRectangleKey(e))
          )
            return;
        } else {
          // Segment / polyline: the arrow-key axis lock and the typed
          // length, as for a 3D line.
          if (onAxisLockKey(e)) return;
          if (onLengthKey(e)) return;
        }
        if (e.key === "Enter") {
          if (behavior === "SEGMENT" || behavior === "RECTANGLE") return;
          await enqueue(async () => {
            const { inProgress } = getLiveDrawing();
            if (inProgress.length >= 2) await cutFace(inProgress);
          });
        } else if (e.key === "Escape") {
          // A cut is never made on Escape: the path is dropped (with the
          // typed dimensions / distance / length), then the typed value
          // alone, then the tool is left.
          const { constraintBuffer } = store.getState().mapEditor;
          if (inProgressPolyline.length > 0) {
            dispatch(cancelInProgressPolyline());
            dispatch(clearRectDims());
            dispatch(setRectHasFirstPoint(false));
            releaseLengthConstraint();
          } else if (constraintBuffer) {
            dispatch(clearConstraintBuffer());
          } else {
            dispatch(setEnabledDrawingMode(null));
            dispatch(setNewAnnotation({}));
          }
        }
        return;
      }
      // N cycles the normal axis of a template / "Dessin" rectangle's plane
      // (« Axe normal » of the drawing helper), before and after its anchor.
      if (
        behavior === "RECTANGLE" &&
        e.key.toLowerCase() === "n" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        if (!e.repeat) dispatch(cycleRectNormalAxis());
        return;
      }
      if (
        behavior === "RECTANGLE" &&
        inProgressPolyline.length === 1 &&
        onRectangleDimsKey(e)
      )
        return;
      if (onAxisLockKey(e)) return;
      if (onPatternRepeatKey(e)) return;
      if (onStepsKey(e)) return;
      if (onLengthKey(e)) return;
      if (onStripFlipKey(e)) return;
      if (onArcToggleKey(e)) return;
      if (isCoteDraw() || isSectionLineDraw()) {
        // Keys never commit a cote / section mark (the 2nd click does). Escape drops the
        // 1st point, then the typed length, then leaves the tool (template
        // or template-less: clearing the 2D drawing state makes the bridge
        // close the 3D mode).
        if (e.key !== "Escape") return;
        if (inProgressPolyline.length > 0) {
          dispatch(cancelInProgressPolyline());
          return;
        }
        if (store.getState().mapEditor.constraintBuffer) {
          dispatch(clearConstraintBuffer());
          return;
        }
        dispatch(setEnabledDrawingMode(null));
        dispatch(setNewAnnotation({}));
        return;
      }
      if (isRulerDraw()) {
        // Template-less key semantics for the chain (2D parity): Enter ends a
        // click-drawn chain; Escape ends it too, or discards a segment in
        // progress; with nothing drawn Escape drops the typed length, then
        // leaves the tool (template or template-less: clearing the 2D drawing
        // state makes the bridge close the 3D mode).
        if (e.key === "Enter") {
          if (behavior === "SEGMENT") return;
          await enqueue(async () => {
            // A pending `*N` is appended first, then the chain ends.
            applyPendingPatternRepeat();
            const { inProgress } = getLiveDrawing();
            if (inProgress.length >= 2) await endRuler(inProgress);
          });
        } else if (e.key === "Escape") {
          if (inProgressPolyline.length === 0) {
            if (store.getState().mapEditor.constraintBuffer) {
              dispatch(clearConstraintBuffer());
              return;
            }
            dispatch(setEnabledDrawingMode(null));
            dispatch(setNewAnnotation({}));
            return;
          }
          await enqueue(async () => {
            const { inProgress } = getLiveDrawing();
            if (!inProgress.length) return;
            const committed =
              behavior !== "SEGMENT" &&
              inProgress.length >= 2 &&
              (await endRuler(inProgress));
            if (!committed) dispatch(cancelInProgressPolyline());
          });
        }
        return;
      }
      if (isTemplatelessDraw()) {
        if (e.key === "Enter") {
          if (behavior === "RECTANGLE" || isCircleRadiusDraw()) return;
          await enqueue(async () => {
            // A pending `*N` is appended first, then the path ends.
            applyPendingPatternRepeat();
            const { inProgress } = getLiveDrawing();
            if (inProgress.length >= 2) await endPath(inProgress);
          });
        } else if (e.key === "Escape") {
          if (inProgressPolyline.length === 0) {
            // A typed length with nothing drawn: Escape only drops it (same
            // as the "Coupe face" axis).
            if (store.getState().mapEditor.constraintBuffer) {
              dispatch(clearConstraintBuffer());
              return;
            }
            dispatch(setEnabledDrawingMode(null));
            dispatch(setNewAnnotation({}));
            return;
          }
          // 2D parity: Escape mid-drawing ends a click-drawn path like Enter;
          // a segment / rectangle / circle centre in progress, or a path
          // that commits nothing, is discarded.
          await enqueue(async () => {
            const { inProgress } = getLiveDrawing();
            if (!inProgress.length) return;
            const committed =
              behavior !== "SEGMENT" &&
              behavior !== "RECTANGLE" &&
              !isCircleRadiusDraw() &&
              inProgress.length >= 2 &&
              (await endPath(inProgress));
            if (!committed) dispatch(cancelInProgressPolyline());
            if (behavior === "RECTANGLE") releaseRectDims();
          });
        }
        return;
      }
      if (e.key === "Enter") {
        // Rectangle / segment / disc / axis / circle: keys never commit (2D
        // parity — the 2nd click does).
        if (
          behavior === "RECTANGLE" ||
          behavior === "SEGMENT" ||
          isDiscDraw() ||
          isAxisDraw() ||
          isCircleRadiusDraw()
        )
          return;
        // A pending `*N` is appended first, then the path ends.
        const repeatedPath = applyPendingPatternRepeat();
        const committed = await commitInProgressAsAnnotation({
          points: repeatedPath,
        });
        if (!committed) dispatch(flushInProgressAsTrait3D());
      } else if (e.key === "Escape") {
        if (inProgressPolyline.length > 0) {
          if (behavior === "RECTANGLE") {
            dispatch(cancelInProgressPolyline());
            releaseRectDims();
            return;
          }
          // Disc / axis / circle: Escape drops the centre (nothing
          // committable yet).
          if (isDiscDraw() || isAxisDraw() || isCircleRadiusDraw()) {
            dispatch(cancelInProgressPolyline());
            return;
          }
          // 2D parity: Escape mid-drawing commits too; an uncommittable
          // polyline (too few points, no template...) is discarded instead.
          const committed = await commitInProgressAsAnnotation();
          if (!committed) dispatch(cancelInProgressPolyline());
          return;
        }
        // A typed length with nothing drawn: Escape only drops it.
        if (store.getState().mapEditor.constraintBuffer) {
          dispatch(clearConstraintBuffer());
          return;
        }
        const na = newAnnotationRef.current;
        if (na?.annotationTemplateId || isAxisDraw()) {
          // Template-driven mode (or the template-less axis), nothing in
          // progress: exit entirely by clearing the 2D drawing state (the
          // bridge deactivates the mode).
          dispatch(setEnabledDrawingMode(null));
          dispatch(setNewAnnotation({}));
        } else {
          dispatch(cancelInProgressPolyline());
        }
      }
    }

    dom.addEventListener("pointerdown", onPointerDown);
    dom.addEventListener("pointermove", onPointerMove);
    dom.addEventListener("pointerup", onPointerUp);
    dom.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
      dom.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    active,
    inProgressPolyline,
    baseMaps,
    mainBaseMapId,
    preferredBaseMapId,
    projectId,
    scopeId,
    listingId,
    enabledDrawingMode,
    dispatch,
  ]);
}
