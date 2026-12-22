import { createSlice } from "@reduxjs/toolkit";

import getInitScopeVisibility from "Features/init/services/getInitScopeVisibility";
import { applyCircleSegmentation } from "Features/geometry/utils/circleSegmentation";
import { loadCircleSegmentation } from "Features/threedEditor/services/circleSegmentationLocalStorage";
import {
  loadNavigationPreset,
  storeNavigationPreset,
} from "Features/threedEditor/services/navigationPresetLocalStorage";
import {
  loadLightMode3d,
  storeLightMode3d,
} from "Features/threedEditor/services/lightMode3dLocalStorage";

import {
  loadMaxViewDistance,
  storeMaxViewDistance,
} from "Features/threedEditor/services/viewDistanceLocalStorage";

import {
  loadAxesSettings,
  storeAxesSettings,
} from "Features/threedEditor/services/axesSettingsLocalStorage";

import { isNavigationPreset } from "Features/threedEditor/constants/navigationPresets";
import {
  normalizeAxesOrigin,
  normalizeAxesYawDeg,
} from "Features/threedEditor/constants/axesDisplay";
import { isViewDistance } from "Features/threedEditor/constants/viewDistances";
import { DEFAULT_CREASE_THRESHOLD_DEG } from "Features/threedEditor/utils/getGridEdgeThresholdDeg";

// Closes the base maps grid (3D "table à plans"): every other 3D tool mode
// calls it when it arms, the grid poses being incompatible with them.
function closeBaseMapsGrid(state) {
  if (state.baseMapsGridMode.active) state.baseMapsGridMode.closeEpoch += 1;
  state.baseMapsGridMode.active = false;
}

// Leaves the vertex offset mode (« Déplacer » on a selected face): every
// other 3D tool mode calls it when it arms.
function closeVertexOffsetMode(state) {
  state.vertexOffsetMode.active = false;
  state.vertexOffsetMode.annotationId = null;
  state.vertexOffsetMode.faceIndex = null;
  state.vertexOffsetMode.armedPointId = null;
  state.vertexOffsetMode.armedField = null;
  state.vertexOffsetMode.valueBuffer = "";
}

// Leaves the « Isoler une face » mode (isolateSegment): every other 3D tool
// mode calls it when it arms.

function closeIsolateFaceMode(state) {
  state.isolateFaceMode.active = false;
}

// Leaves the « Fusionner des faces » mode (threedMergeFaces): every other 3D
// tool mode calls it when it arms.
function closeMergeFacesMode(state) {
  state.mergeFacesMode.active = false;
  state.mergeFacesMode.seed = null;
}

// Leaves the « Intersection » mode (annotationIntersection): every other 3D
// tool mode calls it when it arms.
function closeIntersectMode(state) {
  state.intersectMode.active = false;
  state.intersectMode.annotationIds = [];
  state.intersectMode.summary = null;
}

const threedEditorInitialState = {
  // When true, basemap images are hidden in the live 3D view AND omitted from
  // the 3D scene export (USDZ / OBJ) — annotation objects are unaffected.
  hideBaseMaps: false,
  // When true, annotation materials ignore `annotation.opacity` and render
  // fully opaque. Exposed as the "Transparence des annotations" switch.
  disableOpacity: false,
  // Bumped after each loadAnnotations pass (basemap groups guaranteed to
  // exist at that point). Consumed by the effects that attach objects to the
  // basemap groups (ThreedAnnotationLabels, ThreedCoteAnnotations): on a
  // fresh page load landing directly on 3D, their first run happens BEFORE
  // the parent loader hooks create the groups, and nothing else re-runs them.
  annotationsLoadTick: 0,
  // Bumped after each base map (re)load / repair pass (loadMaps,
  // ensureBaseMapLoaded). Consumed by what depends on the base map groups
  // alone — the picking data of the scan base maps (usePrepareScene3dPicking).
  baseMapsLoadTick: 0,
  // « Séparer les surfaces en contact » (bottom bar toggle of the 3D view +
  // switch of the 3D settings panel), ON by default. OFF = geometry at its
  // drawn dimensions. ON: the footprints of the extruded (height > 0)
  // CM-width POLYLINE and STRIP elements are contracted by
  // 10 mm per side and their top face lowered by 5 mm before extrusion
  // (createAnnotationObject3D), and POLYGON rows get their template « Delta
  // offset 3D » lift (getAnnotationVerticalLift) — both kill the
  // coplanar-face aliasing of touching elements. Session-only.
  antiAliasingShrink: true,
  // « Caméra ortho » (bottom bar toggle of the 3D view, right of « Séparer
  // les surfaces en contact »): the 3D view renders through an orthographic
  // (parallel) projection instead of the perspective camera, whatever the
  // viewing angle. Session-only. The walk mode (first person) always runs
  // in perspective: while it is active the preference is kept but not
  // applied (ControlsManager.setOrthographic / setSuspended).
  cameraOrtho: false,
  // Max dihedral angle (degrees) joining two adjacent facets into the same
  // "face" when hovering / picking a surface in 3D (see faceHoverHighlight).
  // 0 = strictly coplanar facets only; 25 follows a revolution or swept
  // surface across its facets without crossing a real crease.
  faceSelectionAngleDeg: 25,
  // « Ligne de coupe – prompt IA » (Maillage module): target max surface of
  // a maille (m²), remembered between two openings of the dialog.
  cutLinesPromptMaxArea: 4,
  // "Wireframe" section: black grid-edge lines drawn on annotation meshes
  // (EdgesGeometry overlays). showWireframe toggles them. showTessellation
  // (« Afficher le maillage 3D », off by default) draws every facet seam of
  // the curved surfaces (1° threshold: the full lathe / arc grid, also drawn
  // over the « Pinceau » paints); otherwise wireframeAngleDeg is the crease
  // tolerance (degrees) — only silhouettes, free borders and real folds stay.
  // Effective threshold: getGridEdgeThresholdDeg, synced live by
  // MainThreedEditor → AnnotationsManager.setWireframeSettings.
  showWireframe: true,
  showTessellation: false,
  wireframeAngleDeg: DEFAULT_CREASE_THRESHOLD_DEG,
  // Chords per full circle of the 3D meshes: { arc } for the surfaces /
  // lines drawn with arc points (24 by default), { revolution } for the
  // discs and revolution solids (64). Device preference persisted in
  // localStorage; the values in effect are the module-level settings of
  // geometry/utils/circleSegmentation (applied at load below, then by the
  // updateCircleSegmentation thunk) — the quantities follow them too.
  circleSegmentation: applyCircleSegmentation(loadCircleSegmentation()),
  // Viewport render mode (session-only). "STANDARD" = the historical unlit /
  // Lambert look. "REALISTIC" = real-time PBR: physical materials, white
  // environment lighting, ACES tone mapping. "PHOTOREAL" = the full raster
  // archviz state (default): HDR-driven lighting (IBL, no sky background),
  // warm sun with cast shadows and textured PBR materials (material3d
  // presets). Clipping-compatible.
  renderMode: "PHOTOREAL",
  // PHOTOREAL environment (session-only). "STANDARD" = neutral studio (no
  // sky), "EXTERIOR" = HDR sky + warm sun, "INTERIOR" = indoor HDR (e.g. a
  // parking level — a sky background would be wrong there).
  environment3d: "EXTERIOR",
  // PHOTOREAL cast shadows (session-only). Off = same lighting, no shadow
  // map / shadow catchers (the only render mode with cast shadows).
  // Off by default — switchable from the 3D properties.
  showShadows3d: false,
  // « Mode allégé » (device preference, localStorage; on by default on a
  // phone): lower render resolution while the camera moves, no cast shadows.
  // Synced by MainThreedEditor → SceneManager.setLightMode.
  lightMode3d: loadLightMode3d(),
  // Mouse navigation preset ("STANDARD" | "ISO_2D" | "SKETCHUP", see
  // constants/navigationPresets). App-level device preference: persisted in
  // localStorage, edited in Configuration > Éditeur 3D. Synced live by
  // MainThreedEditor → ControlsManager.setNavigationPreset.
  navigationPreset: loadNavigationPreset(),
  // Regular zoom-out range of the camera: "AUTO" (default range, widened to
  // the loaded scan base maps) or a distance in metres (see
  // constants/viewDistances). Device preference like navigationPreset;
  // synced by MainThreedEditor → ControlsManager.setRegularMaxDistance.
  maxViewDistance: loadMaxViewDistance(),
  // "Axes" section of the 3D view settings (constants/axesDisplay):
  // { showGizmo, showSceneAxes, yawDeg, origin }. showGizmo = orientation
  // gizmo at the top right of the view (AxesGizmoThreed), showSceneAxes =
  // coloured axes helper, yawDeg = rotation of the displayed frame around
  // the vertical axis (the 3D drawing helpers — axis locks, in-plane snaps,
  // face cuts… — follow it), origin = world position [x, y, z] of the axes
  // helper (visual only, snappable point). Device preference persisted in
  // localStorage.
  axesSettings: loadAxesSettings(),
  // "NAVIGATION" | "SELECTION" | "BASEMAP_POSITION".
  // - NAVIGATION: shift+drag = camera (OrbitControls).
  // - SELECTION: shift+drag = lasso selection.
  // - BASEMAP_POSITION: shows the position/rotation panel + transform gizmo
  //   for the selected basemap. Annotation creation and lasso are blocked.
  editorMode: "NAVIGATION",
  // Vertical offset (in meters along the basemap's local normal) applied to
  // newly drawn annotations. Set from the basemap-position panel; consumed
  // by the annotation creation flow so a user can stack new annotations
  // above the floor without a per-annotation offsetZ tweak.
  drawingOffset: 0,
  // 3D-only basemap opacity (0..1). Independent from baseMap.opacity (DB)
  // and from mapEditor.baseMapOpacity (2D). Resets to 1 on every reload.
  baseMapOpacityIn3d: 1,
  // Per-baseMap 3D opacity override (0..1), keyed by baseMapId. A missing key
  // means `baseMapOpacityIn3d` applies. Set from the baseMap properties panel
  // (opacity section in the 3D viewer) so the slider only affects the
  // selected baseMap. Session-only, same lifecycle as `baseMapOpacityIn3d`.
  opacityByBaseMapIdIn3d: {},
  // Base maps explicitly shown in the 3D scene *in addition to* the main
  // (selected) base map, which is always loaded. Per-scope local state:
  // saved to localStorage by scopeVisibilityPersistMiddleware (with the
  // three fields below) and restored on scope selection.
  visibleBaseMapIdsIn3d: [],
  // Scan base maps (« Scène 3D ») whose mesh is hidden in the 3D scene, main
  // or not — the "3D" button of the base maps list. Independent from the
  // image eye (eye off hides plane + scan, this flag hides the scan only).
  // Per-scope local state, persisted with the fields around it.
  hiddenScene3dBaseMapIdsIn3d: [],
  // Base maps whose cut is ON in the 3D scene — the scissors button of the
  // base maps list, offered by the base maps whose « Plan de coupe » panel
  // switch is on (baseMap.clipping3d.enabled, stored on the record): the
  // annotations and the point clouds are cut to the slab of each of them
  // (depths: baseMap.clipping3d). Session-only, like the 3D opacity.
  clippingBaseMapIdsIn3d: [],
  // Base maps whose clip box is drawn in the 3D scene (« Afficher la boîte
  // de coupe » of the panel): the two faces of the slab and their drag
  // handles. Session-only.
  clipBoxBaseMapIdsIn3d: [],
  // Per-base-map annotation display mode in the 3D scene, keyed by baseMapId.
  // Value "NORMAL" | "DIMMED"; a missing key means "NONE" (no annotations).
  // Independent from `visibleBaseMapIdsIn3d` (the image-eye toggle): a base
  // map's annotations can show even when its image is hidden. The main
  // (selected) base map is not stored here — its annotations are always shown
  // and driven by the selection dimmer. Session-only, resets on every reload.
  annotationsModeByBaseMapIdIn3d: {},
  // Main (selected) base map hide flags — the main base map defaults to fully
  // visible, so unlike the opt-in fields above these are opt-out. Both reset
  // to false whenever the main base map changes (see extraReducers).
  hideMainBaseMapImageIn3d: false,
  hideMainBaseMapAnnotationsIn3d: false,
  // Viewer landing window: while true, selecting a main baseMap does NOT
  // reset the hideMain* flags (see extraReducers) — the startup restore of
  // the persisted main would flash the image mid-load otherwise.
  revealOnMainSelectSuspended: false,
  // hideMain* flags restored from localStorage for a given main base map
  // (scope selection): consumed by the "reveal fully" extraReducer when the
  // persisted main gets re-selected at startup, so the restore does not
  // clobber them. Null once consumed or when another main is selected.
  restoredMainState: null,
  // Fire-and-forget cross-tab event: pan the 3D camera to a world-space
  // point. `triggeredAt` makes repeated clicks at the same spot still fire.
  // `baseMapId` is a guard: the consumer ignores the event when its current
  // basemap differs (frames may not match across baseMaps).
  navigateToWorldPoint: null, // { baseMapId, worldX, worldY, worldZ, triggeredAt }
  // Fire-and-forget cross-tab event: select an annotation in the 3D tab, so a
  // "Nav" click in the 2D tab also brings the object into the 3D selection
  // (only if it isn't already selected there). `triggeredAt` makes repeated
  // requests for the same annotation still fire.
  selectAnnotationInThreed: null, // { annotationId, annotationType, listingId, annotationTemplateId, triggeredAt }
  // 3D drawing mode: vertex-snapped polylines committed as 2D annotations
  // by a click back on the first point, Enter or Escape.
  drawingMode: {
    active: false,
    // Vertices clicked since the last commit / Enter / Esc.
    inProgressPolyline: [], // [{x, y, z}]
    // Persistent 3D wireframe segments (memory-only v1). Produced by Enter
    // when nothing commits; drawn as guide lines by DrawingOverlayThreed.
    trait3DSegments: [], // [{a:{x,y,z}, b:{x,y,z}}]
    // User axis (X / Y / Z of the gizmo frame) the next point is forced on,
    // set by the arrow keys while drawing (useDrawingPointerHandlers,
    // snap in DrawingOverlayThreed); null = free. Released by ← and by
    // every placed point.
    axisLock: null, // null | "X" | "Y" | "Z"
    // Which user axis each arrow key locks, from the camera orientation
    // (computeArrowAxisMapping, published by DrawingOverlayThreed): ↑ the
    // axis most vertical on screen, → the most horizontal, ↓ the third.
    arrowAxes: { up: "Z", right: "X", down: "Y" },
    // Bumped each time a face is committed, so useVertexSnap rebuilds the
    // mesh-vertex + mesh-edge index to include the freshly-rendered
    // annotation. The bump fires after a small delay to give the
    // db → liveQuery → AnnotationsManager pipeline time to add the new
    // mesh to the scene.
    snapIndexEpoch: 0,
    // "Coupe face" vertical axis cut: the side of the face the typed
    // distance is measured from (bottom-left / bottom-right corner), S
    // toggles it.
    faceCutSide: "LEFT", // "LEFT" | "RIGHT"
  },
  // Cut line axis tools (Features/threedCutLines): while a cut line is
  // armed, `axis` = the user axis (X / Y / Z) the trace runs along (null =
  // free click polyline), `offset` (m) = the « Décalage » guide from the
  // reference corner, `side` = that corner (S toggles it), `stopAtFirst` =
  // the committed line gets a « Stop » on the first edge / cut line its
  // extension meets (sticky, off by default); `segmentStopAtFirst` = the
  // same option for « Segment de coupe » (DRAW_CUT_SEGMENT, on by default).
  cutLineDraw: {
    axis: null,
    offset: 2,
    side: "LEFT",
    stopAtFirst: false,
    segmentStopAtFirst: true,
  },
  // « Plan de coupe » (Features/threedCutLines, DRAW_CUT_PLANE): `buffer` =
  // the typed `<length>[*N | /N]` (cutPlaneBuffer), `nearestOnly` = keep,
  // per plane, only the contour closest to the drawn axis (sticky, on by
  // default). « Coupe par angle » (DRAW_CUT_ANGLE) shares both — its buffer
  // is `<angle°>[*N | /N]` — and adds `angleAxis`: the user axis (X / Y / Z)
  // the half-planes turn around, back to Z with every draft.
  // « Plan de coupe » only: `step` = the typed « distance entre plans »
  // (metres, "" = none; wins over the count, cleared with every draft),
  // `includeEnds` = with a step, also cut at both ends of the axis,
  // `showCotes` = create a RULER along the axis with the cut lines (both
  // sticky).
  cutPlaneDraw: {
    buffer: "",
    nearestOnly: true,
    angleAxis: "Z",
    step: "",
    includeEnds: true,
    showCotes: false,
  },
  // Single clipping plane (session-only). `enabled` = plane applied to the
  // annotation/basemap materials; `editing` = panel + draggable gizmo shown.
  // The plane geometry itself lives in ClippingManager (three.js side).
  clippingPlane: {
    enabled: false,
    editing: false,
  },
  // Camera side vs each VERTICAL base map plane, keyed by baseMapId.
  // 1 = camera on the +normal (image-facing) side, -1 = behind. Maintained by
  // useRevolutionSectionIn3d; consumed by the REVOLUTION half-view
  // (revolutions render only the 180° half on the side opposite the camera so
  // the image reads as a section plane).
  // Session-only, display-only — quantities stay full-rotation.
  revolutionSectionSideByBaseMapId: {},
  // Cut planes of the plan REVOLUTION_AXES whose "Demi-vue 3D" is on, in
  // WORLD coordinates ({ axisId: { center: [x,y,z], normal: [x,y,z] } },
  // normal = the +normal side of the vertical base map the axis would pose,
  // see getRevolutionAxisPlanFrame's orange-half convention). Written by
  // useAutoLoadAnnotationsInThreedEditor, read by useRevolutionSectionIn3d to
  // track the camera side per axis — so the axis's base circle shows its kept
  // half even when no arc / vertical base map is around. Session-only.
  revolutionAxisSectionPlanes: {},
  // { axisId: 1 | -1 }, camera side of each axis cut plane (same convention
  // as revolutionSectionSideByBaseMapId). Session-only, display-only.
  revolutionSectionSideByAxisId: {},
  // "Pochage des coupes" switch (3D view settings): fill the section of
  // partial revolutions with a flat dark face when the profile is a closed
  // contour. The ink boundary lines are always shown on partial revolutions;
  // only the fill is optional. Display-only, session-only.
  revolutionSectionFillIn3d: false,
  // Meshing ("maillage") mode: create mailles from hovered faces or from
  // the cut lines, and number them. Mutually exclusive with
  // `drawingMode.active`.
  // Hide the annotations from the 3D scene (Panel Maillage toggle) — leaves
  // only basemaps + mailles visible (and lasso-selectable).
  hideAnnotationsIn3d: false,
  // Maillage module: "Masquer les mailles" switch of the mailles list
  // (ThreedMeshes skips every maille while on).
  hideMeshes3d: false,
  // Maille label cards ("étiquettes") display options (Panel Maillage).
  // Selected mailles always show number + surface regardless.
  mesh3dLabels: {
    visible: true,
    showNumber: true,
    showQties: false,
  },
  // Maillage drawer: group the mailles list by orientation
  // (Mailles horizontales / Mailles verticales). Session-only.
  mesh3dGroupByOrientation: false,
  // Orientations ("HORIZONTAL" | "VERTICAL") whose mailles are hidden in the
  // 3D scene (group-header eye of the mailles list). Applies to the scene even
  // when the grouped display is off. Session-only.
  mesh3dHiddenOrientations: [],
  meshingMode: {
    active: false,
    // "SELECT" | "CREATE" | "NUMBER"
    tool: "SELECT",
    // "Numéroter": next number assigned to the clicked maille (then +1).
    numberingNext: 1,
    // CREATE tool (« Ajouter une maille »): target surface (m²) typed on the
    // keyboard — S arms the input, the digits feed the buffer (no focused
    // field, the pointer handlers capture the keystrokes). A parsable buffer > 0 pre-draws a maille of that
    // surface under the cursor instead of the whole hovered piece. Kept
    // after a click: the user tiles mailles of the same surface.
    surfaceBuffer: "",
    // S was pressed: the digits typed now feed surfaceBuffer.
    surfaceInputArmed: false,
    // CREATE tool, « Fusionner les faces adjacentes » switch of the drawing
    // helper: the click creates ONE maille from the clicked face and every
    // free face adjacent to it (no cut line in between). Kept across tools.
    mergeAdjacentFaces: true,
    // CREATE tool, « Numéro de la maille » field of the drawing helper: the
    // number typed for the next created maille (then +1). null → automatic
    // (1 + the highest number of the scope).
    createNumber: null,
    // N was pressed: the digits typed now feed numberBuffer (no focused
    // field, like the surface), each keystroke updating createNumber.
    numberInputArmed: false,
    numberBuffer: "",
  },
  // Extrusion ("push/pull") mode, SketchUp-style: click a top face, move the
  // mouse to set the value, click again to commit `annotation.height`.
  // Mutually exclusive with the other 3D tool modes.
  extrudeMode: {
    active: false,
    // Live extrusion value in meters — typed in the toolbar field OR derived
    // from the mouse while a face is armed. Kept across commits so the next
    // face reuses the last value (SketchUp behaviour).
    value: 0.1,
    // Digits typed on the keyboard, exactly like the 2D drawing constraint
    // buffer (mapEditor.constraintBuffer): no focused field involved, the
    // pointer handlers capture the keystrokes. A non-empty buffer wins over
    // the mouse-derived `value`. Cleared on commit / mode (re)activation.
    valueBuffer: "",
    // Annotation armed by the first click (null = waiting for a face).
    targetAnnotationId: null,
  },
  // « Déplacer » (M) armed while a FACE of a regular annotation is selected
  // (Dessin module, 3D editor): the face's vertices become handles, a clicked
  // one follows the mouse along the base map normal and its per-point
  // `offsetTop` (top vertex) / `offsetBottom` (bottom vertex) is written on
  // the drop click. Same click-click + typed-buffer model as extrudeMode.
  // Mutually exclusive with the other 3D tool modes.
  vertexOffsetMode: {
    active: false,
    // Face whose vertices are the handles (selection slice MESH3D_FACE part).
    annotationId: null,
    faceIndex: null,
    // Vertex being moved (null = waiting for a click on a handle).
    armedPointId: null,
    armedField: null, // "offsetTop" | "offsetBottom"
    // Stored offset of the armed vertex at arm time (meters).
    baseOffset: 0,
    // ABSOLUTE offset followed by the mouse (meters).
    value: 0,
    // Digits typed on the keyboard — wins over the mouse while non-empty.
    valueBuffer: "",
  },
  // "Déplacer" mode: grab a snapped point (vertex / feature edge) of a base
  // map's content (image corner, annotation vertex), the whole base map
  // group (image + annotations) then follows the mouse; the drop click
  // recomputes the base map `position` so the grabbed point lands exactly
  // on the drop point (translation only — rotation is kept). Mutually
  // exclusive with the other 3D tool modes.
  moveBaseMapMode: {
    active: false,
    // Base map currently carried (null = waiting for the grab click).
    carriedBaseMapId: null,
    // "Translater selon la normale" variant: the move is constrained to the
    // normal of the grabbed base map plane — the drop click designates a
    // point of the final plane, the two in-plane coordinates are kept.
    normalOnly: false,
  },
  // "Tourner" mode, CAD-style 3 clicks: 1st snapped click sets the rotation
  // pivot (and picks the base map), 2nd click fixes the reference axis from
  // the pivot, the mouse then rotates the whole base map group (image +
  // annotations) around the WORLD-VERTICAL axis through the pivot — whatever
  // the plane orientation (the group euler is YXZ, so adding to rotation.y
  // IS a world-Y rotation) — and the 3rd click commits `angleDeg` + the
  // recomputed `position`. Mutually exclusive with the other 3D tool modes.
  rotateBaseMapMode: {
    active: false,
    // Base map currently rotating (null = waiting for the pivot click).
    carriedBaseMapId: null,
    // Reference axis fixed (2nd click done) — drives the toolbar hint.
    referenceSet: false,
    // Angle typed on the keyboard during the rotation phase (degrees), no
    // focused field — same model as extrudeMode.valueBuffer / the 2D
    // drawing constraint buffer. A parsable buffer wins over the mouse.
    angleBuffer: "",
  },
  // « Orienter le repère » mode (Features/threedAxesPlacement), 2 clicks:
  // the 1st snapped click sets the frame origin (axesSettings.origin), the
  // axes helper then rotates live around its vertical axis following the
  // cursor and the 2nd click fixes the X axis direction
  // (axesSettings.yawDeg); the mode exits on commit. Mutually exclusive
  // with the other 3D tool modes.
  axesPlacementMode: {
    active: false,
    // Origin click done — drives the toolbar hint.
    originSet: false,
    // Target of the placement: null = the user frame (axesSettings), a block
    // id = the local frame of that block (« Repère local », Features/blocks —
    // the commit then writes block.origin instead of the settings). Only
    // meaningful while active.
    blockId: null,
  },
  // « Repère local » of the blocks (Features/blocks): the local frames of the
  // blocks of the main blocks base map are drawn in the scene.
  blockLocalFrame: {
    visible: true,
  },
  // « Point de repère » placement mode (Features/referencePoints): each
  // snapped click creates a reference point of the scope at the hit world
  // position; the mode stays armed (Escape / second click on the command
  // exits). Mutually exclusive with the other 3D tool modes.
  referencePointPlacementMode: {
    active: false,
    // Typed user coordinates (X / Y / Z keys then digits): a non-empty
    // buffer locks that coordinate of the point being placed.
    coordBuffers: { x: "", y: "", z: "" },
    // Coordinate the typed digits feed: "x" | "y" | "z" | null.
    currentAxis: null,
  },
  // « Altitude d'un point du fond de plan » picking mode
  // (Features/baseMapPointHeight): a snapped click on a base map opens the
  // dialog asking for the absolute altitude of that point. Mutually exclusive
  // with the other 3D tool modes.
  baseMapPointHeightMode: { active: false },
  // "Déplacer" mode for ANNOTATIONS (Dessin/MAP module): grab a snapped
  // vertex of an annotation, the selected annotations then follow the mouse
  // as one group (in their base map's plane); the drop click writes the new
  // 2D point coordinates back to db.points. Mutually exclusive with the
  // other 3D tool modes.
  moveAnnotationMode: {
    active: false,
    // Annotations currently carried (empty = waiting for the grab click).
    carriedAnnotationIds: [],
    // Typed `<distance>[*<copies>]` buffer ("1.3*3") — while carrying, or
    // typed ahead of the grab (the next grab picks it up) — see
    // annotationTransform/utils/copyBuffer. "" = plain move.
    copyBuffer: "",
    // « Recommencer à chaque clic » (R): the grab survives the drop — the
    // same copies again, or the moved annotations grabbed again at the
    // destination. Dropped with the mode.
    repeat: false,
    // Arrow-key axis lock while carrying (null | "X" | "Y" | "Z"): the
    // destination stays on that user axis through the grabbed point. ↑ → ↓
    // follow drawingMode.arrowAxes, ← releases; released when the carry
    // ends and at every drop.
    axisLock: null,
  },
  // "Tourner" mode for ANNOTATIONS (Dessin/MAP module), CAD-style 3 clicks:
  // 1st snapped click sets the pivot on an annotation (and picks the carried
  // set from the selection), 2nd click fixes the reference axis, the mouse
  // then rotates the carried annotations around the base map plane's normal
  // through the pivot, and the 3rd click commits the new 2D point
  // coordinates. Mutually exclusive with the other 3D tool modes.
  rotateAnnotationMode: {
    active: false,
    // Annotations currently rotating (empty = waiting for the pivot click).
    carriedAnnotationIds: [],
    // Reference axis fixed (2nd click done) — drives the toolbar hint.
    referenceSet: false,
    // Typed `<angle>[*<copies>]` buffer ("45*3", degrees) during the
    // rotation phase — see annotationTransform/utils/copyBuffer. The `*N`
    // tail turns the rotation into a « copie multiple ».
    angleBuffer: "",
    // Rotation axis: "Z" (the vertical, default — reset at every arming) or
    // "NORMAL" (the normal of the annotation's base map). Toggled with « D »
    // (threedAnnotationMove/services/setRotateAxisDirectionService). Both
    // are the same axis on a horizontal base map.
    axisDirection: "Z",
  },
  // Base maps grid ("table à plans", G in the 3D viewer): every base map of
  // the main base map's listing flies to a flat paper-sheet arrangement (same
  // layout as the 2D grid), G again sends them back to their real poses. The
  // three.js side lives in BaseMapsGridManager. Mutually exclusive with the
  // other 3D tool modes.
  baseMapsGridMode: {
    active: false,
    // Bumped by every close of an active grid: the SCOPE keeper
    // (useBaseMapsGrid3d) depends on it, so an open → close round trip
    // inside one effects pass still re-runs it.
    closeEpoch: 0,
  },
  // First-person walk mode (P in the 3D viewer). Camera-controls suspended:
  // pointer-locked mouse looks, arrow keys move on the selected baseMap,
  // Space fires the current walk tool (lance / measure) at the screen center.
  // `collisionsEnabled` (C in the walk): off by default — the scene geometry
  // neither blocks the walker nor makes the ground (« franchissement
  // libre »). Kept across walk entries.
  walkMode: {
    active: false,
    collisionsEnabled: false,
  },
  // « Isoler une face » (Dessin/MAP module): a click on a face of a
  // POLYLINE / STRIP wall cuts the annotation at both ends of that face's
  // segment (Features/isolateSegment). Mutually exclusive with the other 3D
  // tool modes.
  isolateFaceMode: {
    active: false,
  },
  // « Fusionner des faces » (Dessin/MAP module, Features/threedMergeFaces):
  // a click on a face coplanar with the seed face of another annotation
  // merges the two annotation meshes into the seed one. seed = { annotationId,
  // baseMapId, plane: { point: [x, y, z], normal: [x, y, z] } } in the base
  // map local frame (absolute z) — null until the first face is clicked when
  // armed from the tools list. Mutually exclusive with the other 3D modes.
  mergeFacesMode: {
    active: false,
    seed: null,
  },
  // « Intersection » (Dessin/MAP module, Features/annotationIntersection):
  // previews the curve along which the annotations `annotationIds` (the
  // selection when the tool was armed) go through each other; Espace draws
  // it on their meshes. convertParametric: the parametric 3D shapes
  // (revolutions…) are frozen into meshes so they get the curve too (kept
  // across runs). summary: what the preview found ({ status: "computing" |
  // "ready", hostCount, curveCount, danglingCount, parametricCount, skipped }
  // — the meshes themselves live in the hook). Mutually exclusive with the
  // other 3D modes.
  intersectMode: {
    active: false,
    annotationIds: [],
    convertParametric: false,
    summary: null,
  },
  // Sub-selection inside the currently-selected annotation (vertex or edge).
  // Populated when the user clicks a vertex / edge of an already-selected
  // annotation. Cleared when the user clicks elsewhere on the same face or
  // selects another annotation.
  subSelection: {
    annotationId: null,
    kind: null, // 'VERTEX' | 'EDGE'
    pointIds: [], // [pointId] for VERTEX, [pidA, pidB] for EDGE
    vertexIndex: null, // index in annotation.points[] (for label)
    // For EDGE: second vertex index (vertexIndex == first one).
    vertexIndexB: null,
    // Every sub-selected element (Shift+click adds / removes one); the
    // fields above describe the LAST one. Addressed by point ids:
    // [{ kind, pointIds, innerLineId }] — innerLineId on an inner line edge.
    items: [],
  },
};

// Opens / closes the "Déplacer" (move base map) mode — `normalOnly` selects
// its "Translater selon la normale" variant.
function applyMoveBaseMapMode(state, active, normalOnly) {
  state.moveBaseMapMode.active = active;
  state.moveBaseMapMode.carriedBaseMapId = null;
  state.moveBaseMapMode.normalOnly = active && normalOnly;
  if (!active) return;
  // Mutually exclusive with every other 3D tool mode.
  closeIsolateFaceMode(state);
  closeMergeFacesMode(state);
  closeIntersectMode(state);
  closeBaseMapsGrid(state);
  closeVertexOffsetMode(state);
  state.drawingMode.active = false;
  state.drawingMode.inProgressPolyline = [];
  state.drawingMode.trait3DSegments = [];
  state.drawingMode.axisLock = null;
  state.meshingMode.active = false;
  state.meshingMode.tool = "SELECT";
  state.walkMode.active = false;
  state.extrudeMode.active = false;
  state.extrudeMode.targetAnnotationId = null;
  state.rotateBaseMapMode.active = false;
  state.axesPlacementMode.active = false;
  state.referencePointPlacementMode.active = false;
  state.baseMapPointHeightMode.active = false;
  state.axesPlacementMode.originSet = false;
  state.rotateBaseMapMode.carriedBaseMapId = null;
  state.moveAnnotationMode.active = false;
  state.moveAnnotationMode.carriedAnnotationIds = [];
  state.rotateAnnotationMode.active = false;
  state.rotateAnnotationMode.carriedAnnotationIds = [];
  state.rotateAnnotationMode.referenceSet = false;
  state.rotateAnnotationMode.angleBuffer = "";
}

export const threedEditorSlice = createSlice({
  name: "threedEditor",
  initialState: threedEditorInitialState,
  reducers: {
    setHideBaseMaps: (state, action) => {
      state.hideBaseMaps = action.payload;
    },
    setDisableOpacity: (state, action) => {
      state.disableOpacity = action.payload;
    },
    setAntiAliasingShrink: (state, action) => {
      state.antiAliasingShrink = action.payload;
    },
    setCameraOrtho: (state, action) => {
      state.cameraOrtho = Boolean(action.payload);
    },
    setFaceSelectionAngleDeg: (state, action) => {
      state.faceSelectionAngleDeg = action.payload;
    },
    setCutLinesPromptMaxArea: (state, action) => {
      state.cutLinesPromptMaxArea = action.payload;
    },
    setShowWireframe: (state, action) => {
      state.showWireframe = action.payload;
    },
    setShowTessellation: (state, action) => {
      state.showTessellation = action.payload;
    },
    setWireframeAngleDeg: (state, action) => {
      state.wireframeAngleDeg = action.payload;
    },
    // Dispatched by the updateCircleSegmentation thunk only (it applies the
    // module-level settings and persists them first).
    setCircleSegmentation: (state, action) => {
      state.circleSegmentation = action.payload;
    },
    setRenderMode: (state, action) => {
      state.renderMode = action.payload;
    },
    setEnvironment3d: (state, action) => {
      state.environment3d = action.payload;
    },
    setShowShadows3d: (state, action) => {
      state.showShadows3d = action.payload;
    },
    setLightMode3d: (state, action) => {
      state.lightMode3d = Boolean(action.payload);
      storeLightMode3d(state.lightMode3d);
      // Light mode forces shadows off; leaving it keeps them as they are
      // (off by default).
      if (state.lightMode3d) state.showShadows3d = false;
    },
    setNavigationPreset: (state, action) => {
      if (!isNavigationPreset(action.payload)) return;
      state.navigationPreset = action.payload;
      storeNavigationPreset(state.navigationPreset);
    },
    setMaxViewDistance: (state, action) => {
      if (!isViewDistance(action.payload)) return;
      state.maxViewDistance = action.payload;
      storeMaxViewDistance(state.maxViewDistance);
    },
    setShowAxesGizmo: (state, action) => {
      state.axesSettings.showGizmo = !!action.payload;
      storeAxesSettings(state.axesSettings);
    },
    setShowSceneAxes: (state, action) => {
      state.axesSettings.showSceneAxes = !!action.payload;
      storeAxesSettings(state.axesSettings);
    },
    setAxesYawDeg: (state, action) => {
      state.axesSettings.yawDeg = normalizeAxesYawDeg(action.payload);
      storeAxesSettings(state.axesSettings);
    },
    // World position [x, y, z] of the in-scene axes helper.
    setAxesOrigin: (state, action) => {
      state.axesSettings.origin = normalizeAxesOrigin(action.payload);
      storeAxesSettings(state.axesSettings);
    },
    // « Réinitialiser le repère »: world origin, no rotation.
    resetAxesFrame: (state) => {
      state.axesSettings.yawDeg = 0;
      state.axesSettings.origin = normalizeAxesOrigin(null);
      storeAxesSettings(state.axesSettings);
    },
    setEditorMode: (state, action) => {
      state.editorMode = action.payload;
      if (action.payload === "BASEMAP_POSITION") closeBaseMapsGrid(state);
    },
    setDrawingOffset: (state, action) => {
      state.drawingOffset = action.payload;
    },
    setBaseMapOpacityIn3d: (state, action) => {
      state.baseMapOpacityIn3d = action.payload;
    },
    setBaseMapOpacityByIdIn3d: (state, action) => {
      const { baseMapId, opacity } = action.payload || {};
      if (!baseMapId) return;
      if (opacity == null) {
        delete state.opacityByBaseMapIdIn3d[baseMapId];
      } else {
        state.opacityByBaseMapIdIn3d[baseMapId] = opacity;
      }
    },
    toggleBaseMapVisibleIn3d: (state, action) => {
      const id = action.payload;
      const i = state.visibleBaseMapIdsIn3d.indexOf(id);
      if (i === -1) {
        state.visibleBaseMapIdsIn3d.push(id);
      } else {
        state.visibleBaseMapIdsIn3d.splice(i, 1);
      }
    },
    toggleBaseMapClippingIn3d: (state, action) => {
      const id = action.payload;
      const i = state.clippingBaseMapIdsIn3d.indexOf(id);
      if (i === -1) {
        state.clippingBaseMapIdsIn3d.push(id);
      } else {
        state.clippingBaseMapIdsIn3d.splice(i, 1);
      }
    },
    // { baseMapId, on }: the panel switch arms / drops the cut with the
    // feature (the scissors button toggles it afterwards).
    setBaseMapClippingIn3d: (state, action) => {
      const { baseMapId, on } = action.payload;
      const i = state.clippingBaseMapIdsIn3d.indexOf(baseMapId);
      if (on && i === -1) state.clippingBaseMapIdsIn3d.push(baseMapId);
      if (!on && i !== -1) state.clippingBaseMapIdsIn3d.splice(i, 1);
    },
    // { baseMapId, shown }
    setBaseMapClipBoxShownIn3d: (state, action) => {
      const { baseMapId, shown } = action.payload;
      const i = state.clipBoxBaseMapIdsIn3d.indexOf(baseMapId);
      if (shown && i === -1) state.clipBoxBaseMapIdsIn3d.push(baseMapId);
      if (!shown && i !== -1) state.clipBoxBaseMapIdsIn3d.splice(i, 1);
    },
    setVisibleBaseMapIdsIn3d: (state, action) => {
      state.visibleBaseMapIdsIn3d = action.payload ?? [];
    },
    toggleScene3dHiddenIn3d: (state, action) => {
      const id = action.payload;
      const i = state.hiddenScene3dBaseMapIdsIn3d.indexOf(id);
      if (i === -1) {
        state.hiddenScene3dBaseMapIdsIn3d.push(id);
      } else {
        state.hiddenScene3dBaseMapIdsIn3d.splice(i, 1);
      }
    },
    setHiddenScene3dBaseMapIdsIn3d: (state, action) => {
      state.hiddenScene3dBaseMapIdsIn3d = action.payload ?? [];
    },
    setHideMainBaseMapImageIn3d: (state, action) => {
      state.hideMainBaseMapImageIn3d = Boolean(action.payload);
    },
    setHideMainBaseMapAnnotationsIn3d: (state, action) => {
      state.hideMainBaseMapAnnotationsIn3d = Boolean(action.payload);
    },
    setBaseMapAnnotationsModeIn3d: (state, action) => {
      const { baseMapId, mode } = action.payload || {};
      if (!baseMapId) return;
      if (!mode || mode === "NONE") {
        delete state.annotationsModeByBaseMapIdIn3d[baseMapId];
      } else {
        state.annotationsModeByBaseMapIdIn3d[baseMapId] = mode;
      }
    },
    // Bulk replacement — scope-open seeding of the Viewer module (every
    // annotated baseMap gets its annotations displayed at once).
    setAnnotationsModeByBaseMapIdIn3d: (state, action) => {
      state.annotationsModeByBaseMapIdIn3d = action.payload ?? {};
    },
    // Viewer landing window: suspends the "reveal fully" reset of the
    // hideMain* flags on setSelectedMainBaseMapId (see extraReducers) — the
    // persisted-main restore fires it at an arbitrary point of the startup
    // and would flash the image mid-load. Driven by
    // useInitViewerModuleOnScopeOpen.
    setRevealOnMainSelectSuspended: (state, action) => {
      state.revealOnMainSelectSuspended = Boolean(action.payload);
    },
    toggleMainBaseMapImageIn3d: (state) => {
      state.hideMainBaseMapImageIn3d = !state.hideMainBaseMapImageIn3d;
    },
    toggleMainBaseMapAnnotationsIn3d: (state) => {
      state.hideMainBaseMapAnnotationsIn3d =
        !state.hideMainBaseMapAnnotationsIn3d;
    },
    setNavigateToWorldPoint: (state, action) => {
      state.navigateToWorldPoint = action.payload;
    },
    setSelectAnnotationInThreed: (state, action) => {
      state.selectAnnotationInThreed = action.payload;
    },
    setDrawingModeActive: (state, action) => {
      state.drawingMode.active = action.payload;
      if (!action.payload) {
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.drawingMode.snapIndexEpoch = 0;
        state.drawingMode.faceCutSide = "LEFT";
        // The cut line axis tool is released with the draft (its offset
        // and side are sticky preferences).
        state.cutLineDraw.axis = null;
        state.cutPlaneDraw.buffer = "";
        state.cutPlaneDraw.step = "";
        state.cutPlaneDraw.angleAxis = "Z";
      } else {
        // Mutually exclusive with the other 3D modes.
        closeBaseMapsGrid(state);
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeVertexOffsetMode(state);
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    bumpSnapIndexEpoch: (state) => {
      state.drawingMode.snapIndexEpoch += 1;
    },
    bumpAnnotationsLoadTick: (state) => {
      state.annotationsLoadTick += 1;
    },
    bumpBaseMapsLoadTick: (state) => {
      state.baseMapsLoadTick += 1;
    },
    setSubSelection: (state, action) => {
      const p = action.payload || {};
      state.subSelection.annotationId = p.annotationId ?? null;
      state.subSelection.kind = p.kind ?? null;
      state.subSelection.pointIds = p.pointIds ?? [];
      state.subSelection.vertexIndex = p.vertexIndex ?? null;
      state.subSelection.vertexIndexB = p.vertexIndexB ?? null;
      state.subSelection.items =
        p.annotationId && p.kind
          ? [
              {
                kind: p.kind,
                pointIds: p.pointIds ?? [],
                innerLineId: p.innerLineId ?? null,
              },
            ]
          : [];
    },
    // Shift+click: adds the element to the sub-selection, or removes it when
    // it is already in. Same payload as setSubSelection.
    toggleSubSelectionItem: (state, action) => {
      const p = action.payload || {};
      if (!p.annotationId || !p.kind) return;
      const sub = state.subSelection;
      const keyOf = (item) =>
        `${item.kind}|${[...(item.pointIds ?? [])].sort().join("|")}`;
      const item = {
        kind: p.kind,
        pointIds: p.pointIds ?? [],
        innerLineId: p.innerLineId ?? null,
      };
      let items = sub.annotationId === p.annotationId ? sub.items ?? [] : [];
      const key = keyOf(item);
      const wasIn = items.some((it) => keyOf(it) === key);
      items = wasIn
        ? items.filter((it) => keyOf(it) !== key)
        : [...items, item];
      sub.items = items;
      if (items.length === 0) {
        sub.annotationId = null;
        sub.kind = null;
        sub.pointIds = [];
        sub.vertexIndex = null;
        sub.vertexIndexB = null;
        return;
      }
      sub.annotationId = p.annotationId;
      const last = items[items.length - 1];
      sub.kind = last.kind;
      sub.pointIds = last.pointIds;
      sub.vertexIndex = wasIn ? null : p.vertexIndex ?? null;
      sub.vertexIndexB = wasIn ? null : p.vertexIndexB ?? null;
    },
    clearSubSelection: (state) => {
      state.subSelection.items = [];
      state.subSelection.annotationId = null;
      state.subSelection.kind = null;
      state.subSelection.pointIds = [];
      state.subSelection.vertexIndex = null;
      state.subSelection.vertexIndexB = null;
    },
    // A placed point releases the arrow-key axis lock (it only holds for
    // the segment being drawn).
    pushDrawingVertex: (state, action) => {
      state.drawingMode.inProgressPolyline.push(action.payload);
      state.drawingMode.axisLock = null;
    },
    // « Répétition du motif » (`*N`): the repeated vertices at once.
    appendDrawingVertices: (state, action) => {
      state.drawingMode.inProgressPolyline.push(...action.payload);
      state.drawingMode.axisLock = null;
    },
    cancelInProgressPolyline: (state) => {
      state.drawingMode.inProgressPolyline = [];
      state.drawingMode.axisLock = null;
    },
    // T while drawing a line in 3D (2D parity, InteractionLayer): the last
    // placed vertex becomes an arc point ("circle") or a corner again. A
    // square → circle → square run is rendered as the circular arc through
    // the three points (Features/geometry/utils/arcSampling).
    toggleLastDrawingVertexType: (state) => {
      const pts = state.drawingMode.inProgressPolyline;
      const last = pts[pts.length - 1];
      if (!last) return;
      last.type = last.type === "circle" ? "square" : "circle";
    },
    toggleFaceCutSide: (state) => {
      state.drawingMode.faceCutSide =
        state.drawingMode.faceCutSide === "LEFT" ? "RIGHT" : "LEFT";
    },
    // Cut line axis tools (Features/threedCutLines, SectionCutLineDrawHelperContent):
    // the user axis the trace runs along while a cut line is armed (null =
    // free click polyline), the « Décalage » guide and its side.
    setCutLineDrawAxis: (state, action) => {
      state.cutLineDraw.axis = action.payload ?? null;
    },
    setCutLineDrawOffset: (state, action) => {
      const v = Number(action.payload);
      state.cutLineDraw.offset = Number.isFinite(v) && v >= 0 ? v : 0;
    },
    toggleCutLineDrawSide: (state) => {
      state.cutLineDraw.side =
        state.cutLineDraw.side === "LEFT" ? "RIGHT" : "LEFT";
    },
    setCutLineDrawStopAtFirst: (state, action) => {
      state.cutLineDraw.stopAtFirst = Boolean(action.payload);
    },
    setCutSegmentDrawStopAtFirst: (state, action) => {
      state.cutLineDraw.segmentStopAtFirst = Boolean(action.payload);
    },
    // « Plan de coupe » (SectionCutPlaneDrawHelperContent): the typed buffer
    // and the « contour le plus proche » option.
    setCutPlaneBuffer: (state, action) => {
      state.cutPlaneDraw.buffer = action.payload ?? "";
    },
    setCutPlaneNearestOnly: (state, action) => {
      state.cutPlaneDraw.nearestOnly = Boolean(action.payload);
    },
    setCutPlaneStep: (state, action) => {
      state.cutPlaneDraw.step = action.payload ?? "";
    },
    setCutPlaneIncludeEnds: (state, action) => {
      state.cutPlaneDraw.includeEnds = Boolean(action.payload);
    },
    setCutPlaneShowCotes: (state, action) => {
      state.cutPlaneDraw.showCotes = Boolean(action.payload);
    },
    // « Coupe par angle »: the user axis the half-planes turn around.
    setCutPlaneAngleAxis: (state, action) => {
      state.cutPlaneDraw.angleAxis = ["X", "Y", "Z"].includes(action.payload)
        ? action.payload
        : "Z";
    },
    flushInProgressAsTrait3D: (state) => {
      const pts = state.drawingMode.inProgressPolyline;
      for (let i = 0; i < pts.length - 1; i++) {
        state.drawingMode.trait3DSegments.push({ a: pts[i], b: pts[i + 1] });
      }
      state.drawingMode.inProgressPolyline = [];
      state.drawingMode.axisLock = null;
    },
    setDrawingAxisLock: (state, action) => {
      state.drawingMode.axisLock = action.payload;
    },
    // { up, right, down } axis keys; no-op when unchanged (dispatched on
    // every render while drawing).
    setDrawingArrowAxes: (state, action) => {
      const next = action.payload;
      const prev = state.drawingMode.arrowAxes;
      if (
        !next ||
        (prev.up === next.up &&
          prev.right === next.right &&
          prev.down === next.down)
      ) {
        return;
      }
      state.drawingMode.arrowAxes = {
        up: next.up,
        right: next.right,
        down: next.down,
      };
    },
    // Dispatched only when the camera crosses a vertical base map plane
    // (rare) — the value feeds the annotations build epoch, so each change
    // rebuilds the 3D objects.
    setRevolutionSectionSide: (state, action) => {
      const { baseMapId, side } = action.payload || {};
      if (!baseMapId) return;
      if (side !== 1 && side !== -1) {
        delete state.revolutionSectionSideByBaseMapId[baseMapId];
      } else {
        state.revolutionSectionSideByBaseMapId[baseMapId] = side;
      }
    },
    setRevolutionSectionFillIn3d: (state, action) => {
      state.revolutionSectionFillIn3d = Boolean(action.payload);
    },
    setRevolutionAxisSectionPlanes: (state, action) => {
      state.revolutionAxisSectionPlanes = action.payload || {};
    },
    // Dispatched only when the camera crosses an axis cut plane (rare) — the
    // value feeds the annotations build epoch like the base map sides.
    setRevolutionSectionAxisSide: (state, action) => {
      const { axisId, side } = action.payload || {};
      if (!axisId) return;
      if (side !== 1 && side !== -1) {
        delete state.revolutionSectionSideByAxisId[axisId];
      } else {
        state.revolutionSectionSideByAxisId[axisId] = side;
      }
    },
    setClippingPlaneEnabled: (state, action) => {
      state.clippingPlane.enabled = action.payload;
      if (!action.payload) state.clippingPlane.editing = false;
    },
    setClippingPlaneEditing: (state, action) => {
      state.clippingPlane.editing = action.payload;
      // Opening the editor implicitly creates/enables the plane.
      if (action.payload) {
        state.clippingPlane.enabled = true;
        closeBaseMapsGrid(state);
      }
    },
    toggleClippingPlaneEditing: (state) => {
      const next = !state.clippingPlane.editing;
      state.clippingPlane.editing = next;
      if (next) {
        state.clippingPlane.enabled = true;
        closeBaseMapsGrid(state);
      }
    },
    setMeshingModeActive: (state, action) => {
      state.meshingMode.active = action.payload;
      if (!action.payload) {
        state.meshingMode.tool = "SELECT";
        state.meshingMode.surfaceBuffer = "";
        state.meshingMode.surfaceInputArmed = false;
      } else {
        // Mutually exclusive with drawing and dimension modes.
        closeBaseMapsGrid(state);
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setMeshingTool: (state, action) => {
      state.meshingMode.tool = action.payload;
      state.meshingMode.surfaceBuffer = "";
      state.meshingMode.surfaceInputArmed = false;
      state.meshingMode.createNumber = null;
      state.meshingMode.numberInputArmed = false;
      state.meshingMode.numberBuffer = "";
    },
    setMeshingMergeAdjacentFaces: (state, action) => {
      state.meshingMode.mergeAdjacentFaces = !!action.payload;
    },
    // Sets the number outright (field edit, +1 after a creation): any
    // keyboard input in progress ends.
    setMeshingCreateNumber: (state, action) => {
      state.meshingMode.createNumber = action.payload ?? null;
      state.meshingMode.numberInputArmed = false;
      state.meshingMode.numberBuffer = "";
    },
    // Arming (N) starts a new value: the buffer is cleared, the number
    // stands until a digit is typed. The surface input yields.
    armMeshingNumberInput: (state, action) => {
      state.meshingMode.numberInputArmed = !!action.payload;
      state.meshingMode.numberBuffer = "";
      if (action.payload) state.meshingMode.surfaceInputArmed = false;
    },
    // Digits typed while armed. A buffer >= 1 becomes the number at once.
    setMeshingNumberBuffer: (state, action) => {
      const buffer = String(action.payload ?? "").replace(/[^0-9]/g, "");
      state.meshingMode.numberBuffer = buffer;
      const number = parseInt(buffer, 10);
      if (number >= 1) state.meshingMode.createNumber = number;
    },
    setMeshingNumberingNext: (state, action) => {
      state.meshingMode.numberingNext = action.payload;
    },
    // Typed target surface of the CREATE tool (« Ajouter une maille »).
    // Arming (S) starts a new value: the buffer is cleared.
    armMeshingSurfaceInput: (state, action) => {
      state.meshingMode.surfaceInputArmed = !!action.payload;
      if (action.payload) {
        state.meshingMode.surfaceBuffer = "";
        state.meshingMode.numberInputArmed = false;
        state.meshingMode.numberBuffer = "";
      }
    },
    appendToMeshingSurfaceBuffer: (state, action) => {
      state.meshingMode.surfaceBuffer += action.payload;
    },
    deleteLastMeshingSurfaceBuffer: (state) => {
      state.meshingMode.surfaceBuffer = state.meshingMode.surfaceBuffer.slice(
        0,
        -1
      );
    },
    clearMeshingSurfaceBuffer: (state) => {
      state.meshingMode.surfaceBuffer = "";
      state.meshingMode.surfaceInputArmed = false;
    },
    // The editable field of the drawing helper writes the same buffer.
    setMeshingSurfaceBuffer: (state, action) => {
      state.meshingMode.surfaceBuffer = action.payload ?? "";
    },
    setExtrudeModeActive: (state, action) => {
      state.extrudeMode.active = action.payload;
      state.extrudeMode.targetAnnotationId = null;
      state.extrudeMode.valueBuffer = "";
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    // Mouse-driven update. A no-op while the typed buffer is non-empty — the
    // pointer handlers skip tracking there.
    setExtrudeValue: (state, action) => {
      state.extrudeMode.value = action.payload;
    },
    // Typed buffer (mirrors mapEditor's constraintBuffer reducers).
    setExtrudeValueBuffer: (state, action) => {
      state.extrudeMode.valueBuffer = action.payload ?? "";
    },
    appendToExtrudeValueBuffer: (state, action) => {
      state.extrudeMode.valueBuffer += action.payload;
    },
    deleteLastExtrudeValueBuffer: (state) => {
      state.extrudeMode.valueBuffer = state.extrudeMode.valueBuffer.slice(
        0,
        -1
      );
    },
    clearExtrudeValueBuffer: (state) => {
      state.extrudeMode.valueBuffer = "";
    },
    setExtrudeTargetAnnotationId: (state, action) => {
      state.extrudeMode.targetAnnotationId = action.payload;
    },
    // payload: { annotationId, faceIndex } to arm, false / null to leave.
    setVertexOffsetModeActive: (state, action) => {
      const target = action.payload;
      if (!target) {
        closeVertexOffsetMode(state);
        return;
      }
      closeVertexOffsetMode(state);
      state.vertexOffsetMode.active = true;
      state.vertexOffsetMode.annotationId = target.annotationId;
      state.vertexOffsetMode.faceIndex = target.faceIndex;
      // Mutually exclusive with every other 3D tool mode.
      closeIsolateFaceMode(state);
      closeMergeFacesMode(state);
      closeIntersectMode(state);
      closeBaseMapsGrid(state);
      state.drawingMode.active = false;
      state.drawingMode.inProgressPolyline = [];
      state.drawingMode.trait3DSegments = [];
      state.drawingMode.axisLock = null;
      state.meshingMode.active = false;
      state.meshingMode.tool = "SELECT";
      state.walkMode.active = false;
      state.extrudeMode.active = false;
      state.extrudeMode.targetAnnotationId = null;
      state.moveBaseMapMode.active = false;
      state.moveBaseMapMode.carriedBaseMapId = null;
      state.rotateBaseMapMode.active = false;
      state.axesPlacementMode.active = false;
      state.referencePointPlacementMode.active = false;
      state.baseMapPointHeightMode.active = false;
      state.axesPlacementMode.originSet = false;
      state.rotateBaseMapMode.carriedBaseMapId = null;
      state.moveAnnotationMode.active = false;
      state.moveAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.active = false;
      state.rotateAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.referenceSet = false;
      state.rotateAnnotationMode.angleBuffer = "";
    },
    // payload: { pointId, field, baseOffset } on the handle click, null when
    // the vertex is dropped or the arm cancelled.
    setVertexOffsetArmed: (state, action) => {
      const armed = action.payload;
      state.vertexOffsetMode.armedPointId = armed?.pointId ?? null;
      state.vertexOffsetMode.armedField = armed?.field ?? null;
      state.vertexOffsetMode.baseOffset = armed?.baseOffset ?? 0;
      state.vertexOffsetMode.value = armed?.baseOffset ?? 0;
      state.vertexOffsetMode.valueBuffer = "";
    },
    setVertexOffsetValue: (state, action) => {
      state.vertexOffsetMode.value = action.payload;
    },
    setVertexOffsetValueBuffer: (state, action) => {
      state.vertexOffsetMode.valueBuffer = action.payload ?? "";
    },
    appendToVertexOffsetValueBuffer: (state, action) => {
      state.vertexOffsetMode.valueBuffer += action.payload;
    },
    deleteLastVertexOffsetValueBuffer: (state) => {
      state.vertexOffsetMode.valueBuffer =
        state.vertexOffsetMode.valueBuffer.slice(0, -1);
    },
    clearVertexOffsetValueBuffer: (state) => {
      state.vertexOffsetMode.valueBuffer = "";
    },
    setWalkModeCollisionsEnabled: (state, action) => {
      state.walkMode.collisionsEnabled = !!action.payload;
    },
    setWalkModeActive: (state, action) => {
      state.walkMode.active = !!action.payload;
      if (action.payload) {
        // Mutually exclusive with every 3D tool mode.
        closeBaseMapsGrid(state);
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setBaseMapsGridModeActive: (state, action) => {
      const active = !!action.payload;
      if (!active) {
        closeBaseMapsGrid(state);
        return;
      }
      state.baseMapsGridMode.active = true;
      // Mutually exclusive with every other 3D tool mode.
      closeIsolateFaceMode(state);
      closeMergeFacesMode(state);
      closeIntersectMode(state);
      closeVertexOffsetMode(state);
      state.drawingMode.active = false;
      state.drawingMode.inProgressPolyline = [];
      state.drawingMode.trait3DSegments = [];
      state.drawingMode.axisLock = null;
      state.meshingMode.active = false;
      state.meshingMode.tool = "SELECT";
      state.walkMode.active = false;
      state.extrudeMode.active = false;
      state.extrudeMode.targetAnnotationId = null;
      state.moveBaseMapMode.active = false;
      state.moveBaseMapMode.carriedBaseMapId = null;
      state.rotateBaseMapMode.active = false;
      state.axesPlacementMode.active = false;
      state.referencePointPlacementMode.active = false;
      state.baseMapPointHeightMode.active = false;
      state.axesPlacementMode.originSet = false;
      state.rotateBaseMapMode.carriedBaseMapId = null;
      state.rotateBaseMapMode.referenceSet = false;
      state.rotateBaseMapMode.angleBuffer = "";
      state.moveAnnotationMode.active = false;
      state.moveAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.active = false;
      state.rotateAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.referenceSet = false;
      state.rotateAnnotationMode.angleBuffer = "";
      state.clippingPlane.editing = false;
    },
    setMoveBaseMapModeActive: (state, action) => {
      applyMoveBaseMapMode(state, !!action.payload, false);
    },
    setMoveBaseMapNormalModeActive: (state, action) => {
      applyMoveBaseMapMode(state, !!action.payload, true);
    },
    setMoveBaseMapCarriedId: (state, action) => {
      state.moveBaseMapMode.carriedBaseMapId = action.payload ?? null;
    },
    setRotateBaseMapModeActive: (state, action) => {
      state.rotateBaseMapMode.active = !!action.payload;
      state.rotateBaseMapMode.carriedBaseMapId = null;
      state.rotateBaseMapMode.referenceSet = false;
      state.rotateBaseMapMode.angleBuffer = "";
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setRotateBaseMapCarriedId: (state, action) => {
      state.rotateBaseMapMode.carriedBaseMapId = action.payload ?? null;
      if (!action.payload) {
        state.rotateBaseMapMode.referenceSet = false;
        state.rotateBaseMapMode.angleBuffer = "";
      }
    },
    setRotateBaseMapReferenceSet: (state, action) => {
      state.rotateBaseMapMode.referenceSet = !!action.payload;
      state.rotateBaseMapMode.angleBuffer = "";
    },
    setRotateAngleBuffer: (state, action) => {
      state.rotateBaseMapMode.angleBuffer = action.payload ?? "";
    },
    // payload: boolean, or {blockId} to place the local frame of a block
    // (« Repère local ») instead of the user frame.
    setAxesPlacementModeActive: (state, action) => {
      state.axesPlacementMode.active = !!action.payload;
      state.axesPlacementMode.originSet = false;
      state.axesPlacementMode.blockId = action.payload?.blockId ?? null;
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.referenceSet = false;
        state.rotateBaseMapMode.angleBuffer = "";
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setBlockLocalFrameVisible: (state, action) => {
      state.blockLocalFrame.visible = !!action.payload;
    },
    setAxesPlacementOriginSet: (state, action) => {
      state.axesPlacementMode.originSet = !!action.payload;
    },
    // Targets a typed coordinate ("x" | "y" | "z") and clears its buffer;
    // null drops the target (the typed values stay).
    setReferencePointCoordAxis: (state, action) => {
      const axis = action.payload;
      state.referencePointPlacementMode.currentAxis = axis ?? null;
      if (axis) state.referencePointPlacementMode.coordBuffers[axis] = "";
    },
    setReferencePointCoordBuffer: (state, action) => {
      const { axis, buffer } = action.payload ?? {};
      if (!(axis in state.referencePointPlacementMode.coordBuffers)) return;
      state.referencePointPlacementMode.coordBuffers[axis] = buffer ?? "";
    },
    clearReferencePointCoordBuffers: (state) => {
      state.referencePointPlacementMode.coordBuffers = { x: "", y: "", z: "" };
      state.referencePointPlacementMode.currentAxis = null;
    },
    setReferencePointPlacementModeActive: (state, action) => {
      state.referencePointPlacementMode.active = !!action.payload;
      state.referencePointPlacementMode.coordBuffers = { x: "", y: "", z: "" };
      state.referencePointPlacementMode.currentAxis = null;
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.referenceSet = false;
        state.rotateBaseMapMode.angleBuffer = "";
        state.axesPlacementMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.baseMapPointHeightMode.active = false;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setBaseMapPointHeightModeActive: (state, action) => {
      state.baseMapPointHeightMode.active = !!action.payload;
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.referenceSet = false;
        state.rotateBaseMapMode.angleBuffer = "";
        state.axesPlacementMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.referencePointPlacementMode.active = false;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setMoveAnnotationModeActive: (state, action) => {
      state.moveAnnotationMode.active = !!action.payload;
      state.moveAnnotationMode.carriedAnnotationIds = [];
      state.moveAnnotationMode.copyBuffer = "";
      state.moveAnnotationMode.repeat = false;
      state.moveAnnotationMode.axisLock = null;
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setIsolateFaceModeActive: (state, action) => {
      state.isolateFaceMode.active = !!action.payload;
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode (own block: the
        // generic insertion above must not close this mode on itself).
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    // payload: false to leave; true to arm without a seed (tools list: the
    // first clicked face becomes the seed); { seed } to arm on a face.
    setMergeFacesModeActive: (state, action) => {
      const payload = action.payload;
      state.mergeFacesMode.active = !!payload;
      state.mergeFacesMode.seed =
        payload && typeof payload === "object" && payload.seed
          ? payload.seed
          : null;
      if (payload) {
        // Mutually exclusive with every other 3D tool mode (own block).
        closeIsolateFaceMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    // payload: false to leave; { annotationIds } to arm on a selection.
    setIntersectModeActive: (state, action) => {
      const payload = action.payload;
      if (!payload) {
        closeIntersectMode(state);
        return;
      }
      state.intersectMode.active = true;
      state.intersectMode.annotationIds = [...(payload.annotationIds ?? [])];
      state.intersectMode.summary = null;
      // Mutually exclusive with every other 3D tool mode (own block).
      closeIsolateFaceMode(state);
      state.mergeFacesMode.active = false;
      state.mergeFacesMode.seed = null;
      closeBaseMapsGrid(state);
      closeVertexOffsetMode(state);
      state.drawingMode.active = false;
      state.drawingMode.inProgressPolyline = [];
      state.drawingMode.trait3DSegments = [];
      state.drawingMode.axisLock = null;
      state.meshingMode.active = false;
      state.meshingMode.tool = "SELECT";
      state.walkMode.active = false;
      state.extrudeMode.active = false;
      state.extrudeMode.targetAnnotationId = null;
      state.moveBaseMapMode.active = false;
      state.moveBaseMapMode.carriedBaseMapId = null;
      state.rotateBaseMapMode.active = false;
      state.axesPlacementMode.active = false;
      state.referencePointPlacementMode.active = false;
      state.baseMapPointHeightMode.active = false;
      state.axesPlacementMode.originSet = false;
      state.rotateBaseMapMode.carriedBaseMapId = null;
      state.moveAnnotationMode.active = false;
      state.moveAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.active = false;
      state.rotateAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.referenceSet = false;
      state.rotateAnnotationMode.angleBuffer = "";
    },
    setIntersectConvertParametric: (state, action) => {
      state.intersectMode.convertParametric = Boolean(action.payload);
    },
    setIntersectSummary: (state, action) => {
      if (!state.intersectMode.active) return;
      state.intersectMode.summary = action.payload ?? null;
    },
    setMergeFacesSeed: (state, action) => {
      if (!state.mergeFacesMode.active) return;
      state.mergeFacesMode.seed = action.payload ?? null;
    },
    // Grab / drop / cancel. The typed buffer is NOT reset here: typed ahead
    // of the grab it is picked up by the grab, and « Recommencer à chaque
    // clic » keeps it across the drops — the pointer handlers clear it
    // explicitly (setMoveAnnotationCopyBuffer("")) when the carry ends.
    setMoveAnnotationCarriedIds: (state, action) => {
      state.moveAnnotationMode.carriedAnnotationIds = action.payload ?? [];
      // No carry, no lock.
      if (!state.moveAnnotationMode.carriedAnnotationIds.length) {
        state.moveAnnotationMode.axisLock = null;
      }
    },
    setMoveAnnotationAxisLock: (state, action) => {
      if (!state.moveAnnotationMode.active) return;
      state.moveAnnotationMode.axisLock = action.payload ?? null;
    },
    setMoveAnnotationCopyBuffer: (state, action) => {
      if (!state.moveAnnotationMode.active) return;
      state.moveAnnotationMode.copyBuffer = action.payload ?? "";
    },
    setMoveAnnotationRepeat: (state, action) => {
      if (!state.moveAnnotationMode.active) return;
      state.moveAnnotationMode.repeat = !!action.payload;
    },
    setRotateAnnotationModeActive: (state, action) => {
      state.rotateAnnotationMode.active = !!action.payload;
      if (action.payload) state.rotateAnnotationMode.axisDirection = "Z";
      state.rotateAnnotationMode.carriedAnnotationIds = [];
      state.rotateAnnotationMode.referenceSet = false;
      state.rotateAnnotationMode.angleBuffer = "";
      if (action.payload) {
        // Mutually exclusive with every other 3D tool mode.
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.axesPlacementMode.active = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
      }
    },
    setRotateAnnotationCarriedIds: (state, action) => {
      const ids = action.payload ?? [];
      state.rotateAnnotationMode.carriedAnnotationIds = ids;
      if (!ids.length) {
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    },
    setRotateAnnotationReferenceSet: (state, action) => {
      state.rotateAnnotationMode.referenceSet = !!action.payload;
      state.rotateAnnotationMode.angleBuffer = "";
    },
    setRotateAnnotationAngleBuffer: (state, action) => {
      state.rotateAnnotationMode.angleBuffer = action.payload ?? "";
    },
    setRotateAnnotationAxisDirection: (state, action) => {
      state.rotateAnnotationMode.axisDirection =
        action.payload === "NORMAL" ? "NORMAL" : "Z";
    },
    setHideAnnotationsIn3d: (state, action) => {
      state.hideAnnotationsIn3d = action.payload;
    },
    setHideMeshes3d: (state, action) => {
      state.hideMeshes3d = Boolean(action.payload);
    },
    setMesh3dLabels: (state, action) => {
      // Partial update: {visible?, showNumber?, showQties?}.
      state.mesh3dLabels = { ...state.mesh3dLabels, ...action.payload };
    },
    setMesh3dGroupByOrientation: (state, action) => {
      state.mesh3dGroupByOrientation = Boolean(action.payload);
    },
    toggleMesh3dHiddenOrientation: (state, action) => {
      const i = state.mesh3dHiddenOrientations.indexOf(action.payload);
      if (i === -1) state.mesh3dHiddenOrientations.push(action.payload);
      else state.mesh3dHiddenOrientations.splice(i, 1);
    },
  },
  extraReducers: (builder) => {
    // The base maps grid never survives a change of main base map, scope,
    // project, module or 2D/3D editor: the scene is rebuilt or read (camera
    // sync) with the real poses.
    builder.addMatcher(
      (action) =>
        action.type === "mapEditors/setSelectedMainBaseMapId" ||
        action.type === "scopes/setSelectedScopeId" ||
        action.type === "projects/setSelectedProjectId" ||
        action.type === "viewers/setSelectedViewerKey" ||
        action.type === "viewers/setModuleEditorKey",
      (state) => {
        closeBaseMapsGrid(state);
      }
    );
    // « Ajouter un fond de plan (page blanche) » (blankBaseMapPlacementSlice)
    // is armed: mutually exclusive with every 3D tool mode. Matched by type
    // string: no slice import cycle. Same for « Révolution » (revolveSlice)
    // and « Ouverture rectangulaire » (rectOpeningSlice).
    builder.addMatcher(
      (action) =>
        action.type === "blankBaseMapPlacement/startBlankBaseMapPlacement" ||
        action.type === "revolve/startRevolve" ||
        action.type === "rectOpening/startRectOpening",
      (state) => {
        closeIsolateFaceMode(state);
        closeMergeFacesMode(state);
        closeIntersectMode(state);
        closeBaseMapsGrid(state);
        closeVertexOffsetMode(state);
        state.drawingMode.active = false;
        state.drawingMode.inProgressPolyline = [];
        state.drawingMode.trait3DSegments = [];
        state.drawingMode.axisLock = null;
        state.meshingMode.active = false;
        state.meshingMode.tool = "SELECT";
        state.walkMode.active = false;
        state.extrudeMode.active = false;
        state.extrudeMode.targetAnnotationId = null;
        state.moveBaseMapMode.active = false;
        state.moveBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.active = false;
        state.rotateBaseMapMode.carriedBaseMapId = null;
        state.rotateBaseMapMode.referenceSet = false;
        state.rotateBaseMapMode.angleBuffer = "";
        state.axesPlacementMode.active = false;
        state.axesPlacementMode.originSet = false;
        state.referencePointPlacementMode.active = false;
        state.baseMapPointHeightMode.active = false;
        state.moveAnnotationMode.active = false;
        state.moveAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.active = false;
        state.rotateAnnotationMode.carriedAnnotationIds = [];
        state.rotateAnnotationMode.referenceSet = false;
        state.rotateAnnotationMode.angleBuffer = "";
      }
    );
    // Selecting a base map as main must reveal it fully — reset its hide
    // flags. Matched by type string to avoid importing mapEditorSlice.
    // Suspended during the Viewer landing window (revealOnMainSelectSuspended)
    // so the startup restore of the persisted main doesn't flash the image.
    builder.addMatcher(
      (action) => action.type === "mapEditors/setSelectedMainBaseMapId",
      (state, action) => {
        if (state.revealOnMainSelectSuspended) return;
        const restored = state.restoredMainState;
        state.restoredMainState = null;
        if (
          restored &&
          action.payload &&
          restored.mainBaseMapId === action.payload
        ) {
          // Startup re-selection of the persisted main: keep the flags the
          // user left on this scope instead of revealing fully.
          state.hideMainBaseMapImageIn3d = restored.hideMainBaseMapImageIn3d;
          state.hideMainBaseMapAnnotationsIn3d =
            restored.hideMainBaseMapAnnotationsIn3d;
          return;
        }
        state.hideMainBaseMapImageIn3d = false;
        state.hideMainBaseMapAnnotationsIn3d = false;
      }
    );
    // Scope selection: restore the scope's saved 3D base map toggles (or the
    // defaults). The hideMain* flags only make sense for the main they were
    // saved with: parked in restoredMainState until that main is selected.
    builder.addMatcher(
      (action) => action.type === "scopes/setSelectedScopeId",
      (state, action) => {
        const saved = getInitScopeVisibility(action.payload)?.threed;
        state.visibleBaseMapIdsIn3d = saved?.visibleBaseMapIdsIn3d ?? [];
        state.clippingBaseMapIdsIn3d = [];
        state.clipBoxBaseMapIdsIn3d = [];
        state.hiddenScene3dBaseMapIdsIn3d =
          saved?.hiddenScene3dBaseMapIdsIn3d ?? [];
        state.annotationsModeByBaseMapIdIn3d =
          saved?.annotationsModeByBaseMapIdIn3d ?? {};
        state.hideMainBaseMapImageIn3d = Boolean(
          saved?.hideMainBaseMapImageIn3d
        );
        state.hideMainBaseMapAnnotationsIn3d = Boolean(
          saved?.hideMainBaseMapAnnotationsIn3d
        );
        state.restoredMainState = saved?.mainBaseMapId
          ? {
              mainBaseMapId: saved.mainBaseMapId,
              hideMainBaseMapImageIn3d: Boolean(saved.hideMainBaseMapImageIn3d),
              hideMainBaseMapAnnotationsIn3d: Boolean(
                saved.hideMainBaseMapAnnotationsIn3d
              ),
            }
          : null;
      }
    );
  },
});

export const {
  setHideBaseMaps,
  setDisableOpacity,
  setAntiAliasingShrink,
  setCameraOrtho,
  setFaceSelectionAngleDeg,
  setCutLinesPromptMaxArea,
  setShowWireframe,
  setShowTessellation,
  setWireframeAngleDeg,
  setCircleSegmentation,
  setRenderMode,
  setEnvironment3d,
  setShowShadows3d,
  setLightMode3d,
  setNavigationPreset,
  setMaxViewDistance,
  setShowAxesGizmo,
  setShowSceneAxes,
  setAxesYawDeg,
  setAxesOrigin,
  resetAxesFrame,
  setAxesPlacementModeActive,
  setAxesPlacementOriginSet,
  setBlockLocalFrameVisible,
  setReferencePointPlacementModeActive,
  setBaseMapPointHeightModeActive,
  setReferencePointCoordAxis,
  setReferencePointCoordBuffer,
  clearReferencePointCoordBuffers,
  setEditorMode,
  setDrawingOffset,
  setBaseMapOpacityIn3d,
  setBaseMapOpacityByIdIn3d,
  toggleBaseMapVisibleIn3d,
  toggleBaseMapClippingIn3d,
  setBaseMapClippingIn3d,
  setBaseMapClipBoxShownIn3d,
  setVisibleBaseMapIdsIn3d,
  toggleScene3dHiddenIn3d,
  setHiddenScene3dBaseMapIdsIn3d,
  setHideMainBaseMapImageIn3d,
  setHideMainBaseMapAnnotationsIn3d,
  setBaseMapAnnotationsModeIn3d,
  setAnnotationsModeByBaseMapIdIn3d,
  setRevealOnMainSelectSuspended,
  toggleMainBaseMapImageIn3d,
  toggleMainBaseMapAnnotationsIn3d,
  setNavigateToWorldPoint,
  setSelectAnnotationInThreed,
  setDrawingModeActive,
  pushDrawingVertex,
  appendDrawingVertices,
  cancelInProgressPolyline,
  toggleLastDrawingVertexType,
  toggleFaceCutSide,
  setCutLineDrawAxis,
  setCutLineDrawOffset,
  toggleCutLineDrawSide,
  setCutLineDrawStopAtFirst,
  setCutSegmentDrawStopAtFirst,
  setCutPlaneBuffer,
  setCutPlaneNearestOnly,
  setCutPlaneStep,
  setCutPlaneIncludeEnds,
  setCutPlaneShowCotes,
  setCutPlaneAngleAxis,
  flushInProgressAsTrait3D,
  setDrawingAxisLock,
  setDrawingArrowAxes,
  bumpSnapIndexEpoch,
  bumpAnnotationsLoadTick,
  bumpBaseMapsLoadTick,
  setSubSelection,
  toggleSubSelectionItem,
  clearSubSelection,
  setRevolutionSectionSide,
  setRevolutionSectionFillIn3d,
  setRevolutionAxisSectionPlanes,
  setRevolutionSectionAxisSide,
  setClippingPlaneEnabled,
  setClippingPlaneEditing,
  toggleClippingPlaneEditing,
  setMeshingModeActive,
  setMeshingTool,
  setMeshingMergeAdjacentFaces,
  setMeshingCreateNumber,
  armMeshingNumberInput,
  setMeshingNumberBuffer,
  setMeshingNumberingNext,
  armMeshingSurfaceInput,
  appendToMeshingSurfaceBuffer,
  deleteLastMeshingSurfaceBuffer,
  clearMeshingSurfaceBuffer,
  setMeshingSurfaceBuffer,
  setExtrudeModeActive,
  setExtrudeValue,
  setExtrudeValueBuffer,
  appendToExtrudeValueBuffer,
  deleteLastExtrudeValueBuffer,
  clearExtrudeValueBuffer,
  setExtrudeTargetAnnotationId,
  setVertexOffsetModeActive,
  setVertexOffsetArmed,
  setVertexOffsetValue,
  setVertexOffsetValueBuffer,
  appendToVertexOffsetValueBuffer,
  deleteLastVertexOffsetValueBuffer,
  clearVertexOffsetValueBuffer,
  setWalkModeActive,
  setWalkModeCollisionsEnabled,
  setBaseMapsGridModeActive,
  setMoveBaseMapModeActive,
  setMoveBaseMapNormalModeActive,
  setMoveBaseMapCarriedId,
  setRotateBaseMapModeActive,
  setRotateBaseMapCarriedId,
  setRotateBaseMapReferenceSet,
  setRotateAngleBuffer,
  setMoveAnnotationModeActive,
  setMoveAnnotationCarriedIds,
  setMoveAnnotationAxisLock,
  setMoveAnnotationCopyBuffer,
  setMoveAnnotationRepeat,
  setIsolateFaceModeActive,
  setMergeFacesModeActive,
  setIntersectModeActive,
  setIntersectConvertParametric,
  setIntersectSummary,
  setMergeFacesSeed,
  setRotateAnnotationModeActive,
  setRotateAnnotationCarriedIds,
  setRotateAnnotationReferenceSet,
  setRotateAnnotationAngleBuffer,
  setRotateAnnotationAxisDirection,
  setHideAnnotationsIn3d,
  setHideMeshes3d,
  setMesh3dLabels,
  setMesh3dGroupByOrientation,
  toggleMesh3dHiddenOrientation,
} = threedEditorSlice.actions;

export default threedEditorSlice.reducer;
