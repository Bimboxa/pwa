import { useEffect, useMemo, useRef } from "react";

import { useDispatch, useSelector, useStore } from "react-redux";
import { Vector3 } from "three";

import {
  setWalkModeActive,
  setWalkModeCollisionsEnabled,
} from "Features/threedEditor/threedEditorSlice";
import { setBaseMapsScanMode } from "Features/viewers/viewersSlice";
import { setNewAnnotation } from "Features/annotations/annotationsSlice";
import { setSelectedListingId } from "Features/listings/listingsSlice";
import {
  setEdgeScopeMode,
  setEnabledDrawingMode,
  setMeshBrushCreateAnnotation,
  setMeshBrushFaceScopeMode,
  setMeshBrushPartMode,
} from "Features/mapEditor/mapEditorSlice";
import { setScaleFigurePosition } from "Features/scaleFigure/scaleFigureSlice";
import {
  selectDrawingToolsEditor,
  selectIsMeshBrushActive,
  selectIsMeshBrushTemplateless,
  selectMeshBrushPartType,
} from "Features/meshPaint/utils/meshBrushSelectors";
import { BASE_MAPS_SCAN_MODE_OPTIONS } from "Features/baseMaps/constants/baseMapsScanMode";

import useAnnotationTemplates from "Features/annotations/hooks/useAnnotationTemplates";
import useCreateAnnotation from "Features/annotations/hooks/useCreateAnnotation";
import { resolveDrawingShape } from "Features/annotations/constants/drawingShapeConfig";
import getNewAnnotationPropsFromAnnotationTemplate from "Features/annotations/utils/getNewAnnotationPropsFromAnnotationTemplate";
import useBaseMaps from "Features/baseMaps/hooks/useBaseMaps";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import useMainBaseMap from "Features/mapEditor/hooks/useMainBaseMap";
import { selectIsRectOpeningActive } from "Features/threedRectOpening/rectOpeningSlice";
import { getTemplatelessDraft } from "Features/mapEditor/utils/startTemplatelessDraw";
import { getTemplatelessDraftKey } from "Features/annotations/utils/templatelessAnnotations";
import { DRAWING_TOOLS_EDITOR_3D } from "Features/mapEditor/utils/filterDrawingToolsForEditor";
import { EDGE_SCOPE_MODES } from "Features/meshPaint/constants/edgeScopeModes";
import { FACE_SCOPE_CYCLE } from "Features/meshPaint/constants/faceScopeModes";
import {
  MESH_PAINT_PART_TYPES,
  WALK_BRUSH_TOOL_KEY,
} from "Features/meshPaint/constants/meshPaintConstants";
import { shootWalkBrush } from "Features/meshPaint/js/walkBrushBridge";
import {
  canTemplatePaint,
  isWalkBrushDrawingMode,
} from "Features/meshPaint/utils/meshBrushTools";
import commitDrawnCoteService from "Features/threedDrawing/services/commitDrawnCoteService";
import { selectEffectiveViewerKey } from "Features/viewers/utils/effectiveViewerKey";
import { isThreedFamilyViewerKey } from "Features/viewers/utils/threedViewerKeys";
import { selectPdfEditorOpen } from "Features/pdfEditor/pdfEditorSlice";
import { prepareScene3dPicking } from "Features/scene3d/services/intersectScene3d";
import createScene3dGroundSampler from "Features/scene3d/utils/createScene3dGroundSampler";
import createLocalScanGroundSampler from "Features/localScans/utils/createLocalScanGroundSampler";
import { ensureLocalScanHeightMap } from "Features/localScans/services/localScanHeightMapService";
import { getLocalScanHeightSceneId } from "Features/localScans/utils/localScanHeightSceneId";
import {
  ensureScene3dHeightMap,
  getScene3dHeightMap,
} from "Features/scene3d/services/scene3dHeightMapStore";
import {
  DEFAULT_WALK_TOOL,
  PAINT_WALK_TOOL,
  emitShoot,
  getNextWalkTool,
  resetShoot,
} from "Features/threedMesh/services/shootAimStore";
import {
  pickWorldHitAtNdc,
  getMuzzleOrigin,
} from "Features/threedMesh/services/shootPick";
import { createShootSprayController } from "Features/threedMesh/services/shootSprayController";
import { getSplatLayer } from "Features/threedMesh/services/shootSplatsLayer";

import WalkModeController from "../js/WalkModeController";
import { createWalkCollisionProbe } from "../services/walkCollisionProbe";
import { createWalkMeasureController } from "../services/walkMeasureController";
import { createWalkOrthoRay } from "../services/walkOrthoRay";
import createLocalScanRayPicker from "Features/localScans/services/createLocalScanRayPicker";
import createScanPlanePulse from "Features/localScans/services/createScanPlanePulse";
import { getActiveThreedEditor } from "../services/threedEditorRegistry";
import { WALK_MODE_TOGGLE_KEY, toggleWalkMode } from "../utils/walkModeToggle";

// + / - nozzle-aperture step, per keydown (incl. OS key-repeat while held).
// Multiplicative: the clamp range spans two orders of magnitude, a single
// tap gives a visible ±20% and holding ~1.3 s sweeps the whole range.
const SPREAD_STEP_FACTOR = 1.2;
// HUD crosshair-to-target distance refresh (same center raycast as the
// spray aim and the measure preview; 10 Hz is plenty for a readout).
const TARGET_DIST_POLL_MS = 100;
// Same readout on the local point clouds (worker search over the cloud).
const SCAN_DIST_POLL_MS = 250;
// Eyes of the scale figure, as a fraction of its height (1.70 m for the
// default 1.80 m character — the walker's own eye height).
const FIGURE_EYES_RATIO = 1.7 / 1.8;
// « 1ère personne » memory of the session: the template the walk was last
// started from (the one G goes back to when nothing else designates one),
// and the template-less type last used (Surface by default: a face is what
// the crosshair meets first).
let lastWalkBrushTemplateId = null;
let lastWalkBrushShape = "POLYGON";
// E on the paint tool, edge mode: segment → continuous → whole annotation.
const EDGE_SCOPE_CYCLE = [
  EDGE_SCOPE_MODES.SEGMENT,
  EDGE_SCOPE_MODES.CONTINUOUS,
  EDGE_SCOPE_MODES.ANNOTATION,
];

const isEditableTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    el.isContentEditable
  );
};

// First-person walk mode (P in the 3D viewer, see walkModeToggle). Bridges
// Redux to the imperative WalkModeController: P toggles walkMode.active, the
// controller owns the camera while active, Space is the primary action of
// the current walk tool (O switches): the paint tool paints the part under
// the crosshair with the armed brush, the concrete lance streams toward the
// screen center (crosshair in ShootLanceOverlayThreed), the measure tool
// shoots two points and draws an ephemeral dimension between them.
//
// Scale figure (« Personnage » shown): the walk starts in its eyes (the
// camera flies there, the card is hidden meanwhile) and, on exit, the figure
// is moved to where the walker stands.
//
// Paint tool = the brush of Features/meshPaint in aim mode
// (useMeshBrushPointerHandlers), offered while a brush is armed and then the
// tool on entry: the « Pinceau » already armed, or « 1ère personne »
// (WALK_BRUSH) — armed from the template's tools (which enters the walk), or
// armed here on entry (Dessin module, nothing armed) WITHOUT template: a
// shot then creates an annotation « sans gabarit » on the part aimed at, a
// Surface on a face or a Ligne on an edge. Leaving the walk disarms « 1ère
// personne » (the « Pinceau » stays armed). Keys: F face / edge (without
// template: Surface / Ligne), E extent of a shot, A « Créer une annotation »
// (always on without template), G « sans gabarit » ↔ the template — the one
// the walk was started from, else the one shown in the Dessin panel, else
// the last one used.
export default function useWalkMode() {
  const dispatch = useDispatch();
  const store = useStore();

  const walkActive = useSelector((s) => s.threedEditor.walkMode.active);
  const enabledDrawingMode = useSelector((s) => s.mapEditor.enabledDrawingMode);
  const isThreedViewer = useSelector((s) =>
    isThreedFamilyViewerKey(selectEffectiveViewerKey(s))
  );
  const mainBaseMap = useMainBaseMap();

  const controllerRef = useRef(null);

  // Persisting the laser-meter shots as COTE annotations: the Cote template
  // of the selected listing when it has one, else a templateless cote bound
  // to the scope + the host base map (commitDrawnCoteService). Read through
  // a ref at shot time (the controller effect must not re-run on them).
  const projectId = useSelector((s) => s.projects.selectedProjectId);
  const listingId = useSelector((s) => s.listings.selectedListingId);
  const scopeId = useSelector((s) => s.scopes.selectedScopeId);
  const activeLayerId = useSelector((s) => s.layers?.activeLayerId);
  const draftPropsByTemplateId = useSelector(
    (s) => s.mapEditor.draftPropsByTemplateId
  );
  const baseMaps = useBaseMaps()?.value;
  const listingTemplates = useAnnotationTemplates({
    filterByListingId: listingId,
  });
  const createAnnotation = useCreateAnnotation();
  // Every template of the scope: the one « 1ère personne » is armed for.
  const allTemplates = useAnnotationTemplates();
  const coteCommitRef = useRef(null);
  coteCommitRef.current = {
    allTemplates,
    projectId,
    listingId,
    scopeId,
    activeLayerId,
    draftPropsByTemplateId,
    baseMaps,
    listingTemplates,
    createAnnotation,
    mainBaseMap,
  };

  // Ground = the selected baseMap plane. Prefer the live group's world Y
  // (reflects an in-flight gizmo move); fall back to the persisted transform.
  // VERTICAL baseMaps are walls, not floors — walk on the world ground then.
  // Photo baseMaps have no plane in the scene at all — world ground too.
  let groundY = 0;
  const transform = getBaseMapTransform(mainBaseMap);
  if (
    mainBaseMap &&
    !mainBaseMap.isPhoto &&
    transform.orientation === "HORIZONTAL"
  ) {
    const group =
      getActiveThreedEditor()?.sceneManager?.imagesManager?.getGroup?.(
        mainBaseMap.id
      );
    groundY = group
      ? group.getWorldPosition(new Vector3()).y
      : transform.position.y;
  }
  const groundYRef = useRef(groundY);
  groundYRef.current = groundY;

  // Scan base map: walk on the scan relief (height map) rather than on its
  // plane. The sampler reads the height map lazily — null (still loading,
  // outside the zone, empty cell) falls back to the plane in the controller.
  const sceneId = mainBaseMap?.scene3d?.sceneId ?? null;
  // Base map projected from a local point cloud: its Zmap (height map in
  // the base map frame) is the ground, shown or not, as long as the base
  // map's « Zmap pour le raycaster » switch is on (default) — else the
  // plane.
  const localScanSceneId =
    !sceneId &&
    mainBaseMap?.localScan?.resourceId &&
    mainBaseMap.localScan.zMapRaycast !== false
      ? getLocalScanHeightSceneId(mainBaseMap.id)
      : null;
  const groundSampler = useMemo(() => {
    if (transform.orientation !== "HORIZONTAL") return null;
    if (localScanSceneId)
      return createLocalScanGroundSampler({
        transform,
        planeY: groundY,
        getHeightMap: () => getScene3dHeightMap(localScanSceneId),
      });
    if (!sceneId) return null;
    return createScene3dGroundSampler({
      baseMap: mainBaseMap,
      transform,
      planeY: groundY,
      getHeightMap: () => getScene3dHeightMap(sceneId),
    });
    // The transform is rebuilt every render: key on its scalar parts.
  }, [
    sceneId,
    localScanSceneId,
    mainBaseMap,
    groundY,
    transform.orientation,
    transform.angleDeg,
    transform.position.x,
    transform.position.z,
  ]);
  const groundSamplerRef = useRef(groundSampler);
  groundSamplerRef.current = groundSampler;

  // Make the height map of the scan available while walking (rasterized at
  // import; rebuilt once for older scans — see scene3dHeightMapStore).
  useEffect(() => {
    if (!walkActive) return;
    if (localScanSceneId) {
      ensureLocalScanHeightMap(mainBaseMap);
      return;
    }
    if (!sceneId) return;
    ensureScene3dHeightMap(sceneId, {
      bbox: mainBaseMap?.scene3d?.bbox,
      projectId: mainBaseMap?.projectId,
    });
  }, [walkActive, sceneId, localScanSceneId, mainBaseMap]);

  // P hotkey — only while a 3D-family viewer is effectively displayed.
  // Registered at mount, i.e. BEFORE the controller's capture listeners: P
  // reaches this toggle first and exits the mode too.
  useEffect(() => {
    if (!isThreedViewer) return;

    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.repeat) return;
      if (isEditableTarget(e.target)) return;
      if (e.key.toLowerCase() !== WALK_MODE_TOGGLE_KEY) return;
      const s = store.getState();
      // The PDF editor layer covers the 3D editor: no pointer lock under it.
      if (selectPdfEditorOpen(s)) return;
      // A live 3D draw owns its letters — but P always leaves the walk
      // (the brush stays armed while walking).
      if (s.mapEditor.enabledDrawingMode && !s.threedEditor.walkMode.active)
        return;
      // « Ouverture rectangulaire » owns P too (its depth).
      if (selectIsRectOpeningActive(s) && !s.threedEditor.walkMode.active)
        return;

      toggleWalkMode({ store, dispatch });
      e.preventDefault();
      e.stopImmediatePropagation();
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isThreedViewer, store, dispatch]);

  // Safety: leaving the 3D viewer (or unmounting) while walking exits walk
  // mode; the controller effect's cleanup does the actual teardown.
  useEffect(() => {
    if (!isThreedViewer && walkActive) dispatch(setWalkModeActive(false));
  }, [isThreedViewer, walkActive, dispatch]);

  // « 1ère personne » tool (WALK_BRUSH) ↔ walk mode: arming the tool enters
  // the walk (still inside the click / key gesture: discrete events flush
  // their effects synchronously, and a click on the canvas re-acquires a
  // refused pointer lock), leaving the walk disarms it. Armed without a
  // walk at mount (stale state): disarmed.
  const walkBrushSyncRef = useRef(null);
  useEffect(() => {
    const prev = walkBrushSyncRef.current;
    walkBrushSyncRef.current = { walkActive, mode: enabledDrawingMode };
    if (!isWalkBrushDrawingMode(enabledDrawingMode) || walkActive) return;
    const justArmed = prev && !isWalkBrushDrawingMode(prev.mode);
    const canWalk = isThreedViewer && !selectPdfEditorOpen(store.getState());
    if (justArmed && !prev.walkActive && canWalk) {
      toggleWalkMode({ store, dispatch });
      return;
    }
    dispatch(setEnabledDrawingMode(null));
    dispatch(setNewAnnotation({}));
  }, [walkActive, enabledDrawingMode, isThreedViewer, store, dispatch]);

  // Controller lifecycle. Must NOT depend on the baseMap: re-running the
  // effect would bounce the pointer lock — ground changes flow through
  // setGroundY below instead.
  useEffect(() => {
    if (!walkActive) return;
    const editor = getActiveThreedEditor();
    const sceneManager = editor?.sceneManager;
    if (!sceneManager?.controlsManager?.cameraControls) {
      dispatch(setWalkModeActive(false));
      return;
    }

    const spray = createShootSprayController({
      editor,
      sceneManager,
      // Walk-mode jet: high-pressure resin stream — needle-thin grey
      // droplets at the nozzle exit that bloom toward the impact, in a very
      // tight cone, nearly straight to the target.
      options: {
        particleCount: 1200,
        particleSizeStart: 0.012,
        particleSizeEnd: 0.09,
        spreadDeg: 0.8,
        gravityY: -1,
        crossingTimeS: 0.18,
        color: 0x8d8d8d,
        opacity: 0.9,
        // Droplets landing on a face leave in-memory paint dots (write on
        // the walls!); nothing persisted, cleared on reload.
        leaveSplats: true,
        splatSize: 0.06,
      },
    });
    const measure = createWalkMeasureController({ sceneManager, editor });
    // Local point clouds (Scan 3D) answer no raycast: the laser meter picks
    // them through their own workers, with the plane of the shot.
    const scanPicker = createLocalScanRayPicker({ sceneManager });
    let scanShotPending = false,
      walkDisposed = false,
      stopScanPulse = null;
    // Ground + obstacles of the scene geometry (base map planes, annotation
    // solids, mailles). Built before enter() so the landing already targets
    // the right surface; refreshed by the controller's tick afterwards.
    const collisionProbe = createWalkCollisionProbe({ sceneManager });
    collisionProbe.refresh();

    // A live template the brush can paint with (Surface / Ligne), by id.
    const findPaintableTemplate = (id) =>
      (id &&
        (coteCommitRef.current?.allTemplates ?? []).find(
          (t) => t.id === id && !t.deletedAt && canTemplatePaint(t)
        )) ||
      null;
    // Arms « 1ère personne » for a template (same draft as its tools)…
    const armTemplate = (template) => {
      dispatch(setSelectedListingId(template.listingId));
      dispatch(
        setNewAnnotation(
          getNewAnnotationPropsFromAnnotationTemplate(
            template,
            coteCommitRef.current?.draftPropsByTemplateId?.[template.id]
          )
        )
      );
      dispatch(setEnabledDrawingMode(WALK_BRUSH_TOOL_KEY));
    };
    // … or without template, on a Surface ("POLYGON": faces) or a Ligne
    // ("POLYLINE": edges) — the draft of the « Dessin » tool.
    const armTemplateless = (shape) => {
      lastWalkBrushShape = shape;
      // The part follows the type: Surface → face, Ligne → edge.
      dispatch(setMeshBrushPartMode("AUTO"));
      const remembered =
        store.getState().mapEditor.draftPropsByTemplateId?.[
          getTemplatelessDraftKey(shape)
        ];
      dispatch(
        setNewAnnotation({
          ...getTemplatelessDraft(shape, remembered, { drawn: true }),
          type: shape,
        })
      );
      dispatch(setEnabledDrawingMode(WALK_BRUSH_TOOL_KEY));
    };

    // Template G goes to: the one the walk is started from (brush armed
    // with it), else the one shown in the Dessin panel, else the last one.
    // Nothing armed, Dessin module: « 1ère personne » without template.
    const entryState = store.getState();
    let walkTemplateId = null;
    if (selectIsMeshBrushActive(entryState)) {
      walkTemplateId =
        entryState.annotations.newAnnotation?.annotationTemplateId ?? null;
      if (walkTemplateId) lastWalkBrushTemplateId = walkTemplateId;
    } else if (
      !entryState.mapEditor.enabledDrawingMode &&
      selectDrawingToolsEditor(entryState) === DRAWING_TOOLS_EDITOR_3D
    ) {
      walkTemplateId =
        (
          findPaintableTemplate(entryState.panelDrawing?.detailTemplateId) ??
          findPaintableTemplate(lastWalkBrushTemplateId)
        )?.id ?? null;
      armTemplateless(lastWalkBrushShape);
    }

    // Walk tool, walk-local (reset on every entry): the paint tool when a
    // brush is armed, else the laser meter. Mirrored into the shootAimStore
    // for the HUD / weapon image / the brush (aim mode only under PAINT).
    let paintAvailable = selectIsMeshBrushActive(store.getState());
    let tool = paintAvailable ? PAINT_WALK_TOOL : DEFAULT_WALK_TOOL;

    // Collisions are a Redux setting (off by default, C toggles it); the
    // controller's "free climb" is its negation.
    const freeClimb = !store.getState().threedEditor.walkMode.collisionsEnabled;

    // Seed the HUD (ShootLanceOverlayThreed) before any key press.
    resetShoot();
    emitShoot({
      ...spray.getJetState(),
      tool,
      paintAvailable,
      paintHasTemplate: Boolean(walkTemplateId),
      freeClimb,
    });

    // The brush disarmed / armed mid-walk: the paint tool follows.
    const unsubscribeBrush = store.subscribe(() => {
      const available = selectIsMeshBrushActive(store.getState());
      if (available === paintAvailable) return;
      paintAvailable = available;
      if (!available && tool === PAINT_WALK_TOOL) tool = DEFAULT_WALK_TOOL;
      emitShoot({ paintAvailable, tool });
    });

    // Scale figure shown: the walk starts in its eyes and brings it along.
    const figureManager = sceneManager.scaleFigureManager;
    const figureFeet = figureManager?.isShown()
      ? figureManager.getPosition()
      : null;
    const figure = figureFeet
      ? {
          feet: figureFeet,
          eyeHeight: figureManager.heightM * FIGURE_EYES_RATIO,
        }
      : null;

    // Point under the screen-center crosshair (real surface — meshes AND
    // scan base maps — or void). The scan picking data is built on demand
    // (first pick); start it right away so the first shots land on the scan.
    prepareScene3dPicking(editor);
    const centerPick = () =>
      pickWorldHitAtNdc({ sceneManager, ndcX: 0, ndcY: 0, editor });

    // Cotes persisted during this walk (+ the ephemeral copies of the shots
    // that could not be persisted).
    let cotesCreated = 0;
    const emitMeasureState = () => {
      const st = measure.getState();
      emitShoot({
        measureHasStart: !!st.startPoint,
        measureCount: cotesCreated + st.measures.length,
      });
    };

    // Second shot → COTE annotation. Template props: the listing's Cote
    // template (with its remembered toolbar edits) or a templateless draft.
    const persistCote = async ({ a, b }, hitA, hitB) => {
      const ctx = coteCommitRef.current;
      if (!ctx?.projectId || !ctx.baseMaps?.length) return null;
      const coteTemplate = (ctx.listingTemplates ?? []).find(
        (t) => resolveDrawingShape(t) === "COTE"
      );
      const templateProps = coteTemplate
        ? {
            ...getNewAnnotationPropsFromAnnotationTemplate(
              coteTemplate,
              ctx.draftPropsByTemplateId?.[coteTemplate.id]
            ),
            type: "COTE",
          }
        : { ...getTemplatelessDraft("COTE"), type: "COTE" };
      const toPoint = (v, hit) => ({
        x: v.x,
        y: v.y,
        z: v.z,
        ...(hit?.baseMapId ? { baseMapId: hit.baseMapId } : {}),
      });
      return commitDrawnCoteService({
        a: toPoint(a, hitA),
        b: toPoint(b, hitB),
        baseMaps: ctx.baseMaps,
        projectId: ctx.projectId,
        listingId: coteTemplate ? ctx.listingId : null,
        scopeId: ctx.scopeId,
        templateProps,
        layerId: coteTemplate ? (ctx.activeLayerId ?? null) : null,
        createAnnotationFn: ctx.createAnnotation,
        preferredBaseMapId: ctx.mainBaseMap?.id ?? null,
      });
    };
    let firstHit = null;

    // Shift held after the first point: the measure leaves it along a
    // half-axis of the displayed frame (± X / Y / Z of the gizmo) and stops
    // on the first surface met along that fixed ray, the aim only picking
    // the half-axis (walkOrthoRay). The end point therefore stays put while
    // the crosshair sweeps the same way; the preview takes the axis colour.
    let shiftHeld = false;
    const onShift = (event) => {
      if (event.key === "Shift") shiftHeld = event.type === "keydown";
    };
    const onBlur = () => {
      shiftHeld = false;
    };
    window.addEventListener("keydown", onShift, true);
    window.addEventListener("keyup", onShift, true);
    window.addEventListener("blur", onBlur);
    const orthoRay = createWalkOrthoRay({
      sceneManager,
      editor,
      scanPicker,
      getYawDeg: () => store.getState().threedEditor.axesSettings?.yawDeg ?? 0,
    });

    // One laser meter shot = one point, only on a real surface (the void is
    // not measurable); the second one persists the cote.
    const shootMeasure = (hit) => {
      if (!hit.isHit) return;
      const pair = measure.shoot(hit.point);
      orthoRay.reset();
      if (!pair) {
        firstHit = hit;
      } else {
        const hitA = firstHit;
        firstHit = null;
        persistCote(pair, hitA, hit)
          .then((created) => {
            if (!created) return;
            // Rendered by ThreedCoteAnnotations from now on.
            measure.removeLast();
            cotesCreated += 1;
            emitMeasureState();
          })
          .catch((err) => console.error("[walkMode] cote commit failed", err));
      }
      emitShoot({ measureLiveM: null });
      emitMeasureState();
    };

    // Live aim of the stream, re-read every frame while Space is held.
    // Origin: with the RPG image displayed, the jet exits its nozzle —
    // measure the on-screen image rect (robust to resize and to the CSS
    // tilt) and place the muzzle at the configured anchor
    // (features.walkMode.muzzleAnchor, fractions of the image rect from its
    // top-left). Fallback: the bottom-center muzzle of the SVG lance.
    // Target: the point under the screen-center crosshair.
    const getStreamAim = () => {
      const { point: target, isHit } = centerPick();
      if (!target) return null;
      const walkConfig = store.getState().appConfig.value?.features?.walkMode;
      const weaponEl = document.querySelector('[data-walk-rpg-weapon="true"]');
      const canvasRect =
        sceneManager.renderer.domElement.getBoundingClientRect();
      let origin = null;
      if (weaponEl && canvasRect.width && canvasRect.height) {
        const anchor = walkConfig?.muzzleAnchor ?? {};
        const anchorX = Number.isFinite(anchor.x) ? anchor.x : 0.2;
        const anchorY = Number.isFinite(anchor.y) ? anchor.y : 0.12;
        const weaponRect = weaponEl.getBoundingClientRect();
        const px = weaponRect.left + anchorX * weaponRect.width;
        const py = weaponRect.top + anchorY * weaponRect.height;
        origin = getMuzzleOrigin(sceneManager, {
          ndcX: ((px - canvasRect.left) / canvasRect.width) * 2 - 1,
          ndcY: -((py - canvasRect.top) / canvasRect.height) * 2 + 1,
          dist: 0.8,
        });
      }
      if (!origin) origin = getMuzzleOrigin(sceneManager);
      return { origin, target, targetIsSurface: isHit };
    };

    const controller = new WalkModeController({
      sceneManager,
      groundY: groundYRef.current,
      sampleGroundY: groundSamplerRef.current,
      collisionProbe,
      freeClimb,
      onRequestExit: () => dispatch(setWalkModeActive(false)),
      // Space pressed. Lance: continuous jet while held, the recoil/shake
      // animation of the weapon overlay runs for the whole hold (firingUntil
      // far ahead, reset on release). Measure: shootMeasure, after the
      // local point clouds were searched when some are displayed.
      onPrimaryStart: () => {
        if (tool === PAINT_WALK_TOOL) {
          // The brush in aim mode paints / removes the part aimed at.
          shootWalkBrush();
          return;
        }
        if (tool === "MEASURE") {
          if (scanShotPending) return;
          // Shift + Space: the point at the end of the axis ray aimed at
          // (nothing there → no shot).
          const start = shiftHeld ? measure.getState().startPoint : null;
          const axis = start && orthoRay.getAxis(start, readAim().point);
          if (axis) {
            scanShotPending = true;
            orthoRay
              .resolve(start, axis)
              .then((result) => {
                if (walkDisposed || tool !== "MEASURE" || !result) return;
                if (measure.getState().startPoint !== start) return;
                shootMeasure({
                  point: result.end,
                  isHit: true,
                  isScan: !!result.hit.isScan,
                  baseMapId: result.hit.baseMapId ?? null,
                  normal: result.hit.normal ?? null,
                });
              })
              .finally(() => {
                scanShotPending = false;
              });
            return;
          }
          const hit = centerPick();
          if (!scanPicker.hasDisplayedScans()) {
            shootMeasure(hit);
            return;
          }
          // A scan point nearer than the surface hit wins; its plane
          // (horizontal / vertical when close) pulses in the HUD color.
          scanShotPending = true;
          scanPicker
            .pick()
            .then((scanHit) => {
              if (walkDisposed || tool !== "MEASURE") return;
              const meshDistance = hit.isHit
                ? sceneManager.camera.position.distanceTo(hit.point)
                : Infinity;
              if (!scanHit || scanHit.distance >= meshDistance) {
                shootMeasure(hit);
                return;
              }
              stopScanPulse?.();
              stopScanPulse = createScanPlanePulse({
                parent: sceneManager.scene,
                renderer: sceneManager.renderer,
                requestRender: () => editor.renderScene?.(),
                point: scanHit.point,
                normal: scanHit.normal,
              });
              emitShoot({ targetDistM: scanHit.distance });
              shootMeasure({
                point: scanHit.point,
                isHit: true,
                isScan: true,
                baseMapId: scanHit.baseMapId,
                normal: scanHit.normal,
              });
            })
            .finally(() => {
              scanShotPending = false;
            });
          return;
        }
        spray.startStream(getStreamAim);
        emitShoot({ firingUntil: Date.now() + 3600 * 1000 });
      },

      onPrimaryStop: () => {
        if (tool !== "LANCE") return;
        spray.stopStream();
        emitShoot({ firingUntil: 0 });
      },
      // O: next tool (paint — when a brush is armed —, measure, lance). A
      // running jet stops, a pending first point is dropped; committed
      // measures and paint splats both survive.
      onSwitchTool: () => {
        spray.stopStream();
        measure.cancelStart();
        firstHit = null;
        orthoRay.reset();
        tool = getNextWalkTool(tool, paintAvailable);
        emitShoot({ tool, firingUntil: 0, measureLiveM: null });
        emitMeasureState();
      },
      // Backspace / Delete: wipe the current tool's traces — the in-memory
      // graffiti off the walls, or the pending first point + the ephemeral
      // measures (persisted cotes are annotations: untouched).
      onClear: () => {
        // Painted parts are persisted (undo is the way back).
        if (tool === PAINT_WALK_TOOL) return;
        if (tool === "MEASURE") {
          firstHit = null;
          orthoRay.reset();
          measure.clearAll();
          emitShoot({ measureLiveM: null });
          emitMeasureState();
          return;
        }
        getSplatLayer(sceneManager)?.clear();
        editor.renderScene?.();
      },
      // B / + / - nozzle tuning — mutators return the fresh {jetMode,
      // spreadDeg} which feeds the HUD readout.
      onCycleJetMode: () => emitShoot(spray.cycleJetMode()),
      onSprayWiden: () => emitShoot(spray.scaleSpread(SPREAD_STEP_FACTOR)),
      onSprayNarrow: () => emitShoot(spray.scaleSpread(1 / SPREAD_STEP_FACTOR)),
      // F / E / A: options of the brush (paint tool only), the same state
      // as the drawing helper — F part painted (facet / edge), E extent of
      // a shot (facet: one / all of the annotation; edge: segment /
      // continuous / all of the annotation), A « Créer une annotation ».
      // G cycles Surface (sans gabarit) → Arête (sans gabarit) → the
      // template (« 1ère personne » only — a « Pinceau » armed before the
      // walk keeps its template). Without template, F also switches
      // Surface / Arête and A does nothing (always an annotation).
      onToolKey: (key) => {
        if (tool !== PAINT_WALK_TOOL) return;
        const s = store.getState();
        const partType = selectMeshBrushPartType(s);
        if (!partType) return;
        const isFace = partType === MESH_PAINT_PART_TYPES.FACE;
        const templateless = selectIsMeshBrushTemplateless(s);
        if (key === "g") {
          if (!isWalkBrushDrawingMode(s.mapEditor.enabledDrawingMode)) return;
          // Cycle: Surface (sans gabarit) → Arête (sans gabarit) → the
          // template (when one is known) → Surface…
          if (!templateless) {
            armTemplateless("POLYGON");
            return;
          }
          if (isFace) {
            armTemplateless("POLYLINE");
            return;
          }
          const template = findPaintableTemplate(walkTemplateId);
          if (template) armTemplate(template);
          else armTemplateless("POLYGON");
          return;
        }
        if (templateless) {
          if (key === "a") return;
          if (key === "f") {
            armTemplateless(isFace ? "POLYLINE" : "POLYGON");
            return;
          }
        }
        if (key === "f") {
          dispatch(
            setMeshBrushPartMode(
              isFace ? MESH_PAINT_PART_TYPES.EDGE : MESH_PAINT_PART_TYPES.FACE
            )
          );
        } else if (key === "e") {
          if (isFace) {
            const index = FACE_SCOPE_CYCLE.indexOf(
              s.mapEditor.meshBrushFaceScopeMode
            );
            dispatch(
              setMeshBrushFaceScopeMode(
                FACE_SCOPE_CYCLE[(index + 1) % FACE_SCOPE_CYCLE.length]
              )
            );
          } else {
            const index = EDGE_SCOPE_CYCLE.indexOf(s.mapEditor.edgeScopeMode);
            dispatch(
              setEdgeScopeMode(
                EDGE_SCOPE_CYCLE[(index + 1) % EDGE_SCOPE_CYCLE.length]
              )
            );
          }
        } else if (key === "a") {
          dispatch(
            setMeshBrushCreateAnnotation(!s.mapEditor.meshBrushCreateAnnotation)
          );
        }
      },
      // Arrived in the eyes of the figure: its card would fill the view.
      onFigureReached: () => {
        figureManager?.setWalkHidden(true);
        editor.renderScene?.();
      },
      // C: free climb on / off, stored in Redux (collisionsEnabled) and
      // mirrored into the HUD legend.
      onToggleFreeClimb: (value) => {
        dispatch(setWalkModeCollisionsEnabled(!value));
        emitShoot({ freeClimb: value });
      },
      // V: scans display of the bottom bar, hidden → points → realistic
      // (never chosen counts as hidden).
      onCycleScanMode: () => {
        const keys = BASE_MAPS_SCAN_MODE_OPTIONS.map((o) => o.key);
        const current = store.getState().viewers.baseMapsScanMode;
        const index = keys.indexOf(current);
        dispatch(setBaseMapsScanMode(keys[(index + 1) % keys.length]));
      },
    });
    controller.enter({ figure });
    controllerRef.current = controller;

    // Live crosshair-to-target distance for the HUD (null = the void) and,
    // with the measure tool armed, the dashed preview + live length.
    // The point clouds are searched in their workers, one live search at a
    // time and at most every SCAN_DIST_POLL_MS: the readout lags a little.
    let liveScanHit = null,
      liveScanPending = false,
      liveScanAt = 0,
      lastMeasureLiveM = null;
    // Point under the crosshair: the nearer of the mesh hit (fresh) and the
    // last cloud hit (throttled); the void's far point otherwise.
    // → {point, isHit, targetDistM}
    const readAim = () => {
      const meshHit = centerPick();
      const meshDist = meshHit.isHit
        ? sceneManager.camera.position.distanceTo(meshHit.point)
        : Infinity;
      const scanNearer = liveScanHit && liveScanHit.distance < meshDist;
      const isHit = scanNearer || meshHit.isHit;
      return {
        point: scanNearer ? liveScanHit.point : meshHit.point,
        isHit,
        targetDistM: scanNearer
          ? liveScanHit.distance
          : isHit
            ? meshDist
            : null,
      };
    };
    const distIntervalId = setInterval(() => {
      if (scanPicker.hasDisplayedScans()) {
        const now = Date.now();
        if (!liveScanPending && now - liveScanAt >= SCAN_DIST_POLL_MS) {
          liveScanPending = true;
          liveScanAt = now;
          scanPicker
            .pick()
            .then((scanHit) => {
              liveScanHit = scanHit;
            })
            .finally(() => {
              liveScanPending = false;
            });
        }
      } else liveScanHit = null;
      const { point, isHit, targetDistM } = readAim();
      if (tool !== "MEASURE") {
        emitShoot({ targetDistM });
        return;
      }
      const start = shiftHeld ? measure.getState().startPoint : null;
      const axis = start && orthoRay.getAxis(start, point);
      if (axis) {
        // Axis preview: the cached end point of the half-axis aimed at, in
        // the axis colour; while its search runs, the last preview stays.
        const result = orthoRay.get(start, axis);
        if (result.status === "HIT")
          lastMeasureLiveM = measure.updatePreview(result.end, {
            planeNormal: result.planeNormal,
            color: axis.color,
          });
        else if (result.status === "NONE")
          lastMeasureLiveM = measure.updatePreview(null);
      } else lastMeasureLiveM = measure.updatePreview(isHit ? point : null);
      emitShoot({ targetDistM, measureLiveM: lastMeasureLiveM });
    }, TARGET_DIST_POLL_MS);

    return () => {
      walkDisposed = true;
      window.removeEventListener("keydown", onShift, true);
      window.removeEventListener("keyup", onShift, true);
      window.removeEventListener("blur", onBlur);
      controllerRef.current = null;
      clearInterval(distIntervalId);
      scanPicker.dispose();
      stopScanPulse?.();
      unsubscribeBrush();
      if (figure) {
        // The figure is left where the walker stands (not on an exit before
        // the walk reached its eyes).
        if (controller.isWalking()) {
          const feet = controller.getFeetPosition();
          dispatch(
            setScaleFigurePosition({
              scopeId: store.getState().scopes.selectedScopeId,
              position: [feet.x, feet.y, feet.z],
            })
          );
        }
        figureManager.setWalkHidden(false);
      }
      controller.exit();
      collisionProbe.dispose();
      spray.dispose();
      measure.dispose();
      resetShoot();
    };
  }, [walkActive, dispatch, store]);

  // Switching the selected baseMap mid-walk re-targets gravity.
  useEffect(() => {
    controllerRef.current?.setGroundY(groundY);
  }, [groundY]);
  useEffect(() => {
    controllerRef.current?.setGroundSampler(groundSampler);
  }, [groundSampler]);
}
