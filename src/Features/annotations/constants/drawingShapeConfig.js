import theme from "Styles/theme";

import {
  MESH_BRUSH_TOOL_KEY,
  WALK_BRUSH_TOOL_KEY,
} from "Features/meshPaint/constants/meshPaintConstants";
import { SURFACE_LAYOUT_TOOL_KEY } from "Features/surfaceLayout/constants/surfaceLayoutConstants";
import { COLOR_DETECT_MODE } from "Features/mapEditor/constants/colorDetectMode";
import {
  DEFAULT_COTE_DECIMALS,
  DEFAULT_COTE_STYLE,
  DEFAULT_COTE_UNIT,
} from "Features/annotations/constants/coteDisplayDefaults";

const secondary = theme.palette.secondary.main;

// ---------------------------------------------------------------------------
// DRAWING_SHAPE_CONFIG — single source of truth for each drawingShape
// ---------------------------------------------------------------------------
//
// drawingShape = what the annotation looks like on the map / in the legend.
// Each entry defines:
//   - label:            UI display name
//   - annotationType:   the annotation `type` written to DB
//   - tools:            available drawing tool keys (from drawingTools.jsx)
//   - configurableProps: style properties that can be set on a template
//   - defaults:         default values for those properties
//   - shapeCategory:    icon category for AnnotationTemplateIcon rendering
// ---------------------------------------------------------------------------

const DRAWING_SHAPE_CONFIG = {
  MARKER: {
    label: "Repère",
    annotationType: "MARKER",
    tools: ["ONE_CLICK"],
    configurableProps: ["fillColor", "iconKey"],
    defaults: {
      fillColor: "#f44336",
      iconKey: "circle",
    },
    shapeCategory: "circle",
  },
  POINT: {
    label: "Point",
    annotationType: "POINT",
    tools: ["ONE_CLICK"],
    configurableProps: ["fillColor", "variant", "size", "sizeUnit", "height"],
    defaults: {
      fillColor: "#2196f3",
      variant: "CIRCLE",
      size: 20,
      sizeUnit: "PX",
    },
    shapeCategory: "circle",
  },
  TEXT: {
    label: "Texte",
    annotationType: "TEXT",
    tools: ["ONE_CLICK"],
    configurableProps: ["fillColor"],
    defaults: {
      fillColor: secondary,
    },
    shapeCategory: "circle",
  },
  LABEL: {
    label: "Étiquette",
    annotationType: "LABEL",
    tools: ["ONE_CLICK"],
    configurableProps: ["fillColor"],
    defaults: {
      fillColor: secondary,
    },
    shapeCategory: "circle",
  },
  // FREE_TEXT — a free text box placed with a single click. MAP-FIXED: it
  // zooms with the plan (fontSize / width are base-map image px). Text lives
  // in the annotation's own `textContent` prop (NOT `label`). Geometry =
  // inline normalized labelPoint (box center) + targetPoint (connector
  // anchor, coincident at commit); the optional leader line only renders
  // when hasConnector is on.
  FREE_TEXT: {
    label: "Texte",
    annotationType: "FREE_TEXT",
    tools: ["ONE_CLICK"],
    configurableProps: [
      "fillColor",
      "hasBackground",
      "textColor",
      "borderColor",
      "fontFamily",
      "fontSize",
      // Page format A4 / A3 — LEGACY: only read when the base map has no
      // print zone (freeTextConstants.getTextPageScale); no UI writes it.
      "pageFormat",
      "fontWeight",
      "fontItalic",
      "fontUnderline",
      "textAlign",
      "hasBorder",
      "hasPadding",
      "hasConnector",
    ],
    defaults: {
      fillColor: "#ffffff",
      hasBackground: true,
      textColor: "#000000",
      borderColor: "#000000",
      fontFamily: "Roboto",
      fontSize: 14,
      pageFormat: "A4",
      fontWeight: "normal",
      fontItalic: false,
      fontUnderline: false,
      textAlign: "LEFT",
      hasBorder: false,
      hasPadding: true,
      hasConnector: false,
    },
    shapeCategory: "circle",
  },
  // TABLE — a table (Features/tableAnnotations) placed with a single click.
  // MAP-FIXED like FREE_TEXT (sizes in page points of the print zone).
  // Everything that describes it lives in ONE object, `table` (columns,
  // rows, header, style): the template's one is copied onto the annotation at
  // placement, then each annotation owns its table. Geometry = the LABEL
  // storage model, labelPoint being the TOP-LEFT corner of the table.
  TABLE: {
    label: "Tableau",
    annotationType: "TABLE",
    tools: ["ONE_CLICK"],
    configurableProps: ["table", "pageFormat"],
    defaults: {
      pageFormat: "A4",
    },
    shapeCategory: "circle",
  },
  // DETAIL — a "detail bubble": white circle with a thick ring containing a
  // short label, plus a filled triangular arrow whose TIP is the annotation's
  // stored point. arrowAngle (degrees, SVG screen convention: 0 = right,
  // clockwise-positive) orients the arrow; the bubble sits opposite it at a
  // fixed SCREEN-px distance, so the tip never moves on rotation or zoom.
  DETAIL: {
    label: "Détail",
    annotationType: "DETAIL",
    tools: ["ONE_CLICK"],
    configurableProps: ["fillColor"],
    defaults: {
      fillColor: secondary,
      arrowAngle: 0,
    },
    shapeCategory: "circle",
  },
  IMAGE: {
    label: "Image",
    annotationType: "IMAGE",
    tools: ["ONE_CLICK"],
    // isObject2D: « Objet 2D » — a scaled symbol (not a photo): fixed size,
    // no scale / change-image buttons, ignored by the Photos panel.
    configurableProps: ["image", "meterByPx", "isObject2D"],
    defaults: {},
    shapeCategory: "circle",
  },
  POLYLINE: {
    label: "Ligne",
    annotationType: "POLYLINE",
    tools: [
      "POLYLINE_CLICK",
      "POLYLINE_SEGMENT",
      "POLYLINE_RECTANGLE",
      "POLYLINE_CIRCLE",
      "POLYLINE_CIRCLE_RADIUS",
      "POLYLINE_ARC",
      // « Dessin libre » (2D editor): trace between two clicks.
      "POLYLINE_FREEHAND",
      "STRIP",
      "STRIP_SEGMENT",
      // « Pinceau » (paints edges in 3D, converts / duplicates annotations
      // in 2D): after the drawing tools so tools[0] — the default tool of
      // new templates — never changes.
      MESH_BRUSH_TOOL_KEY,
      // « 1ère personne » (3D editor): the brush from the walk mode.
      WALK_BRUSH_TOOL_KEY,
      // Raster vectorization tools (highlighter gesture, 2D editor only).
      "POLYLINE_BOUNDARY_DETECT",
      "POLYLINE_HIGHLIGHT_VECTORIZE",
    ],
    configurableProps: [
      "strokeColor",
      "strokeWidth",
      "strokeWidthUnit",
      "strokeOpacity",
      "strokeType",
      "strokeOffset",
      "dashLength",
      "dashGap",
      "height",
      "color3D",
      "opacity3D",
      "material3d",
    ],
    defaults: {
      strokeColor: secondary,
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
      strokeType: "SOLID",
    },
    shapeCategory: "polyline",
  },
  // Cut line of the Maillage module (Features/threedCutLines): drawn in 3D
  // only, click by click like a line (CUT_LINE_CLICK rides POLYLINE_CLICK),
  // committed by commitDrawnCutLineService which extends its ends along the
  // faces it lies on. Template-less by construction (DRAW_CUT_LINE command);
  // its stroke is the theme's fluo secondary so it reads on any face.
  CUT_LINE: {
    label: "Ligne de coupe",
    annotationType: "CUT_LINE",
    tools: ["CUT_LINE_CLICK"],
    configurableProps: ["strokeColor"],
    defaults: {
      strokeColor: theme.palette.secondary.fluo,
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
      strokeType: "SOLID",
    },
    shapeCategory: "polyline",
  },
  POLYGON: {
    label: "Surface",
    annotationType: "POLYGON",
    tools: [
      "POLYGON_CLICK",
      "POLYGON_RECTANGLE",
      "POLYGON_CIRCLE",
      "POLYGON_CIRCLE_RADIUS",
      // « Dessin libre » (2D editor): trace between two clicks.
      "POLYGON_FREEHAND",
      "SURFACE_DROP",
      "ROOM_CLICK",
      COLOR_DETECT_MODE,
      "STRIP",
      "STRIP_SEGMENT",
      "RAMP",
      // « Pinceau » (paints facets in 3D, converts / duplicates annotations
      // in 2D): kept last so tools[0] — the default tool of new templates —
      // never changes.
      MESH_BRUSH_TOOL_KEY,
      // « 1ère personne » (3D editor): the brush from the walk mode.
      WALK_BRUSH_TOOL_KEY,
    ],
    configurableProps: [
      "fillColor",
      "fillOpacity",
      "fillType",
      "hideSlope",
      "height",
      "color3D",
      "opacity3D",
      "material3d",
    ],
    defaults: {
      fillColor: secondary,
      fillOpacity: 0.8,
      fillType: "SOLID",
      strokeColor: secondary,
      strokeWidth: 2,
      strokeOpacity: 1,
      hideSlope: false,
    },
    shapeCategory: "rectangle",
  },
  // RECTANGLE — a rigid rectangle stored as an inline normalized `bbox` +
  // `rotation` (degrees around the bbox centre, BBOX geometry family like
  // IMAGE / OBJECT_3D — no db.points). The template carries its dimensions
  // in `size {width, height}` (Lx / Ly, metres) and one padlock per
  // dimension in `overrideFields` ("sizeWidth" / "sizeHeight", see
  // getRectangleSizeLocks): a locked dimension is driven by the template at
  // read time, an unlocked one is only the default at placement. Drawn in
  // one click (ghost held by its anchor under the cursor — A cycles it —,
  // X / Y type the unlocked dimensions, R swaps them, ← → rotate it) or with
  // the 2-click rectangle tool.
  RECTANGLE: {
    label: "Rectangle",
    annotationType: "RECTANGLE",
    // SURFACE_LAYOUT (« Calepinage surface ») is offered in the 3D editor
    // only (drawingTools `editor: "3D"`).
    tools: [
      "ONE_CLICK",
      "RECTANGLE",
      "RECTANGLE_FILL_ZONE",
      SURFACE_LAYOUT_TOOL_KEY,
    ],
    // « Dessin » tool (no template): the 2-click rectangle first (default
    // tool), then the one-click tool — it places a default side, typed over
    // with X / Y (getRectangleOneClickSizePx). No fill-zone: it lays out
    // rectangles at the TEMPLATE dimensions.
    templatelessTools: ["RECTANGLE", "ONE_CLICK"],
    configurableProps: [
      "fillColor",
      "fillOpacity",
      "fillType",
      "size",
      "sizeUnit",
      "height",
      "color3D",
      "opacity3D",
      "material3d",
    ],
    defaults: {
      fillColor: secondary,
      fillOpacity: 0.8,
      fillType: "SOLID",
      strokeColor: secondary,
      strokeWidth: 2,
      strokeOpacity: 1,
      size: { width: 1, height: 1 },
      sizeUnit: "M",
    },
    shapeCategory: "rectangle",
  },
  // DISC — a disc (or a sector of it) stored as a CENTRE (`point`, a
  // db.points ref) + scalars: `radiusM`, `partialRevolution` and the two
  // sector bounds `revolutionAngleStartDeg` / `revolutionAngleEndDeg` (plan
  // LOCAL metre frame, y up, CCW — same contract as REVOLUTION_AXIS, see
  // getRevolutionAxisPlanFrame). Drawn ONLY with the two circle tools; the
  // commit turns the clicks into centre + radius instead of polygonizing
  // (handleCommitDrawingFromDisc). 3D: extruded disc by default, or a
  // « Coupole » (shape3D DISC_DOME, see buildDiscObject3D).
  DISC: {
    label: "Disque",
    annotationType: "DISC",
    tools: ["DISC_CIRCLE_RADIUS", "DISC_CIRCLE"],
    configurableProps: [
      "fillColor",
      "fillOpacity",
      "height",
      "color3D",
      "opacity3D",
      "material3d",
    ],
    defaults: {
      fillColor: secondary,
      fillOpacity: 0.8,
      fillType: "SOLID",
      strokeColor: secondary,
      strokeWidth: 1,
      strokeOpacity: 1,
      // Geometry (radiusM is written at commit from the clicks; the value
      // here only matters for a scale-less fallback).
      radiusM: 1,
      partialRevolution: false,
      offsetZ: 0,
    },
    shapeCategory: "circle",
  },
  // OPENING — a door / window glued on a host wall (2-point POLYLINE, see
  // NodeOpeningStatic). `openingType` picks the architectural symbol drawn in
  // the wall gap: NONE (plain gap), DOOR (leaf + swing arc) or WINDOW (thin
  // frame + centre line). A DOOR also carries, on the ANNOTATION only, its
  // hinge end (`doorHinge`: START = p1 / END = p2, toggled with Tab) and the
  // side of the wall it swings to (`doorSide`: +1 / -1 along the left normal
  // of p1→p2, toggled with S).
  OPENING: {
    label: "Ouverture",
    annotationType: "POLYLINE",
    tools: ["OPENING_SEGMENT"],
    configurableProps: [
      "width", // opening width ALONG the wall, meters
      "openingType", // NONE | DOOR | WINDOW
      "strokeColor",
      "strokeWidth",
      "strokeWidthUnit",
      "strokeOpacity",
      "height", // opening height, meters (3D / quantities)
    ],
    defaults: {
      isOpening: true, // rides into the draft via {...defaults}
      width: 0.9,
      height: 2.1,
      openingType: "NONE",
      // Symbol lines (leaf, arc, window frame) are drawn in strokeColor —
      // black by default so they read like a plan symbol.
      strokeColor: "#000000",
      strokeWidth: 20,
      strokeWidthUnit: "CM",
      strokeOpacity: 1,
      strokeType: "SOLID",
    },
    shapeCategory: "polyline",
  },
  // CIRCULATION — an access path. Same behaviour as a POLYLINE (same type,
  // same renderer), only the 2D look differs: the stroke is drawn in a
  // lighter tint of strokeColor and arrows in the full strokeColor are
  // distributed along the line every `arrowStep` meters. arrowRight /
  // arrowLeft pick the direction(s): right = towards the next vertex.
  // arrowLength (page pt of the print zone) and arrowWidthRatio (% of the
  // band width) size the glyph; arrowOpacity is independent from the band's
  // strokeOpacity.
  CIRCULATION: {
    label: "Circulation",
    annotationType: "POLYLINE",
    tools: ["POLYLINE_CLICK", "POLYLINE_SEGMENT", "POLYLINE_ARC"],
    configurableProps: [
      "strokeColor",
      "strokeWidth",
      "strokeWidthUnit",
      "strokeOpacity",
      "strokeType",
      "strokeOffset",
      "height",
      "color3D",
      "opacity3D",
      "material3d",
      "arrowStep",
      "arrowRight",
      "arrowLeft",
      "arrowLength",
      "arrowWidthRatio",
      "arrowOpacity",
    ],
    defaults: {
      strokeColor: secondary,
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
      strokeType: "SOLID",
      arrowStep: 3,
      arrowRight: true,
      arrowLeft: true,
      arrowLength: 24,
      arrowWidthRatio: 50,
      arrowOpacity: 1,
    },
    shapeCategory: "polyline",
  },
  OBJECT_3D: {
    label: "Objet 3D",
    annotationType: "OBJECT_3D",
    tools: ["ONE_CLICK"],
    configurableProps: ["object3D"],
    defaults: {},
    shapeCategory: "rectangle",
  },
  // LINEAR_LAYOUT — "calepinage linéaire": a distribution of parallel bars
  // along an axis with a density. Drawn as a 2-point segment (the bottom edge
  // of the band); the band of `width` meters extends perpendicular on one side
  // (stripOrientation flips the side, STRIP-style). Bar thickness rides on
  // strokeWidth/strokeWidthUnit (CM). Density is defined either as a spacing
  // in cm (densityMode "SPACING") or a count per meter ("PER_METER"), with a
  // free-text densityUnitLabel (e.g. "jonc/m") shown in the rendered label.
  // layoutAlign (LEFT / CENTER / RIGHT) anchors the bar grid on the segment
  // and drives the bar count (see getLinearLayoutBars.js).
  LINEAR_LAYOUT: {
    label: "Calepinage linéaire",
    annotationType: "LINEAR_LAYOUT",
    tools: ["LINEAR_LAYOUT_SEGMENT"],
    configurableProps: [
      "strokeColor",
      "strokeWidth",
      "strokeWidthUnit",
      "strokeOpacity",
      "width",
      "densityMode",
      "densityValue",
      "densityUnitLabel",
      "layoutAlign",
      // Where the ticked ruler sits across the band: MIDDLE, or BOTTOM / TOP
      // (at 25% from the corresponding edge).
      "axisPosition",
      // Where the two-line text sits along the ruler: LEFT / CENTER / RIGHT.
      "textAlign",
      // Hide the pale band rectangle (keep only text + sample bar + ruler).
      "hideBandFill",
    ],
    defaults: {
      strokeColor: secondary,
      strokeWidth: 15,
      strokeWidthUnit: "CM",
      strokeOpacity: 1,
      fillOpacity: 0.15,
      width: 5,
      densityMode: "SPACING",
      densityValue: 33,
      densityUnitLabel: "jonc/m",
      layoutAlign: "CENTER",
      axisPosition: "MIDDLE",
      textAlign: "CENTER",
      hideBandFill: false,
      stripOrientation: 1,
    },
    shapeCategory: "polyline",
  },
  // BASE_MAP_LINK ("trait de coupe"): a 2-point section mark drawn on a
  // horizontal plan from the Fonds de plan module (template-less helper of
  // the scope) and located on a VERTICAL base map (linkedBaseMapId). Its
  // clone on that elevation (sourceLinkAnnotationId) poses the elevation in
  // 3D (angle + position, and the scale when the clone adapts it) — see
  // resyncBaseMapLinkPlacementsService. The observer stands on the RIGHT of
  // the p1 → p2 direction on screen (view-direction arrows). Visible and
  // editable in the Fonds de plan module only (useAnnotationsV2).
  BASE_MAP_LINK: {
    label: "Coupe - Elévation",
    annotationType: "BASE_MAP_LINK",
    tools: ["BASE_MAP_LINK_SEGMENT"],
    configurableProps: ["strokeColor", "strokeWidth", "strokeOpacity"],
    defaults: {
      strokeColor: secondary,
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
    },
    shapeCategory: "polyline",
  },
  // SYSTEM (Features/systems): not a geometry — a pointer to a system
  // listing (`template.systemListingId`). Arming it arms the SOURCE template
  // of that listing (resolveSystemDrawTarget), hence no tool and no
  // annotation type of its own; `template.image` is its illustration.
  SYSTEM: {
    label: "Système",
    annotationType: null,
    tools: [],
    configurableProps: [],
    defaults: {},
    shapeCategory: "rectangle",
  },
  // BLOCK (Features/blocks): not a geometry — a pointer to a block
  // (`template.blockId`). Arming it places instances of that block
  // (BLOCK_INSTANCE rows carrying the template id), one per click.
  BLOCK: {
    label: "Bloc",
    annotationType: "BLOCK_INSTANCE",
    tools: ["ONE_CLICK"],
    configurableProps: [],
    defaults: {},
    shapeCategory: "rectangle",
  },
  // Revolution helpers — geometry that defines a surface-of-revolution shape3D
  // (REVOLUTION). NOT template shapes (absent from DRAWING_SHAPES): an axis
  // belongs to its base map + scope and is drawn from the "Axe de révolution"
  // drawing tool (Features/revolutionAxes). The config stays here for the
  // draft defaults, the type → shape mapping and the icon.
  //
  // REVOLUTION_AXIS is authored on a HORIZONTAL base map (vue en plan) with two
  // clicks: the centre, then a point giving the radius AND the diameter
  // direction. See getRevolutionAxisPlanFrame for the storage contract.
  REVOLUTION_AXIS: {
    label: "Axe de révolution",
    annotationType: "REVOLUTION_AXIS",
    tools: ["REVOLUTION_AXIS_PLAN"],
    configurableProps: ["strokeColor", "strokeWidth", "strokeWidthUnit"],
    defaults: {
      strokeColor: secondary,
      // Always 2 px on screen regardless of zoom.
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
      strokeType: "SOLID",
      // Geometry (radiusM / directionDeg are written at commit from the two
      // clicks; the values here only matter for a keyboard-less fallback).
      radiusM: 1,
      directionDeg: 0,
      // Swaps the orange / black half-discs, i.e. re-places the linked vertical
      // base maps at angleDeg + 180°.
      invertHalf: false,
      // Partial revolution (sector) shared by every arc bound to this axis.
      partialRevolution: false,
      // 3D half-view (display-only 180° cut on the side opposite the camera)
      // of every arc bound to this axis. On unless explicitly switched off.
      halfViewIn3d: true,
      // Absolute world Z of the axis centre, and the axis height as drawn on
      // the elevation view.
      offsetZ: 0,
      height: 5,
    },
    shapeCategory: "circle",
  },
  // Instance of a plan axis dropped on a VERTICAL base map. Its single point is
  // where the axis centre sits in that elevation image — placing it re-poses
  // the base map in 3D (see computeVerticalBaseMapPlacementFromAxis). Never a
  // user-creatable template shape (empty tools, absent from DRAWING_SHAPES):
  // placements are armed from the axis row / the "Axe de révolution" tool row
  // on a vertical base map.
  REVOLUTION_AXIS_PLACEMENT: {
    label: "Position de l'axe",
    annotationType: "REVOLUTION_AXIS_PLACEMENT",
    tools: [],
    configurableProps: ["strokeColor"],
    defaults: {
      strokeColor: secondary,
      strokeWidth: 2,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
    },
    shapeCategory: "circle",
  },
  // RULER — a dimension CHAIN: a polyline whose every segment carries its own
  // cote, all of them aligned on a single offset "alignment line" (a miter
  // offset of the polyline, so non-collinear segments stay joined). Reuses the
  // COTE display fields (unit / decimals / fontSize / …) and the signed
  // `extensionOffset` (its sign picks the side the cotes sit on).
  RULER: {
    label: "Règle",
    annotationType: "RULER",
    tools: ["RULER_CLICK", "RULER_SEGMENT"],
    configurableProps: [
      "strokeColor",
      "strokeWidth",
      "strokeWidthUnit",
      "strokeOpacity",
      "strokeType",
      "unit",
      "extensionOffset",
      "extensionOffsetUnit",
      "decimals",
      "fontSize",
      "showUnitLabel",
      "showTotalCote",
      "showRulerLabel",
      "showValueCard",
    ],
    defaults: {
      strokeColor: "#000000",
      strokeWidth: 1,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
      strokeType: "SOLID",
      unit: DEFAULT_COTE_UNIT,
      extensionOffset: 40,
      extensionOffsetUnit: "PX",
      decimals: DEFAULT_COTE_DECIMALS,
      fontSize: 14,
      showUnitLabel: true,
      showTotalCote: false,
      showRulerLabel: false,
      // 3D: the values in rounded cards (false: bare values with a white halo).
      showValueCard: true,
      // Template-owned 3D visibility (not a configurable prop: never stamped
      // on annotation rows, read by the 3D viewer's filter only).
      showIn3d: false,
    },
    shapeCategory: "polyline",
  },
  COTE: {
    label: "Cote",
    annotationType: "COTE",
    tools: ["COTE_TWO_CLICK"],
    configurableProps: [
      "strokeColor",
      "strokeWidth",
      "strokeWidthUnit",
      "unit",
      "extensionOffset",
      "extensionOffsetUnit",
      "decimals",
      "fontSize",
      "showUnitLabel",
      "showValueCard",
      "coteStyle",
    ],
    defaults: {
      strokeColor: "#000000",
      strokeWidth: 1,
      strokeWidthUnit: "PX",
      strokeOpacity: 1,
      strokeType: "SOLID",
      unit: DEFAULT_COTE_UNIT,
      extensionOffset: 8,
      extensionOffsetUnit: "PX",
      decimals: DEFAULT_COTE_DECIMALS,
      fontSize: 18,
      showUnitLabel: true,
      // 3D: the value in a rounded card (false: bare value with a white halo).
      showValueCard: true,
      // "STANDARD" (value along the line) | "LABEL" ("Étiquette": horizontal
      // "<label> = <value>" tied to the line by a leader).
      coteStyle: DEFAULT_COTE_STYLE,
      // Same as RULER: template-owned 3D visibility, false by default.
      showIn3d: false,
    },
    shapeCategory: "polyline",
  },
};

// COMPONENT (Features/annotationComponents): a template drawn like a
// POLYLINE (line or band) that generates one annotation per template of
// `template.componentItems`. Same style props and tools as POLYLINE — minus
// the « Pinceau », which converts existing geometry. The drawn annotation is
// a plain POLYLINE / STRIP row: only the TEMPLATE carries this shape
// (getNewAnnotationPropsFromAnnotationTemplate hands "POLYLINE" to the
// draft), so the annotation-level code never meets it.
DRAWING_SHAPE_CONFIG.COMPONENT = {
  ...DRAWING_SHAPE_CONFIG.POLYLINE,
  label: "Composant",
  tools: DRAWING_SHAPE_CONFIG.POLYLINE.tools.filter(
    (key) => key !== MESH_BRUSH_TOOL_KEY && key !== WALK_BRUSH_TOOL_KEY
  ),
};

// COMPONENT_POLYGON: the « Composant » drawn like a POLYGON (a surface, its
// holes being the `cuts` of the drawn annotation). Same rules as COMPONENT.
DRAWING_SHAPE_CONFIG.COMPONENT_POLYGON = {
  ...DRAWING_SHAPE_CONFIG.POLYGON,
  label: "Composant",
  tools: DRAWING_SHAPE_CONFIG.POLYGON.tools.filter(
    (key) => key !== MESH_BRUSH_TOOL_KEY && key !== WALK_BRUSH_TOOL_KEY
  ),
};

// drawingShape carried by the ANNOTATIONS drawn with a template of the given
// shape: the shape itself, except for the components (see above).
export function getAnnotationDrawingShape(drawingShape) {
  if (drawingShape === "COMPONENT") return "POLYLINE";
  if (drawingShape === "COMPONENT_POLYGON") return "POLYGON";
  return drawingShape;
}

// A template shape drawn and styled as a line (POLYLINE, COMPONENT).
export function isPolylineLikeShape(drawingShape) {
  return drawingShape === "POLYLINE" || drawingShape === "COMPONENT";
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Revolution helpers (axis + placements) belong to a base map + a scope: no
// listing, no template (scopeId instead of listingId, bypass of the listing /
// layer / scope visibility filters), single-point storage, no entity,
// record-level `hidden`. Rows written while the axis was a template shape
// still carry a listingId + annotationTemplateId until the init migration
// detaches them (migrateRevolutionAxesToScopeService) — the predicates below
// keep both forms readable. Kept here (rather than re-listed in each
// consumer) because the same predicates are needed by useAnnotationsV2,
// SectionLayers and the commit path.
export const REVOLUTION_HELPER_TYPES = [
  "REVOLUTION_AXIS",
  "REVOLUTION_AXIS_PLACEMENT",
];

export function isRevolutionHelperType(type) {
  return REVOLUTION_HELPER_TYPES.includes(type);
}

// Scope-bound axis / placement rows — THE current model (name kept from the
// time template-driven rows were the norm): no annotationTemplateId, no
// listing, `scopeId` instead. They cannot flow through the template-driven
// listing / layer / scope filters and bypass them. Rows still linked to a
// template are detached at init (migrateRevolutionAxesToScopeService).
export function isLegacyStyleRevolutionHelper(annotation) {
  return (
    isRevolutionHelperType(annotation?.type) && !annotation.annotationTemplateId
  );
}

// Axis DRAWN on a vertical base map (REVOLUTION_AXIS_SECTION tool): a
// REVOLUTION_AXIS_PLACEMENT row with no `revolutionAxisId`. It is its own
// axis — it stores `radiusM` (half base) + `height` itself instead of reading
// them from a plan axis, and it never poses its base map in 3D.
export function isStandaloneRevolutionAxisPlacement(annotation) {
  return (
    annotation?.type === "REVOLUTION_AXIS_PLACEMENT" &&
    !annotation.revolutionAxisId
  );
}

// Rows written by the PREVIOUS revolution-axis model are ignored everywhere.
// Their geometry contract is incompatible with the current one:
//   - the old REVOLUTION_AXIS was an elevation 2-point line (`points`), whereas
//     the current one is a plan CENTRE (`point`) + radiusM / directionDeg,
//   - REVOLUTION_POINT (the old plan marker) no longer exists at all.
// Ignoring them is deliberate (no migration): a legacy axis carries neither a
// radius nor an orientation, so it cannot be reconstructed. They stay in the
// database, simply unread.
export function isLegacyRevolutionRecord(annotation) {
  if (!annotation) return false;
  if (annotation.type === "REVOLUTION_POINT") return true;
  return annotation.type === "REVOLUTION_AXIS" && !annotation.point?.id;
}

export function getShapeConfig(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape] ?? null;
}

export function getDefaultsForShape(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape]?.defaults ?? {};
}

export function getConfigurableProps(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape]?.configurableProps ?? [];
}

export function getToolsForShape(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape]?.tools ?? [];
}

// Tools of a shape drawn WITHOUT template (« Dessin » tool): the shape's own
// restriction when it declares one (`templatelessTools`), else all its tools
// (the per-tool `requiresTemplate` flag still applies).
export function getTemplatelessToolsForShape(drawingShape) {
  const config = DRAWING_SHAPE_CONFIG[drawingShape];
  return config?.templatelessTools ?? config?.tools ?? [];
}

// Order of the templateless tools when the shape declares its own list (its
// first tool is the default one), else null (DRAWING_TOOLS order).
export function getTemplatelessToolsOrder(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape]?.templatelessTools ?? null;
}

export function getAnnotationType(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape]?.annotationType ?? null;
}

export function getShapeCategory(drawingShape) {
  return DRAWING_SHAPE_CONFIG[drawingShape]?.shapeCategory ?? "circle";
}

// Reverse mapping: annotation type → drawingShape (for backward compat)
const TYPE_TO_SHAPE = {
  MARKER: "MARKER",
  POINT: "POINT",
  TEXT: "TEXT",
  LABEL: "LABEL",
  FREE_TEXT: "FREE_TEXT",
  TABLE: "TABLE",
  DETAIL: "DETAIL",
  IMAGE: "IMAGE",
  POLYLINE: "POLYLINE",
  STRIP: "POLYLINE",
  POLYGON: "POLYGON",
  RECTANGLE: "RECTANGLE",
  OBJECT_3D: "OBJECT_3D",
  LINEAR_LAYOUT: "LINEAR_LAYOUT",
  BASE_MAP_LINK: "BASE_MAP_LINK",
  COTE: "COTE",
  RULER: "RULER",
  DISC: "DISC",
  CUT_LINE: "CUT_LINE",
  REVOLUTION_AXIS: "REVOLUTION_AXIS",
  REVOLUTION_AXIS_PLACEMENT: "REVOLUTION_AXIS_PLACEMENT",
};

export function resolveDrawingShapeFromType(annotationType) {
  return TYPE_TO_SHAPE[annotationType] ?? null;
}

// Legacy drawingShape → new drawingShape (for old templates)
const LEGACY_SHAPE_MAP = {
  POINT_2D: null, // needs template.type to resolve
  POLYLINE_2D: "POLYLINE",
  SURFACE_2D: "POLYGON",
};

export function resolveDrawingShape(template) {
  if (!template) return null;
  const shape = template.drawingShape;

  // Already a new-style value
  if (DRAWING_SHAPE_CONFIG[shape]) return shape;

  // Legacy value — try mapping
  const mapped = LEGACY_SHAPE_MAP[shape];
  if (mapped) return mapped;

  // POINT_2D needs type to disambiguate
  if (shape === "POINT_2D" && template.type) {
    return TYPE_TO_SHAPE[template.type] ?? "MARKER";
  }

  // No drawingShape at all — derive from type
  if (template.type) {
    return TYPE_TO_SHAPE[template.type] ?? null;
  }

  return null;
}

// Geometry family of an annotation `type`: the storage model the resolver
// (useAnnotationsV2) reads for that type. Two types of the same family can be
// swapped freely (a STRIP is a POLYLINE with a width, a RECTANGLE a POLYGON
// with 4 vertices); switching across families would leave the row without
// the geometry its new type expects — a POLYGON flipped to LABEL has `points`
// but no targetPoint / labelPoint and crashes the resolver on the next read.
//   - "POINTS": `points` refs (POLYLINE, POLYGON, STRIP, RULER, COTE, ...)
//   - "POINT":  a single `point` ref (MARKER, POINT, DETAIL, revolution axes)
//   - "LABEL":  inline normalized targetPoint / labelPoint (LABEL, FREE_TEXT,
//               TABLE)
//   - "BBOX":   inline normalized bbox (IMAGE, RECTANGLE, OBJECT_3D)
//   - "BLOCK":  zero-size anchor bbox + the block it draws (BLOCK_INSTANCE)
const GEOMETRY_KIND_BY_TYPE = {
  MARKER: "POINT",
  POINT: "POINT",
  DETAIL: "POINT",
  DISC: "POINT",
  REVOLUTION_AXIS: "POINT",
  REVOLUTION_AXIS_PLACEMENT: "POINT",
  LABEL: "LABEL",
  FREE_TEXT: "LABEL",
  TABLE: "LABEL",
  IMAGE: "BBOX",
  RECTANGLE: "BBOX",
  OBJECT_3D: "BBOX",
  BLOCK_INSTANCE: "BLOCK",
};

export function getGeometryKindFromType(annotationType) {
  if (!annotationType) return null;
  return GEOMETRY_KIND_BY_TYPE[annotationType] ?? "POINTS";
}

export function getGeometryKindFromShape(drawingShape) {
  return getGeometryKindFromType(getAnnotationType(drawingShape));
}

export default DRAWING_SHAPE_CONFIG;
