import { createSlice } from "@reduxjs/toolkit";
import setInitSelectedMainBaseMapId from "Features/init/services/setInitSelectedMainBaseMapId";
import { setSelectedViewerKey } from "Features/viewers/viewersSlice";
import { SMART_DETECT_UI_MODES } from "Features/mapEditor/utils/getEffectiveDetectionMode";
import { appendToPatternRepeatBuffer as appendKeyToPatternRepeatBuffer } from "Features/mapEditor/utils/patternRepeat";
import { sanitizeStepsBuffer } from "Features/mapEditor/utils/drawingSteps";
import { getNextFreehandShape } from "Features/mapEditor/constants/freehandDrawingMode";
import {
  DEFAULT_EDGE_SCOPE_MODE,
  normalizeEdgeScopeMode,
} from "Features/meshPaint/constants/edgeScopeModes";
import {
  DEFAULT_FACE_SCOPE_MODE,
  normalizeFaceScopeMode,
} from "Features/meshPaint/constants/faceScopeModes";
import {
  NORMAL_AXES,
  nextNormalAxis,
} from "Features/threedDrawing/constants/normalAxes";

// Drops the whole drawing session: no tool armed, no in-progress smartDetect
// state. Shared by setEnabledDrawingMode(null) and the MODULE switch (see the
// extraReducer below). Persistent option preferences in smartDetectSlice are
// intentionally kept.
function resetDrawingSessionState(state) {
  state.enabledDrawingMode = null;
  state.showLayerScreenCursor = false;
  state.drawingHasFirstPoint = false;
  state.touchHasPendingPoint = false;
  state.repairMode = "AUTO";
  state.rectNormalAxis = "AUTO";
  state.smartDetectEnabled = false;
  state.smartDetectMode = "HOVER";
  state.smartDetectionPresent = false;
  state.globalDetectionRunning = false;
  state.stripDetectionMultiple = false;
  // « Copier le style » brush: the copied values only live while it is armed.
  state.copiedAnnotationStyle = null;
  // « Gabarit » of the first click: the source and the draft to restore only
  // live during a draw (the G switch itself is a kept preference).
  state.templatePickSource = null;
  state.templatePickBase = null;
}

const mapEditorInitialState = {
  // selector
  openBaseMapSelector: false,
  showCreateBaseMapSection: false,

  // main map
  selectedBaseMapsListingId: null,
  // Name typed in the create-base-map section for the base map folder to
  // create when the project has none yet (null = default listing name).
  newBaseMapListingName: null,
  selectedBaseMapId: null,
  loadedMainBaseMapId: null,
  //
  showMapListingsPanel: false,
  //
  mapEditorMode: "SELECT", // "SELECT", "DRAW"
  enabledDrawingMode: null, // "CLICK", "RECTANGLE", "SURFACE_DROP",
  // True while a CLICK/STRIP/POLYLINE drawing has at least one point placed in
  // the live V3 editor (those points live in InteractionLayer's local state, not
  // the redux point arrays). Mirrored here so useDrawingToolHotkeys can yield the
  // direct-access letter shortcuts to the in-drawing shortcuts once drawing has
  // started (see hasFirstPoint).
  drawingHasFirstPoint: false,
  // Touch screens, « Main levée » toggle of ToolbarDrawingTouch: a one-finger
  // drag traces a freehand stroke, vectorized into drawing points on release
  // (MapEditorViewport), instead of aiming a single point.
  touchFreehandEnabled: false,
  // « Dessin libre » tools: shape the trace is converted to at the commit
  // (FREEHAND_SHAPES of constants/freehandDrawingMode.js) — null keeps the
  // trace as drawn. Toggle buttons of SectionFreehandOptions, F cycles.
  freehandShape: "POLYLINE",
  // « Détection des arcs » switch of the same card: the curved runs of a
  // trace converted to a polyline become circular arcs.
  freehandDetectArcs: true,
  // Touch screens, point-by-point drawing: a point has been aimed but not
  // committed yet (blinking green marker, « Placer le point » of
  // ToolbarDrawingTouch). Mirror of the pending point of MapEditorViewport.
  touchHasPendingPoint: false,
  repairMode: "AUTO", // localized-repair type override: "AUTO" | "L" | "T" | "SMOOTH"
  autoMergeOnCommit: true, // when true, a POLYGON drawn via RECTANGLE tool is auto-merged with overlapping same-template polygons on commit
  autoOffsetsOnCommit: false, // when true, a POLYGON drawn via CLICK tool inherits offsetZ/height + per-point offsetBottom/offsetTop from snapped neighbors so the 3D surface stays continuous
  // « Ne pas découper » of the opening / surface cut tools: the drawn shape
  // becomes a height cut (annotation.heightCuts) — a face with an altitude
  // delta — instead of a hole / a split. Delta (m) and side ("TOP" |
  // "BOTTOM") given to a closed shape at commit.
  heightCutOnCommit: false,
  heightCutDelta: 0.2,
  heightCutSide: "TOP",
  avoidVisibleAnnotationsOnCommit: false, // when true, on commit of a POLYGON, visible annotations of a different annotationTemplateId are subtracted from the drawn polygon (outer carving + cuts)
  revolutionOnCommit: true, // « Révolution » switch of the 2D drawing helper (hotkey R): a profile / point drawn on a base map carrying the clone of a revolution axis is revolved around it (shape3D REVOLUTION stamped at commit — useDrawingRevolutionAxis)
  joinMergeIfPossible: true, // JOIN_ANNOTATIONS (Joindre): when true, two ends of walls sharing the same template and width are merged into one polyline (junction vertex at the intersection) instead of being joined as a corner
  // « Points coplanaires » (drawing helper, line drawn in the 3D editor):
  // once 3 points are placed, the next ones are locked on their plane, like
  // a polygon (DrawingOverlayThreed lockedPlane). Off: free points (scans,
  // risers…). Session-only, like joinMergeIfPossible.
  coplanarPoints3d: true,
  // « Pinceau » (MESH_BRUSH, 3D): part type the brush paints — "AUTO" (a
  // Surface template paints facets, a Ligne template paints edges), or an
  // explicit "FACE" / "EDGE" chosen in the drawing helper.
  meshBrushPartMode: "AUTO",
  // « Pinceau »: a clicked part the plan can hold (a vertical band glued to
  // the floor polygons at the foot of a thick wall, a flat face, a horizontal
  // edge…) is created as a 2D annotation of the armed template instead of a
  // db.meshPaints row (commitMeshBrush2dService).
  meshBrushCreateAnnotation: false,
  // « Pinceau » (3D, edges): « Ignorer les arêtes de facettes » — the edges
  // the 3D view does not draw (facet seams of curved surfaces, folding by
  // less than the wireframe crease angle) are neither picked nor painted
  // (selectMeshBrushMinFoldDeg).
  meshBrushIgnoreSoftEdges: true,
  // « Pinceau » (3D, edges) with « Créer une annotation »: what an edge
  // becomes — "POLYLINE" (a line) or "STRIP" (a band along the edge, of the
  // armed template's width) — and, for a band, its side (1: left of travel,
  // -1: right; hotkey S flips it, the hover previews it). Choosing "STRIP"
  // turns « Créer une annotation » on: a paint row cannot carry a band.
  meshBrushEdgeAnnotationType: "POLYLINE",
  meshBrushStripOrientation: 1,
  // Face scope of the « Pinceau » in facet mode (3D): what one click on a
  // face covers — "FACET" (the surface under the cursor up to the edges
  // added on it — coplanar splits —, facet seams of a curved surface
  // crossed), "SURFACE" (the whole smooth surface, added edges crossed) or "ANNOTATION" (EVERY bare face of the host annotation at once,
  // one side per face, faces already painted left alone; a click on a face
  // carrying the armed template removes all of them — planPaintAllParts).
  // Drawing helper toggle ToggleFaceScope, see
  // meshPaint/constants/faceScopeModes.
  meshBrushFaceScopeMode: DEFAULT_FACE_SCOPE_MODE,
  // « Calepinage surface » (SURFACE_LAYOUT, 3D, RECTANGLE template —
  // Features/surfaceLayout): « Avec recouvrement » (plates keep their true
  // width and overlap where the surface narrows, instead of being stretched
  // at constant area), the corner of the plate held by the cursor (index in
  // SURFACE_LAYOUT_CORNERS, cycled with A) and the quarter turn of the plate
  // (Lx / Ly swapped, R).
  surfaceLayoutOverlap: false,
  surfaceLayoutCorner: 0,
  surfaceLayoutRotated: false,
  // Edge scope of the « Pinceau » in edge mode (3D) and of the « Offset »
  // command (2D + 3D): what one click on an edge covers — "SEGMENT" (the
  // clicked edge), "CONTINUOUS" (the loop of a surface / the whole polyline;
  // on a 3D mesh, the curve of the « Sélection de face » angle) or
  // "ANNOTATION" (every edge of the annotation). Drawing helper toggle
  // ToggleEdgeScope, see meshPaint/constants/edgeScopeModes.
  edgeScopeMode: DEFAULT_EDGE_SCOPE_MODE,
  // « Pinceau » in the 2D editor (template brush): when true, a clicked
  // annotation keeps its template and a DUPLICATE carrying the armed template
  // is created instead (drawing helper switch « Dupliquer l'annotation
  // cible », hotkey D). Persistent across arms.
  templateBrushDuplicateTarget: false,
  // « Pinceau » in the 2D editor: what a click targets — "ANNOTATION" (the
  // whole annotation is converted / duplicated, see above) or "PART" (a zone
  // or a segment of a POLYGON is painted with a linked annotation — see
  // Features/hostParts). Drawing helper toggle « Partie / Annotation »
  // (« Partie » first and by default), persistent across arms.
  templateBrushTargetMode: "PART",
  // « Pinceau » in the 2D editor, « Partie » target: what a click does on a
  // part already painted with ANOTHER template — "ADD" (the new annotation
  // is stacked on the part, default) or "REPLACE" (it takes the place of the
  // others). A click with a template already on the part removes it in both
  // modes. Drawing helper toggle « Ajouter / Remplacer ».
  templateBrushPartMode: "ADD",
  // « Copier le style » brush of ToolbarEditAnnotation (enabledDrawingMode
  // COPY_ANNOTATION_STYLE): values captured from the selected annotation when
  // the brush is armed — { sourceAnnotationId, annotationTemplateId, offsetZ,
  // height, strokeWidth, strokeWidthUnit } — applied to each clicked
  // annotation (useApplyCopiedAnnotationStyle). Null when not armed.
  copiedAnnotationStyle: null,
  // Which of the copied params a click applies (dropdown of the brush
  // button), persistent across arms.
  copyAnnotationStyleFields: {
    annotationTemplate: true,
    offsetZ: true,
    height: true,
    width: true,
  },
  // RAMP tool — transient params shown in the bottom drawing toolbar while the
  // "Rampe" tool is active. Not persisted on the annotation/template.
  rampWidthM: 1, // band width in meters, centered on the drawn median line
  rampDeltaHM: 0, // vertical delta (meters) over the median line length → slopePct
  // Opening (ouverture) tools drawn from a polyline/stripe centerline — last
  // line width entered by the user, reused next time such a tool is activated.
  // Defaults to 20 cm.
  openingStrokeWidth: 20,
  openingStrokeWidthUnit: "CM",
  //
  showLayerScreenCursor: false,
  printModeEnabled: false,
  //
  bgImageKey: "DEFAULT", // "DEFAULT"
  //
  mainBaseMapIsSelected: false,
  baseMapPoseInBg: { x: 40, y: 40, k: 1 },
  baseMapOpacity: 1,
  baseMapGrayScale: false,
  //
  clickInBgPosition: null, // { x, y }
  //
  selectedNode: null, // {id,nodeType,annotationType,entityId}
  selectedNodes: [], // Array of {id,nodeType,annotationType,entityId}
  editedNode: null, // {id,nodeType,annotationType,entityId}
  canTransformNode: false, // boolean
  wrapperMode: false, // true = show bbox wrapper for point-based annotations
  annotationToolbarPosition: null,
  // true while a finger drags a point (vertex): the selection toolbars hide
  touchPointDragActive: false,
  annotationsToolbarPosition: null,
  // 3D only: where the selected annotation was clicked (MainThreedEditor),
  // the 3D quick-action row renders just above that point. `space` =
  // "WORLD_3D"; the row falls back to the annotation's bbox when the anchor
  // is not its own (selection from a panel, from the 2D editor...). In 2D
  // the row is anchored on the geometry (bbox top-center) instead.
  tempAnnotationToolbarPosition: null,
  toolbarDragOffset: { x: 0, y: 0 },
  //
  legendFormat: {
    x: 1320,
    y: 216,
    width: 200,
    height: 50,
    fontSize: 12,
    showQty: true,
  },
  //
  imageModeEnabled: false,
  // Global "Capture" tool (right band, hotkey V). Same capture frame + options as
  // imageMode; the rect is inset by the capture drawer's own width so its
  // right edge stays visible (selectCaptureRightInset — the POV framing keeps
  // ignoring the panel). Never true together with imageModeEnabled.
  captureToolActive: false,
  // Format of the capture tool's right panel: true = the condensed black band
  // of icon buttons (ToolbarCaptureCondensed), false = the full tabbed panel
  // (PanelCaptureTool). Session-only, the capture tool is the only panel with
  // two formats.
  capturePanelCondensed: true,
  // Title typed in the capture tool's save bar — feeds the frame title banner
  // (usePovTitleText) while captureToolActive is on, and the export filename.
  captureTitleText: "",
  // Output format of the capture exports ("pdf" | "png" | "clipboard" | "pov")
  // — shared by SectionCaptureExport (all panels) and the capture tool's save
  // bar, so "Créer la capture" delivers in the format picked in the panel.
  // "pov" saves the framed view as a new point of view instead of a file.
  imageModeExportMode: "pdf",
  // File name typed in the capture tool's Capture tab — used by the save
  // bar's "Créer la capture" to name the delivered file.
  captureFileName: "capture",
  imageModeLegendSelected: false,
  // image mode capture rectangle (screen space)
  imageModeAspectRatio: "LANDSCAPE", // "LANDSCAPE" | "SQUARE" | "PORTRAIT"
  // Page size of the PDF export ("A4" | "A3", A3 by default). Same √2 aspect ratio on screen,
  // only the pdf-lib page dimensions differ.
  imageModePageFormat: "A3",
  imageModeHighRes: true, // when true, captureMapAsPng doubles the output pixel ratio
  imageModeShowWatermark: false, // when true, render the org's watermark SVG inside the capture rect
  imageModeShowLogo: false, // when true, render the org's logo SVG anchored bottom-right of the capture rect
  imageModeWhiteBackground: false, // when true, captureMapAsPng fills the canvas with white (no transparency)
  imageModeBorder: true, // when true, a rounded secondary border is drawn and pixels outside it are made transparent at capture
  // title banner (top-left of the capture rect) showing the POV description
  imageModeTitle: {
    visible: true,
    fontSize: 12,
  },
  // cartouche (title block) at the bottom-right of the capture frame, in
  // "CAPTURE" mode (see computeTitleBlockLayout) — capture tool only
  imageModeTitleBlock: {
    visible: false,
  },
  imageModeLabelsAutoLayout: false, // when true, labels are auto-arranged (display-only) to avoid overlaps
  imageModeLabelsInMargin: false, // when true (and autoLayout on), labels are packed in a band inside the capture rect border
  // legend overlay: x / y in screen pixels relative to the capture rect;
  // width / fontSize in page points (scaled by frame px / page pt at render,
  // like the cartouche, so the printed size does not depend on the viewport).
  // x/y default to null → resolved at render time to "top-right" of the
  // capture rect (so the default works for any aspect ratio + viewport).
  // The user dragging pins them to numeric pixel values.
  imageModeLegendOverlay: {
    x: null,
    y: null,
    width: 240,
    fontSize: 12,
    showQty: true,
    visible: true,
    hardCodedQtiesById: {}, // { [templateId]: number } manual qty overrides (session-only)
    qtyHiddenById: {}, // { [rowId]: true } rows whose quantity is hidden in the legend
    rowHiddenById: {}, // { [rowId]: true } rows removed from the legend of the capture
  },
  // Photos zone (PopperImages "Ex situ" honoured by the capture): the tiles
  // of the IMAGE annotations float over the plan inside the capture rect,
  // px relative to the rect. x/y/width null → resolved at render (right
  // column, under the legend's default spot, 30% of the rect wide); the
  // user dragging pins them. Session only, like the legend overlay.
  imageModeImagesOverlay: {
    x: null,
    y: null,
    width: null,
    gap: 8,
    visible: true,
  },
  // Legend rows mirrored by ImageModeOverlay ({ id, label, computedValue,
  // unit, computedLabel }) so the "Quantités manuelles" panel section can
  // edit overrides without recomputing the 2D/3D legend data.
  imageModeLegendQtyRows: [],
  //
  selectedAnnotationTemplateId: null,

  // baseMap
  clickInBaseMapPosition: null, // { x, y }

  // polyline
  drawingPolylinePoints: [], // Array of {x, y} in relative coordinates (0-1)

  // rectangle
  drawingRectanglePoints: [], // Array of {x, y} with max 2 points (diagonal corners)

  // segment
  drawingSegmentPoints: [], // Array of {x, y} with max 2 points (start and end)

  // files drop

  filesDrop: null, // {x, y, files}

  // view
  centerBaseMapTriggeredAt: null,
  filterByMainBaseMap: true,
  zoomTo: null,
  screenToBaseLocalUpdatedAt: null,

  // scale
  scaleInPx: null,
  angleInRad: null,
  scaleAnnotationId: null,
  anchorPositionScale: null,

  // IMAGE annotation tools (NodeImageToolbarOverlay)
  // Scale by a 2-click cote drawn on the image (IMAGE_SCALE drawing mode):
  // { annotationId, points?, lengthInPx?, anchorPosition? } — the popper
  // opens once anchorPosition is set. Survives setEnabledDrawingMode(null).
  imageScaleDraft: null,
  // Annotation whose image is being replaced (DialogChangeAnnotationImage).
  imageChangeAnnotationId: null,
  // Section mark located on a vertical base map (drawing helper switch
  // « Adapter l'échelle »): true = the base map scale is recalibrated from
  // the two clicks; false = the scale is kept (1st click = anchor, 2nd =
  // direction). Reset to false at each arming (startLocateBaseMapLink).
  baseMapLinkAdaptScale: false,

  // latlng
  anchorPositionLatLng: null,
  latLng: null,

  // fixed length
  fixedLength: null,
  fixedDims: null, // "x; y"

  // Rectangle X/Y typed-dimensions (keyboard-driven during RECTANGLE drawing,
  // displayed in the bottom-bar which lives outside the per-viewer providers,
  // so the state is in Redux rather than DrawingMetricsContext).
  rectXBuffer: "",
  rectYBuffer: "",
  rectCurrentAxis: null, // 'x' | 'y' | null
  rectHasFirstPoint: false,
  // RECTANGLE annotation placed with the 1-click tool: the point of the
  // rectangle held by the cursor (key of RECTANGLE_PLACEMENT_ANCHORS, cycled
  // with A — kept between placements) and its quarter turn (Lx / Ly swapped
  // in the placement frame, R — reset when the armed template changes).
  rectPlacementAnchor: "CENTER",
  rectPlacementQuarterTurned: false,
  // Letters shown for the two sides (X buffer side, Y buffer side): in 3D the
  // user axis (gizmo frame) each side runs along, so the user types a
  // dimension with X / Y / Z. The 2D rectangle keeps X / Y.
  rectSideAxes: ["X", "Y"],
  // Axis of the user frame the plane of a rectangle drawn in 3D is normal to
  // ("X" | "Y" | "Z"), or "AUTO": the natural plane of the view
  // (pickNaturalPlane). Cycled with N; back to "AUTO" when a tool is armed.
  rectNormalAxis: "AUTO",

  // Typed thickness / height entry while drawing (E = épaisseur → strokeWidth,
  // H = hauteur → height). Same keyboard mechanism as the rectangle X/Y dims,
  // but the value live-patches newAnnotation instead of moving geometry. Kept in
  // Redux so the bottom-bar fields (outside the per-viewer provider) can read the
  // active field to highlight it.
  metricInputField: null, // 'strokeWidth' | 'height' | null
  metricInputBuffer: "",

  // Segment-length constraint buffer (digits typed while drawing CLICK /
  // POLYLINE_CLICK / etc.). Mirrors the previous DrawingMetricsContext
  // state — moved to Redux so the bottom bar can read it.
  constraintBuffer: "",

  // « Répétition du motif » buffer ("*" / "*3", utils/patternRepeat.js):
  // typed while a click-drawn path is in progress (2D and 3D editors), the
  // next click / Enter appends the repeated pattern. Dropped with the mode.
  patternRepeatBuffer: "",

  // « Marches » (utils/drawingSteps.js): number of steps the next click of
  // a click-drawn path places between the last point and the clicked one
  // ("" = none), typed in the field of the drawing helper
  // (SectionDrawingSteps). `stepsFocusRequestId` asks that field to take the
  // focus (M key of the 2D / 3D editors), `stepsResetId` to release it (the
  // count was consumed by a click, or dropped with the mode).
  stepsBuffer: "",
  stepsFocusRequestId: 0,
  stepsResetId: 0,

  // last selected drawing tool per annotation template / tool type
  selectedToolKeyByTemplateId: {}, // { [templateId|toolType]: toolKey }

  // annotation type drawn by the "Dessin" tool (templateless annotations)
  templatelessDrawingShape: "POLYLINE",

  // last draft props (dimensions + colour) tuned in the drawing toolbar, per
  // annotation template, so re-arming the same template restores them as
  // defaults (session-only, not persisted to the template itself)
  draftPropsByTemplateId: {}, // { [templateId]: { height, width, ... } }

  // anchor snap mode
  anchorSourceAnnotationId: null, // annotation ID whose extremities will be anchored
  subtractSourceAnnotationId: null, // POLYGON ID being carved; next clicked annotation becomes a subtraction
  subtractTargetAnnotationId: null, // annotation being SUBTRACTED; clicked annotations become the carved sources
  sweepCreateNewAnnotation: false, // « Extruder le long d'une ligne »: false = the extrusion replaces the drawn profile, true = a new annotation is created and the profile kept
  sweepProfileAnnotationId: null, // POLYLINE used as PROFILE by « Extruder le long d'une ligne »; next clicked annotation is the guide
  subtractPermanently: false, // « Soustraire définitivement » (S): the picks are baked into the host mesh, no relation is kept

  // ortho snap
  orthoSnapAngleOffset: 0, // degrees

  // 2D editor settings (transient UI preferences).
  // Multiplier applied to the vertex handle size in NodePolylineStatic.
  vertexSizeMultiplier: 1,
  // Altimetry under the cursor: a badge following the pointer with the
  // altitude of the hovered annotation / scan base map relief (persisted on the
  // device, see editorSettingsLocalStorage).
  cursorAltitudeEnabled: false,

  // EDIT / no-mode: preserve joint angles (rectangles stay rectangles) during
  // vertex / segment drags. Toggled by the global padlock shown with the
  // segment-length cotes. Transient (not persisted). Default: unlocked.
  anglesLocked: false,

  // "No mode" overlay toggles on the selected annotation (transient,
  // session-wide like anglesLocked — never reset per annotation or mode):
  showSegmentCotes: false, // show the per-segment cotes (EDIT always shows them)
  segmentDragEnabled: false, // hovering a segment drags it (EDIT-like) instead of offering add-vertex

  // "Evider" confirmation dialog (DialogHollowOutAnnotation): the POLYGON
  // being carved (null = closed), opened by the overlay button and the "E"
  // shortcut. Excluded template ids are remembered for the session
  // (transient, not persisted); TEMPLATELESS_TEMPLATE_ID stands for the
  // template-less annotations.
  hollowOutDialogAnnotationId: null,
  hollowOutExcludedTemplateIds: [],

  // clipping plane (2D-defined cut plane, mirrored to the 3D viewer).
  // Coords are normalized [0..1] vs baseMap imageSize. Transient (not persisted).
  clippingPlanEnabled: false,
  clippingPlan: {
    pointA: null, // { x, y } normalized
    pointB: null, // { x, y } normalized
    sign: 1, // +1 / -1 : cut direction
    baseMapId: null,
  },

  // smart detect (unified activation across drawing tools)
  smartDetectEnabled: false, // switch "Actif" — when true, active drawing tool triggers its auto-detection algorithm
  smartDetectionPresent: false, // true when a detection is currently available (flashes the Space shortcut badge)
  loupeAspect: "SQUARE", // "SQUARE" | "LANDSCAPE" | "PORTRAIT"
  smartDetectMode: "HOVER", // "HOVER" (loupe-based, S) | "GLOBAL" (whole-plan, A) | "VECTOR" (wall vectorization, V)
  globalDetectionRunning: false, // true while the mocked global-detection async run is in flight
  // « Ligne auto » (AUTO_LINE command, Features/vectorImport): walls read from
  // the vectors of the base map. Session-only options of the drawing helper.
  autoLineType: "STRIP", // "STRIP" (bande) | "POLYLINE" (ligne) — what a detected wall becomes
  autoLineMinCm: 7, // thinnest wall read
  autoLineMaxCm: 30, // thickest wall read
  autoLineVisibleZoneOnly: true, // true → only the vectors of the visible zone are read
  autoLineTemplateId: null, // template armed when the command was launched (null → annotations without template)
  // Hover « Ligne auto » of the polyline / band drawing tools (base map with
  // vectors): the wall under the cursor flashes, Space creates it.
  autoLineHoverEnabled: false, // switch of the drawing helper (S)
  autoLineHoverJoin: true, // true → the created line is joined with the existing annotations

  // « Gabarit » section of the drawing helper (templateless line / surface /
  // pencil draws, hooks/useDrawTemplatePick): with the switch on (G), the
  // draft takes the template and the type of the annotation under the FIRST
  // click.
  templatePickEnabled: false, // switch of the drawing helper (G)
  // Annotation under the first click of the draw in progress:
  // { annotationId, annotationTemplateId, listingId, type, label, color }.
  templatePickSource: null,
  // Set while the source is applied — what G off / the end of the draw
  // restores: { draft, drawingMode, selectedListingId, appliedKey }.
  templatePickBase: null,

  // strip detection multi-band (used by STRIP + smart, POLYLINE_CLICK + smart)
  stripDetectionMultiple: false, // false → only the band closest to the loupe center; true → all parallel bands

  // SEGMENT tool hover detection (SEGMENT_SNAP) direction, cycled with D:
  // null (auto = best dark coverage) | "V" (vertical) | "H" (horizontal)
  segmentSnapDirection: null,

  // printable map (lazy mount for export/pdf only)
  showPrintableMap: false,

  // copy/paste of annotations
  // pasteClipboard: { sourceCenter, sourceMeterByPx, items: [ item, ... ] }
  //   sourceCenter — { x, y } GROUP bbox center across ALL copied annotations,
  //                  shared transform origin + ghost anchor (preserves relative
  //                  positions and rotates/flips the whole group rigidly).
  //   sourceMeterByPx — scale of the base map at Ctrl+C time; pasting on a map
  //                  with a different scale rescales the group by
  //                  sourceMeterByPx / targetMeterByPx so real-world
  //                  dimensions are preserved.
  //   items[]      — one entry per copied annotation, each:
  //     annotation       — source annotation object (hydrated, with template)
  //     basePoints       — pixel-image points snapshot at Ctrl+C (POLYGON/POLYLINE/STRIP)
  //     baseCuts         — pixel-image cut points snapshot (POLYGON only)
  //     basePoint        — pixel-image single point (POINT/MARKER)
  //     stripWidthPx     — STRIP only
  //     stripOrientation — STRIP only
  pasteClipboard: null,
  pasteTransform: { rotationDeg: 0, flipX: false },
  // copy/paste pattern detection sub-mode: null | "GLOBAL" | "HOVER"
  pasteDetectionMode: null,
  // « Segment similaire » (Space on a copied two-point segment):
  //   merge     — fuse the new segment with a wall of the same template and
  //               width whose end it touches (rule of « Fusionner si possible »)
  //   exactCopy — keep the copied length and place it on the pixel signature
  //               of the copy, instead of extending along the wall
  pasteSegmentOptions: { merge: false, exactCopy: false },

  // Chat « Réparation »: rectangle { x, y, width, height } in base-map
  // reference pixels picked with the CHAT_REPAIR drawing mode (2 clicks). It
  // survives leaving the drawing mode: the chat panel reads it, launches the
  // repair turn and clears it.
  chatRepairZone: null,
};

export const mapEditorSlice = createSlice({
  name: "mapEditors",
  initialState: mapEditorInitialState,
  reducers: {
    setOpenBaseMapSelector: (state, action) => {
      state.openBaseMapSelector = action.payload;
    },
    setShowCreateBaseMapSection: (state, action) => {
      state.showCreateBaseMapSection = action.payload;
    },
    //
    setSelectedBaseMapsListingId: (state, action) => {
      state.selectedBaseMapsListingId = action.payload;
    },
    setNewBaseMapListingName: (state, action) => {
      state.newBaseMapListingName = action.payload;
    },
    setSelectedMainBaseMapId: (state, action) => {
      console.log("[STATE] selectedBaseMapId", action.payload);
      state.selectedBaseMapId = action.payload;
      setInitSelectedMainBaseMapId(action.payload);
    },
    setLoadedMainBaseMapId: (state, action) => {
      state.loadedMainBaseMapId = action.payload;
    },
    toggleShowMapListingsPanel: (state) => {
      state.showMapListingsPanel = !state.showMapListingsPanel;
    },
    setEnabledDrawingMode: (state, action) => {
      const drawingMode = action.payload;
      state.patternRepeatBuffer = "";
      if (state.stepsBuffer) {
        state.stepsBuffer = "";
        state.stepsResetId += 1;
      }
      // On quitting a drawing mode, reset the in-progress smartDetect session
      // state so a subsequently relaunched tool starts clean (no inherited
      // detection mode / flags).
      if (!drawingMode) {
        resetDrawingSessionState(state);
        return;
      }
      state.enabledDrawingMode = drawingMode;
      state.showLayerScreenCursor = true;
      // Reset the localized-repair override whenever a tool is (re)selected.
      state.repairMode = "AUTO";
      state.rectNormalAxis = "AUTO";
      // Switching to a tool whose helper has no « Détection auto » card: drop
      // the detection armed by the previous tool, so no detection runs
      // without its switch being visible.
      if (!SMART_DETECT_UI_MODES.includes(drawingMode)) {
        state.smartDetectEnabled = false;
        state.smartDetectMode = "HOVER";
        state.smartDetectionPresent = false;
        state.stripDetectionMultiple = false;
        state.loupeAspect = "SQUARE";
      }
    },
    setDrawingHasFirstPoint: (state, action) => {
      state.drawingHasFirstPoint = action.payload;
    },
    setTouchFreehandEnabled: (state, action) => {
      state.touchFreehandEnabled = Boolean(action.payload);
    },
    setFreehandShape: (state, action) => {
      state.freehandShape = action.payload ?? null;
    },
    setFreehandDetectArcs: (state, action) => {
      state.freehandDetectArcs = Boolean(action.payload);
    },
    cycleFreehandShape: (state) => {
      state.freehandShape = getNextFreehandShape(state.freehandShape);
    },
    setTouchHasPendingPoint: (state, action) => {
      state.touchHasPendingPoint = Boolean(action.payload);
    },
    setRepairMode: (state, action) => {
      state.repairMode = action.payload;
    },
    setAutoMergeOnCommit: (state, action) => {
      state.autoMergeOnCommit = action.payload;
    },
    setAutoOffsetsOnCommit: (state, action) => {
      state.autoOffsetsOnCommit = action.payload;
    },
    setHeightCutOnCommit: (state, action) => {
      state.heightCutOnCommit = Boolean(action.payload);
    },
    setHeightCutDelta: (state, action) => {
      state.heightCutDelta = action.payload;
    },
    setHeightCutSide: (state, action) => {
      state.heightCutSide = action.payload;
    },
    setAvoidVisibleAnnotationsOnCommit: (state, action) => {
      state.avoidVisibleAnnotationsOnCommit = action.payload;
    },
    setRevolutionOnCommit: (state, action) => {
      state.revolutionOnCommit = Boolean(action.payload);
    },
    setJoinMergeIfPossible: (state, action) => {
      state.joinMergeIfPossible = action.payload;
    },
    setCoplanarPoints3d: (state, action) => {
      state.coplanarPoints3d = Boolean(action.payload);
    },
    setMeshBrushPartMode: (state, action) => {
      state.meshBrushPartMode = action.payload || "AUTO";
    },
    setMeshBrushCreateAnnotation: (state, action) => {
      state.meshBrushCreateAnnotation = Boolean(action.payload);
    },
    setMeshBrushIgnoreSoftEdges: (state, action) => {
      state.meshBrushIgnoreSoftEdges = Boolean(action.payload);
    },
    setMeshBrushEdgeAnnotationType: (state, action) => {
      const isStrip = action.payload === "STRIP";
      state.meshBrushEdgeAnnotationType = isStrip ? "STRIP" : "POLYLINE";
      if (isStrip) state.meshBrushCreateAnnotation = true;
    },
    setMeshBrushStripOrientation: (state, action) => {
      state.meshBrushStripOrientation = action.payload < 0 ? -1 : 1;
    },
    setSurfaceLayoutOverlap: (state, action) => {
      state.surfaceLayoutOverlap = Boolean(action.payload);
    },
    setSurfaceLayoutCorner: (state, action) => {
      state.surfaceLayoutCorner = (((Number(action.payload) || 0) % 4) + 4) % 4;
    },
    setSurfaceLayoutRotated: (state, action) => {
      state.surfaceLayoutRotated = Boolean(action.payload);
    },
    setMeshBrushFaceScopeMode: (state, action) => {
      state.meshBrushFaceScopeMode = normalizeFaceScopeMode(action.payload);
    },
    setEdgeScopeMode: (state, action) => {
      state.edgeScopeMode = normalizeEdgeScopeMode(action.payload);
    },
    setTemplateBrushDuplicateTarget: (state, action) => {
      state.templateBrushDuplicateTarget = Boolean(action.payload);
    },
    setTemplateBrushTargetMode: (state, action) => {
      state.templateBrushTargetMode =
        action.payload === "ANNOTATION" ? "ANNOTATION" : "PART";
    },
    setTemplateBrushPartMode: (state, action) => {
      state.templateBrushPartMode =
        action.payload === "REPLACE" ? "REPLACE" : "ADD";
    },
    setCopiedAnnotationStyle: (state, action) => {
      state.copiedAnnotationStyle = action.payload ?? null;
    },
    toggleCopyAnnotationStyleField: (state, action) => {
      const key = action.payload;
      if (!(key in state.copyAnnotationStyleFields)) return;
      state.copyAnnotationStyleFields[key] =
        !state.copyAnnotationStyleFields[key];
    },
    setRampWidthM: (state, action) => {
      state.rampWidthM = action.payload;
    },
    setRampDeltaHM: (state, action) => {
      state.rampDeltaHM = action.payload;
    },
    // payload: { strokeWidth, strokeWidthUnit? }
    setOpeningStrokeWidth: (state, action) => {
      const { strokeWidth, strokeWidthUnit } = action.payload ?? {};
      if (strokeWidth != null) state.openingStrokeWidth = strokeWidth;
      if (strokeWidthUnit != null)
        state.openingStrokeWidthUnit = strokeWidthUnit;
    },
    setMapEditorMode: (state, action) => {
      state.mapEditorMode = action.payload;
    },
    // scale
    setAnchorPositionScale: (state, action) => {
      state.anchorPositionScale = action.payload;
    },
    setScaleInPx: (state, action) => {
      state.scaleInPx = action.payload;
    },
    setAngleInRad: (state, action) => {
      state.angleInRad = action.payload;
    },
    setScaleAnnotationId: (state, action) => {
      state.scaleAnnotationId = action.payload;
    },
    // IMAGE annotation tools
    setImageScaleDraft: (state, action) => {
      state.imageScaleDraft = action.payload;
    },
    setImageChangeAnnotationId: (state, action) => {
      state.imageChangeAnnotationId = action.payload;
    },
    // BASE_MAP_LINK tools
    setBaseMapLinkAdaptScale: (state, action) => {
      state.baseMapLinkAdaptScale = Boolean(action.payload);
    },
    // latlng
    setAnchorPositionLatLng: (state, action) => {
      state.anchorPositionLatLng = action.payload;
    },
    setLatLng: (state, action) => {
      state.latLng = action.payload;
    },
    // layers
    setShowLayerScreenCursor: (state, action) => {
      state.showLayerScreenCursor = action.payload;
    },

    // print mode
    setPrintModeEnabled: (state, action) => {
      state.printModeEnabled = action.payload;
    },
    // bgImage
    setBgImageKey: (state, action) => {
      state.bgImageKey = action.payload;
    },
    setClickInBgPosition: (state, action) => {
      state.clickInBgPosition = action.payload;
    },
    // Main Base Map
    setMainBaseMapIsSelected: (state, action) => {
      state.mainBaseMapIsSelected = action.payload;
    },
    setBaseMapPoseInBg: (state, action) => {
      state.baseMapPoseInBg = action.payload;
    },
    setBaseMapOpacity: (state, action) => {
      state.baseMapOpacity = action.payload;
    },
    setBaseMapGrayScale: (state, action) => {
      state.baseMapGrayScale = action.payload;
    },
    // Legend
    setLegendFormat: (state, action) => {
      state.legendFormat = action.payload;
    },

    // Image mode
    setImageModeEnabled: (state, action) => {
      state.imageModeEnabled = action.payload;
      if (action.payload) state.captureToolActive = false;
      if (!action.payload) state.imageModeLegendSelected = false;
    },
    toggleImageModeEnabled: (state) => {
      state.imageModeEnabled = !state.imageModeEnabled;
      if (state.imageModeEnabled) state.captureToolActive = false;
      if (!state.imageModeEnabled) state.imageModeLegendSelected = false;
    },
    setCaptureToolActive: (state, action) => {
      state.captureToolActive = Boolean(action.payload);
      // The two frames disagree on rightInset — only one can drive the overlay.
      if (state.captureToolActive) state.imageModeEnabled = false;
      else state.imageModeLegendSelected = false;
    },
    setCapturePanelCondensed: (state, action) => {
      state.capturePanelCondensed = Boolean(action.payload);
    },
    setCaptureTitleText: (state, action) => {
      state.captureTitleText = action.payload ?? "";
    },
    setImageModeExportMode: (state, action) => {
      state.imageModeExportMode = action.payload;
    },
    setCaptureFileName: (state, action) => {
      state.captureFileName = action.payload ?? "";
    },
    setImageModeLegendSelected: (state, action) => {
      state.imageModeLegendSelected = action.payload;
    },
    setImageModeAspectRatio: (state, action) => {
      state.imageModeAspectRatio = action.payload;
    },
    setImageModePageFormat: (state, action) => {
      state.imageModePageFormat = action.payload;
    },
    setImageModeLegendOverlay: (state, action) => {
      state.imageModeLegendOverlay = action.payload;
    },
    setImageModeLegendQtyRows: (state, action) => {
      state.imageModeLegendQtyRows = action.payload;
    },
    setImageModeImagesOverlay: (state, action) => {
      state.imageModeImagesOverlay = action.payload;
    },
    setImageModeHighRes: (state, action) => {
      state.imageModeHighRes = action.payload;
    },
    setImageModeShowWatermark: (state, action) => {
      state.imageModeShowWatermark = action.payload;
    },
    setImageModeShowLogo: (state, action) => {
      state.imageModeShowLogo = action.payload;
    },
    setImageModeWhiteBackground: (state, action) => {
      state.imageModeWhiteBackground = action.payload;
    },
    setImageModeBorder: (state, action) => {
      state.imageModeBorder = Boolean(action.payload);
    },
    setImageModeTitle: (state, action) => {
      state.imageModeTitle = { ...state.imageModeTitle, ...action.payload };
    },
    setImageModeTitleBlock: (state, action) => {
      state.imageModeTitleBlock = {
        ...state.imageModeTitleBlock,
        ...action.payload,
      };
    },
    setImageModeLabelsAutoLayout: (state, action) => {
      state.imageModeLabelsAutoLayout = action.payload;
    },
    setImageModeLabelsInMargin: (state, action) => {
      state.imageModeLabelsInMargin = action.payload;
    },

    // Wrapper mode
    setWrapperMode: (state, action) => {
      state.wrapperMode = action.payload;
    },
    // Nodes
    setSelectedNode: (state, action) => {
      state.selectedNode = action.payload;
      state.wrapperMode = false;
    },
    setSelectedNodes: (state, action) => {
      state.selectedNodes = action.payload;
    },
    toggleSelectedNode: (state, action) => {
      const node = action.payload;
      if (state.selectedNodes.map((n) => n.nodeId).includes(node.nodeId)) {
        state.selectedNodes = state.selectedNodes.filter(
          (n) => n.nodeId !== node.nodeId
        );
      } else {
        state.selectedNodes.push(node);
      }
    },
    addSelectedNodes: (state, action) => {
      const nodes = action.payload;
      state.selectedNodes.push(...nodes);
    },
    removeSelectedNodes: (state, action) => {
      const nodes = action.payload;
      state.selectedNodes = state.selectedNodes.filter(
        (node) => !nodes.map((node) => node.nodeId).includes(node.nodeId)
      );
    },
    setEditedNode: (state, action) => {
      state.editedNode = action.payload;
    },
    setCanTransformNode: (state, action) => {
      state.canTransformNode = action.payload;
    },
    setTouchPointDragActive: (state, action) => {
      state.touchPointDragActive = Boolean(action.payload);
    },
    setAnnotationToolbarPosition: (state, action) => {
      state.annotationToolbarPosition = action.payload;
    },
    setToolbarDragOffset: (state, action) => {
      state.toolbarDragOffset = action.payload;
    },
    setAnnotationsToolbarPosition: (state, action) => {
      state.annotationsToolbarPosition = action.payload;
    },
    setTempAnnotationToolbarPosition: (state, action) => {
      state.tempAnnotationToolbarPosition = action.payload;
    },

    // Annotation template
    setSelectedAnnotationTemplateId: (state, action) => {
      state.selectedAnnotationTemplateId = action.payload;
    },
    // baseMap
    setClickInBaseMapPosition: (state, action) => {
      state.clickInBaseMapPosition = action.payload;
    },

    // polyline
    setDrawingPolylinePoints: (state, action) => {
      state.drawingPolylinePoints = action.payload;
    },
    addPolylinePoint: (state, action) => {
      const point = action.payload;
      state.drawingPolylinePoints.push(point);
    },
    clearDrawingPolylinePoints: (state) => {
      state.drawingPolylinePoints = [];
    },

    // rectangle
    setDrawingRectanglePoints: (state, action) => {
      state.drawingRectanglePoints = action.payload;
    },
    addRectanglePoint: (state, action) => {
      const point = action.payload;
      // Only allow max 2 points for rectangle
      if (state.drawingRectanglePoints.length < 2) {
        state.drawingRectanglePoints.push(point);
      }
    },
    clearDrawingRectanglePoints: (state) => {
      state.drawingRectanglePoints = [];
    },

    // segment
    setDrawingSegmentPoints: (state, action) => {
      state.drawingSegmentPoints = action.payload;
    },
    addSegmentPoint: (state, action) => {
      const point = action.payload;
      // Only allow max 2 points for segment
      if (state.drawingSegmentPoints.length < 2) {
        state.drawingSegmentPoints.push(point);
      }
    },
    clearDrawingSegmentPoints: (state) => {
      state.drawingSegmentPoints = [];
    },

    // files drop
    setFilesDrop: (state, action) => {
      state.filesDrop = action.payload;
    },

    // baseMap - view
    triggerCenterBaseMap: (state) => {
      console.log("[STATE] centerBaseMapTriggeredAt", Date.now());
      state.centerBaseMapTriggeredAt = Date.now();
    },

    setFilterByMainBaseMap: (state, action) => {
      state.filterByMainBaseMap = action.payload;
    },
    setZoomTo: (state, action) => {
      const zoomTo = action.payload;
      state.zoomTo = { ...zoomTo, triggeredAt: Date.now() };
    },
    triggerScreenToBaseLocalUpdate: (state) => {
      state.screenToBaseLocalUpdatedAt = Date.now();
    },

    // fixed length
    setFixedLength: (state, action) => {
      state.fixedLength = action.payload;
    },
    setFixedDims: (state, action) => {
      state.fixedDims = action.payload;
    },

    // rectangle typed X/Y dimensions
    setRectXBuffer: (state, action) => {
      state.rectXBuffer = action.payload;
    },
    setRectYBuffer: (state, action) => {
      state.rectYBuffer = action.payload;
    },
    appendToRectXBuffer: (state, action) => {
      state.rectXBuffer = state.rectXBuffer + action.payload;
    },
    appendToRectYBuffer: (state, action) => {
      state.rectYBuffer = state.rectYBuffer + action.payload;
    },
    deleteLastRectXBuffer: (state) => {
      state.rectXBuffer = state.rectXBuffer.slice(0, -1);
    },
    deleteLastRectYBuffer: (state) => {
      state.rectYBuffer = state.rectYBuffer.slice(0, -1);
    },
    toggleRectXBufferSign: (state) => {
      state.rectXBuffer = state.rectXBuffer.startsWith("-")
        ? state.rectXBuffer.slice(1)
        : "-" + state.rectXBuffer;
    },
    toggleRectYBufferSign: (state) => {
      state.rectYBuffer = state.rectYBuffer.startsWith("-")
        ? state.rectYBuffer.slice(1)
        : "-" + state.rectYBuffer;
    },
    setRectCurrentAxis: (state, action) => {
      state.rectCurrentAxis = action.payload;
    },
    setRectHasFirstPoint: (state, action) => {
      state.rectHasFirstPoint = action.payload;
    },
    setRectSideAxes: (state, action) => {
      const axes = action.payload;
      state.rectSideAxes =
        Array.isArray(axes) && axes.length === 2 ? axes : ["X", "Y"];
    },
    setRectNormalAxis: (state, action) => {
      state.rectNormalAxis = NORMAL_AXES.includes(action.payload)
        ? action.payload
        : "AUTO";
    },
    cycleRectNormalAxis: (state) => {
      state.rectNormalAxis = nextNormalAxis(state.rectNormalAxis);
    },
    setRectPlacementAnchor: (state, action) => {
      state.rectPlacementAnchor = action.payload || "CENTER";
    },
    setRectPlacementQuarterTurned: (state, action) => {
      state.rectPlacementQuarterTurned = Boolean(action.payload);
    },
    clearRectDims: (state) => {
      state.rectXBuffer = "";
      state.rectYBuffer = "";
      state.rectCurrentAxis = null;
      state.rectSideAxes = ["X", "Y"];
    },

    // typed thickness / height entry (E / H)
    setMetricInputField: (state, action) => {
      state.metricInputField = action.payload; // 'strokeWidth' | 'height' | null
      state.metricInputBuffer = "";
    },
    appendToMetricInputBuffer: (state, action) => {
      state.metricInputBuffer = state.metricInputBuffer + action.payload;
    },
    deleteLastMetricInputBuffer: (state) => {
      state.metricInputBuffer = state.metricInputBuffer.slice(0, -1);
    },
    clearMetricInput: (state) => {
      state.metricInputField = null;
      state.metricInputBuffer = "";
    },

    // segment-length constraint buffer
    setConstraintBuffer: (state, action) => {
      state.constraintBuffer = action.payload;
    },
    appendToConstraintBuffer: (state, action) => {
      state.constraintBuffer = state.constraintBuffer + action.payload;
    },
    deleteLastConstraintBuffer: (state) => {
      state.constraintBuffer = state.constraintBuffer.slice(0, -1);
    },
    clearConstraintBuffer: (state) => {
      state.constraintBuffer = "";
    },

    // « Répétition du motif » buffer — payload = the typed key. One typed
    // buffer at a time: opening a repetition drops the typed length.
    appendToPatternRepeatBuffer: (state, action) => {
      const next = appendKeyToPatternRepeatBuffer(
        state.patternRepeatBuffer,
        action.payload
      );
      if (next && !state.patternRepeatBuffer) state.constraintBuffer = "";
      if (next && state.stepsBuffer) {
        state.stepsBuffer = "";
        state.stepsResetId += 1;
      }
      state.patternRepeatBuffer = next;
    },
    deleteLastPatternRepeatBuffer: (state) => {
      state.patternRepeatBuffer = state.patternRepeatBuffer.slice(0, -1);
    },
    clearPatternRepeatBuffer: (state) => {
      state.patternRepeatBuffer = "";
    },

    // « Marches » — one pending extra at a time: typing a count drops a
    // pending `*N` repetition.
    setStepsBuffer: (state, action) => {
      state.stepsBuffer = sanitizeStepsBuffer(action.payload);
      if (state.stepsBuffer) state.patternRepeatBuffer = "";
    },
    requestStepsFocus: (state) => {
      state.stepsFocusRequestId += 1;
      state.patternRepeatBuffer = "";
    },
    // Count consumed by a click / dropped: the field is emptied and blurred.
    clearStepsBuffer: (state) => {
      state.stepsBuffer = "";
      state.stepsResetId += 1;
    },

    // selected tool per template
    setSelectedToolKeyForTemplate: (state, action) => {
      const { templateId, toolKey } = action.payload;
      state.selectedToolKeyByTemplateId[templateId] = toolKey;
    },

    setTemplatelessDrawingShape: (state, action) => {
      state.templatelessDrawingShape = action.payload;
    },

    // Remember the last draft properties (dimensions + colour) the user tuned in
    // the drawing toolbar, keyed by annotationTemplateId, so re-arming the same
    // template restores them as defaults (session-only, not persisted to the
    // template itself). Merge rather than replace so partial edits accumulate.
    setDraftPropsForTemplate: (state, action) => {
      const { templateId, props } = action.payload;
      if (!templateId || !props) return;
      state.draftPropsByTemplateId[templateId] = {
        ...state.draftPropsByTemplateId[templateId],
        ...props,
      };
    },

    // anchor snap
    setAnchorSourceAnnotationId: (state, action) => {
      state.anchorSourceAnnotationId = action.payload;
      state.showLayerScreenCursor = Boolean(action.payload);
    },

    // subtraction pick mode — the pivot annotation is the one being CARVED,
    // each clicked annotation is subtracted from it.
    setSubtractSourceAnnotationId: (state, action) => {
      state.subtractSourceAnnotationId = action.payload;
      state.subtractTargetAnnotationId = null; // the two directions are exclusive
      if (action.payload) state.sweepProfileAnnotationId = null;
      state.showLayerScreenCursor = Boolean(action.payload);
      // Destructive option: off again every time a mode is armed.
      if (action.payload) state.subtractPermanently = false;
    },

    // reverse subtraction pick mode — the pivot annotation is the one being
    // SUBTRACTED, each clicked annotation becomes a carved source.
    setSubtractTargetAnnotationId: (state, action) => {
      state.subtractTargetAnnotationId = action.payload;
      state.subtractSourceAnnotationId = null; // the two directions are exclusive
      if (action.payload) state.sweepProfileAnnotationId = null;
      state.showLayerScreenCursor = Boolean(action.payload);
      if (action.payload) state.subtractPermanently = false;
    },

    // « Extruder le long d'une ligne » pick mode — the armed annotation is
    // the PROFILE, the next clicked annotation the guide (one shot). Exclusive
    // with the subtraction pick modes.
    setSweepCreateNewAnnotation: (state, action) => {
      state.sweepCreateNewAnnotation = Boolean(action.payload);
    },
    setSweepProfileAnnotationId: (state, action) => {
      state.sweepProfileAnnotationId = action.payload;
      state.showLayerScreenCursor = Boolean(action.payload);
      if (action.payload) {
        state.subtractSourceAnnotationId = null;
        state.subtractTargetAnnotationId = null;
      }
    },

    // « Soustraire définitivement » switch of the subtraction pick modes.
    setSubtractPermanently: (state, action) => {
      state.subtractPermanently = Boolean(action.payload);
    },
    toggleSubtractPermanently: (state) => {
      state.subtractPermanently = !state.subtractPermanently;
    },

    // ortho snap
    setOrthoSnapAngleOffset: (state, action) => {
      state.orthoSnapAngleOffset = action.payload;
    },

    // 2D editor settings
    setVertexSizeMultiplier: (state, action) => {
      state.vertexSizeMultiplier = action.payload;
    },
    setCursorAltitudeEnabled: (state, action) => {
      state.cursorAltitudeEnabled = Boolean(action.payload);
    },
    setAnglesLocked: (state, action) => {
      state.anglesLocked = Boolean(action.payload);
    },
    setShowSegmentCotes: (state, action) => {
      state.showSegmentCotes = Boolean(action.payload);
    },
    setSegmentDragEnabled: (state, action) => {
      state.segmentDragEnabled = Boolean(action.payload);
    },
    setHollowOutDialogAnnotationId: (state, action) => {
      state.hollowOutDialogAnnotationId = action.payload ?? null;
    },
    setHollowOutExcludedTemplateIds: (state, action) => {
      state.hollowOutExcludedTemplateIds = action.payload ?? [];
    },

    // clipping plane (2D-defined cut plane)
    setClippingPlanEnabled: (state, action) => {
      state.clippingPlanEnabled = action.payload;
    },
    setClippingPlan: (state, action) => {
      // partial merge of { pointA, pointB, sign, baseMapId }
      state.clippingPlan = { ...state.clippingPlan, ...action.payload };
    },
    setClippingPlanSign: (state, action) => {
      state.clippingPlan.sign = action.payload;
    },
    setStripDetectionMultiple: (state, action) => {
      state.stripDetectionMultiple = action.payload;
    },
    setSegmentSnapDirection: (state, action) => {
      state.segmentSnapDirection = action.payload;
    },

    // smart detect
    setSmartDetectEnabled: (state, action) => {
      state.smartDetectEnabled = action.payload;
      if (action.payload) {
        // One hover detection at a time (same green layer, same Space).
        state.autoLineHoverEnabled = false;
        if (state.loupeAspect === "SQUARE") state.loupeAspect = "LANDSCAPE";
      } else {
        state.loupeAspect = "SQUARE";
      }
    },
    toggleSmartDetectEnabled: (state) => {
      state.smartDetectEnabled = !state.smartDetectEnabled;
      if (state.smartDetectEnabled) {
        state.autoLineHoverEnabled = false;
        if (state.loupeAspect === "SQUARE") state.loupeAspect = "LANDSCAPE";
      } else {
        state.loupeAspect = "SQUARE";
      }
    },
    setSmartDetectionPresent: (state, action) => {
      state.smartDetectionPresent = action.payload;
    },
    setSmartDetectMode: (state, action) => {
      state.smartDetectMode = action.payload;
    },
    setGlobalDetectionRunning: (state, action) => {
      state.globalDetectionRunning = action.payload;
    },
    // « Ligne auto »: partial update of { type, minCm, maxCm,
    // visibleZoneOnly, templateId }.
    setAutoLineOptions: (state, action) => {
      const { type, minCm, maxCm, visibleZoneOnly, templateId } =
        action.payload ?? {};
      if (type === "STRIP" || type === "POLYLINE") state.autoLineType = type;
      if (Number.isFinite(minCm) && minCm > 0) state.autoLineMinCm = minCm;
      if (Number.isFinite(maxCm) && maxCm > 0) state.autoLineMaxCm = maxCm;
      if (typeof visibleZoneOnly === "boolean")
        state.autoLineVisibleZoneOnly = visibleZoneOnly;
      if (templateId !== undefined) state.autoLineTemplateId = templateId;
    },

    // Hover « Ligne auto »: on, it takes over from the image detection
    // (smartDetect) — one hover detection at a time.
    setAutoLineHoverEnabled: (state, action) => {
      state.autoLineHoverEnabled = Boolean(action.payload);
      if (state.autoLineHoverEnabled) {
        state.smartDetectEnabled = false;
        state.loupeAspect = "SQUARE";
      }
    },
    setTemplatePickEnabled: (state, action) => {
      state.templatePickEnabled = Boolean(action.payload);
    },
    setTemplatePickSource: (state, action) => {
      state.templatePickSource = action.payload ?? null;
    },
    setTemplatePickBase: (state, action) => {
      state.templatePickBase = action.payload ?? null;
    },
    setAutoLineHoverJoin: (state, action) => {
      state.autoLineHoverJoin = Boolean(action.payload);
    },

    // loupe aspect
    setLoupeAspect: (state, action) => {
      state.loupeAspect = action.payload;
    },
    cycleLoupeAspect: (state) => {
      // Skip SQUARE: in smartDetect mode, only landscape ↔ portrait makes sense.
      state.loupeAspect =
        state.loupeAspect === "LANDSCAPE" ? "PORTRAIT" : "LANDSCAPE";
    },
    setShowPrintableMap: (state, action) => {
      state.showPrintableMap = action.payload;
    },

    // copy/paste of annotations
    setPasteClipboard: (state, action) => {
      state.pasteClipboard = action.payload;
      state.pasteTransform = { rotationDeg: 0, flipX: false };
      state.pasteDetectionMode = null;
    },
    clearPasteClipboard: (state) => {
      state.pasteClipboard = null;
      state.pasteTransform = { rotationDeg: 0, flipX: false };
      state.pasteDetectionMode = null;
    },
    setPasteDetectionMode: (state, action) => {
      // Normalize the former adjust mode to the unified local detector.
      state.pasteDetectionMode =
        action.payload === "ADJUST" ? "HOVER" : action.payload;
    },
    setPasteSegmentOptions: (state, action) => {
      state.pasteSegmentOptions = {
        ...state.pasteSegmentOptions,
        ...action.payload,
      };
    },

    // chat « Réparation » zone
    setChatRepairZone: (state, action) => {
      state.chatRepairZone = action.payload ?? null;
    },
    clearChatRepairZone: (state) => {
      state.chatRepairZone = null;
    },
    rotatePasteClipboard: (state) => {
      state.pasteTransform.rotationDeg =
        (state.pasteTransform.rotationDeg + 90) % 360;
    },
    flipPasteClipboardX: (state) => {
      state.pasteTransform.flipX = !state.pasteTransform.flipX;
    },
  },
  extraReducers: (builder) => {
    // A MODULE switch stops the drawing in progress. enabledDrawingMode is
    // global, so an armed tool would otherwise be inherited by the editor the
    // target module mounts (BASE_MAPS mounts its own MainMapEditorV3): that
    // fresh instance would run the smartDetect ROI update from its mount-time
    // camera reset while its baseMap is still loading. Resetting here (and not
    // in useSwitchViewer) guarantees the flag is already null in the render
    // that mounts the new editor, and covers every setSelectedViewerKey
    // dispatcher. Keyed on the MODULE switch only — the 2D↔3D editor toggle
    // (T) goes through setModuleEditorKey and keeps the armed tool.
    builder.addCase(setSelectedViewerKey, (state, action) => {
      resetDrawingSessionState(state);
      // "Export rapide" (imageMode) only exists in the modules hosting the
      // PRINT tool (see useRightPanelTools): leaving them disarms the framing
      // so it cannot leak into POV / Zones / BaseMaps, which display the same
      // shared 2D editor instance.
      if (!["MAP", "THREED", "MESHES"].includes(action.payload)) {
        state.imageModeEnabled = false;
        state.imageModeLegendSelected = false;
      }
    });
  },
});

export const {
  //
  setOpenBaseMapSelector,
  setShowCreateBaseMapSection,
  //
  setSelectedBaseMapsListingId,
  setNewBaseMapListingName,
  setSelectedMainBaseMapId,
  setLoadedMainBaseMapId,
  //
  toggleShowMapListingsPanel,
  setEnabledDrawingMode,
  setDrawingHasFirstPoint,
  setTouchFreehandEnabled,
  setFreehandShape,
  cycleFreehandShape,
  setFreehandDetectArcs,
  setTouchHasPendingPoint,
  setRepairMode,
  setAutoMergeOnCommit,
  setHeightCutOnCommit,
  setHeightCutDelta,
  setHeightCutSide,
  setJoinMergeIfPossible,
  setCoplanarPoints3d,
  setMeshBrushPartMode,
  setMeshBrushCreateAnnotation,
  setMeshBrushIgnoreSoftEdges,
  setMeshBrushEdgeAnnotationType,
  setMeshBrushStripOrientation,
  setSurfaceLayoutOverlap,
  setSurfaceLayoutCorner,
  setSurfaceLayoutRotated,
  setMeshBrushFaceScopeMode,
  setEdgeScopeMode,
  setTemplateBrushDuplicateTarget,
  setTemplateBrushTargetMode,
  setTemplateBrushPartMode,
  setCopiedAnnotationStyle,
  toggleCopyAnnotationStyleField,
  setAutoOffsetsOnCommit,
  setAvoidVisibleAnnotationsOnCommit,
  setRevolutionOnCommit,
  setRampWidthM,
  setRampDeltaHM,
  setOpeningStrokeWidth,
  setMapEditorMode,
  //
  setAnchorPositionScale,
  setScaleInPx,
  setAngleInRad,
  setScaleAnnotationId,
  setImageScaleDraft,
  setImageChangeAnnotationId,
  setBaseMapLinkAdaptScale,
  //
  setAnchorPositionLatLng,
  setLatLng,
  //
  setShowLayerScreenCursor,
  //
  setPrintModeEnabled,
  //
  setBgImageKey,
  setClickInBgPosition,
  //
  setMainBaseMapIsSelected,
  setBaseMapPoseInBg,
  setBaseMapGrayScale,
  setBaseMapOpacity,
  //
  setWrapperMode,
  setSelectedNode,
  setSelectedNodes,
  addSelectedNodes,
  toggleSelectedNode,
  removeSelectedNodes,
  setEditedNode,
  setCanTransformNode,
  setAnnotationToolbarPosition,
  setTouchPointDragActive,
  setToolbarDragOffset,
  setAnnotationsToolbarPosition,
  setTempAnnotationToolbarPosition,
  //
  setLegendFormat,
  //
  setImageModeEnabled,
  toggleImageModeEnabled,
  setCaptureToolActive,
  setCapturePanelCondensed,
  setCaptureTitleText,
  setCaptureFileName,
  setImageModeExportMode,
  setImageModeLegendSelected,
  setImageModeAspectRatio,
  setImageModePageFormat,
  setImageModeLegendOverlay,
  setImageModeLegendQtyRows,
  setImageModeImagesOverlay,
  setImageModeHighRes,
  setImageModeShowWatermark,
  setImageModeShowLogo,
  setImageModeWhiteBackground,
  setImageModeBorder,
  setImageModeTitle,
  setImageModeTitleBlock,
  setImageModeLabelsAutoLayout,
  setImageModeLabelsInMargin,
  //
  setSelectedAnnotationTemplateId,
  // baseMap
  setClickInBaseMapPosition,

  // polyline
  setDrawingPolylinePoints,
  addPolylinePoint,
  clearDrawingPolylinePoints,

  // fixed
  setFixedLength,
  setFixedDims,

  // rectangle typed X/Y dimensions
  setRectXBuffer,
  setRectYBuffer,
  appendToRectXBuffer,
  appendToRectYBuffer,
  deleteLastRectXBuffer,
  deleteLastRectYBuffer,
  toggleRectXBufferSign,
  toggleRectYBufferSign,
  setRectCurrentAxis,
  setRectHasFirstPoint,
  setRectSideAxes,
  setRectNormalAxis,
  cycleRectNormalAxis,
  clearRectDims,
  setRectPlacementAnchor,
  setRectPlacementQuarterTurned,

  // typed thickness / height entry (E / H)
  setMetricInputField,
  appendToMetricInputBuffer,
  deleteLastMetricInputBuffer,
  clearMetricInput,

  // segment-length constraint buffer
  setConstraintBuffer,
  appendToConstraintBuffer,
  deleteLastConstraintBuffer,
  clearConstraintBuffer,
  appendToPatternRepeatBuffer,
  deleteLastPatternRepeatBuffer,
  clearPatternRepeatBuffer,
  setStepsBuffer,
  requestStepsFocus,
  clearStepsBuffer,

  // rectangle
  setDrawingRectanglePoints,
  addRectanglePoint,
  clearDrawingRectanglePoints,

  // segment
  setDrawingSegmentPoints,
  addSegmentPoint,
  clearDrawingSegmentPoints,

  // files drop
  setFilesDrop,

  // view
  triggerCenterBaseMap,
  setFilterByMainBaseMap,
  setZoomTo,
  triggerScreenToBaseLocalUpdate,
  // dialogs

  // selected tool per template
  setSelectedToolKeyForTemplate,
  setTemplatelessDrawingShape,
  setDraftPropsForTemplate,

  // anchor snap
  setAnchorSourceAnnotationId,
  setSubtractSourceAnnotationId,
  setSubtractTargetAnnotationId,
  setSweepCreateNewAnnotation,
  setSweepProfileAnnotationId,
  setSubtractPermanently,
  toggleSubtractPermanently,

  // ortho snap
  setOrthoSnapAngleOffset,
  setVertexSizeMultiplier,
  setCursorAltitudeEnabled,
  setAnglesLocked,
  setShowSegmentCotes,
  setHollowOutDialogAnnotationId,
  setHollowOutExcludedTemplateIds,
  setSegmentDragEnabled,

  // clipping plane
  setClippingPlanEnabled,
  setClippingPlan,
  setClippingPlanSign,

  // strip detection
  setStripDetectionMultiple,
  setSegmentSnapDirection,

  // smart detect
  setSmartDetectEnabled,
  toggleSmartDetectEnabled,
  setSmartDetectionPresent,
  setSmartDetectMode,
  setGlobalDetectionRunning,
  setAutoLineOptions,
  setAutoLineHoverEnabled,
  setTemplatePickEnabled,
  setTemplatePickSource,
  setTemplatePickBase,
  setAutoLineHoverJoin,

  // loupe aspect
  setLoupeAspect,
  cycleLoupeAspect,

  // printable map
  setShowPrintableMap,

  // copy/paste
  setPasteClipboard,
  clearPasteClipboard,
  rotatePasteClipboard,
  flipPasteClipboardX,
  setPasteDetectionMode,
  setPasteSegmentOptions,

  // chat « Réparation » zone
  setChatRepairZone,
  clearChatRepairZone,
} = mapEditorSlice.actions;

export default mapEditorSlice.reducer;
