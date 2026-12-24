import { memo, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useSelector } from "react-redux";
import { darken, lighten } from "@mui/material/styles";
import theme from "Styles/theme";

import offsetPointsAlongNormals from "../utils/offsetPointsAlongNormals";
import {
  HOLE_SEG_PART_TYPE,
  getSubtractionHoleSegments,
} from "Features/annotations/utils/subtractionHoleSegments";

// Tracks whether Shift is currently held — used to swap segment/cut hit-area
// cursors to "+"/"−" so the user sees ahead of clicking whether shift+click
// will add or remove from a multi-part selection.
//
// Module-level store shared by every node instance: a single set of window
// listeners, and components opt in via `enabled`. The cursor only matters on
// a selected annotation, so unselected nodes pass enabled=false and never
// re-render on Shift — with thousands of annotations displayed, per-instance
// keydown state froze the app on every Shift press/release.
let isShiftDownGlobal = false;
const shiftSubscribers = new Set();
let shiftWindowListenersInstalled = false;

function ensureShiftWindowListeners() {
  if (shiftWindowListenersInstalled || typeof window === "undefined") return;
  shiftWindowListenersInstalled = true;
  const setShiftDown = (next) => {
    if (isShiftDownGlobal === next) return;
    isShiftDownGlobal = next;
    shiftSubscribers.forEach((cb) => cb());
  };
  window.addEventListener("keydown", (e) => {
    if (e.key === "Shift") setShiftDown(true);
  });
  window.addEventListener("keyup", (e) => {
    if (e.key === "Shift") setShiftDown(false);
  });
  window.addEventListener("blur", () => setShiftDown(false));
}

function subscribeToShift(cb) {
  ensureShiftWindowListeners();
  shiftSubscribers.add(cb);
  return () => shiftSubscribers.delete(cb);
}
const subscribeNoop = () => () => {};
const getShiftSnapshot = () => isShiftDownGlobal;
const getShiftSnapshotDisabled = () => false;

function useIsShiftDown(enabled) {
  return useSyncExternalStore(
    enabled ? subscribeToShift : subscribeNoop,
    enabled ? getShiftSnapshot : getShiftSnapshotDisabled
  );
}

const CURSOR_ADD = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><circle cx='12' cy='12' r='9' fill='%2376ff03' stroke='white' stroke-width='1.5'/><path d='M12 7v10M7 12h10' stroke='white' stroke-width='2' stroke-linecap='round'/></svg>") 12 12, copy`;
const CURSOR_REMOVE = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><circle cx='12' cy='12' r='9' fill='%23f44336' stroke='white' stroke-width='1.5'/><path d='M7 12h10' stroke='white' stroke-width='2' stroke-linecap='round'/></svg>") 12 12, not-allowed`;

import getAnnotationLabelPropsFromAnnotation from "Features/annotations/utils/getAnnotationLabelPropsFromAnnotation";
import getAnnotationBorderConfig from "Features/annotations/utils/getAnnotationBorderConfig";
import getPolygonSlope from "Features/annotations/utils/getPolygonSlope";
import getCotePageScale from "Features/annotations/utils/getCotePageScale";
import FillPatternLayers from "Features/fillPatterns/components/FillPatternLayers";
import getFillPatternMetrics, {
  getAnnotationFillPattern,
} from "Features/fillPatterns/utils/getFillPatternMetrics";
import useMapZoom from "../hooks/useMapZoom";
import { usePxSizingMode } from "../hooks/usePxSizing";
import getCirculationArrowPath, {
  CIRCULATION_ARROW_DEFAULT_LENGTH_PT,
  CIRCULATION_ARROW_DEFAULT_OPACITY,
  CIRCULATION_ARROW_DEFAULT_WIDTH_RATIO,
} from "Features/annotations/utils/getCirculationArrowPath";
import { getSlopeFontSizePt } from "Features/annotations/constants/slopeFontSizeConstants";
import getGuideLineStairsLayout, {
  isStairsGuideLine,
} from "Features/annotations/utils/getGuideLineStairsLayout";
import coerceAnnotationNumericFields from "Features/annotations/utils/coerceAnnotationNumericFields";
import measureTextWidth from "Features/annotations/utils/measureTextWidth";
import computeLayoutLineBars, {
  getLayoutLineRingsPx,
  getLayoutLineSampleStart,
  LAYOUT_LINE_DEFAULTS,
} from "Features/annotations/utils/computeLayoutLineBars";
import {
  getLayoutLineSampleDrag,
  subscribeLayoutLineSampleDrag,
} from "Features/annotations/utils/layoutLineSampleDragStore";
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";
import getInlineExtrusionBandMetrics from "Features/annotations/utils/getInlineExtrusionBandShapes";
import { getProfileAxis } from "Features/elevation/utils/buildProfileSectionGeometry";
import NodeLabelStatic from "./NodeLabelStatic";
import NodeSegmentLengthsStatic from "./NodeSegmentLengthsStatic";
import getInnerOffsetSegmentPath from "Features/mapEditorGeneric/utils/getInnerOffsetSegmentPath";
import getStrokeDasharray from "Features/mapEditorGeneric/utils/getStrokeDasharray";
import getArrowsAlongPolyline from "Features/annotations/utils/getArrowsAlongPolyline";
import getMesh3dSegmentFromQuad from "Features/annotationMesh3d/utils/getMesh3dSegmentFromQuad";
import NodeHeightCutsStatic from "Features/heightCuts/components/NodeHeightCutsStatic";
import computeHeightFaces from "Features/heightCuts/utils/computeHeightFaces";
import { getValidInnerLines } from "Features/innerLines/utils/getInnerLineEdges";
import getInnerLineFaceSlopes from "Features/innerLines/utils/getInnerLineFaceSlopes";
import NodeInnerZonesStatic from "Features/innerLines/components/NodeInnerZonesStatic";
import computeInnerLineZones from "Features/innerLines/utils/computeInnerLineZones";
import { INNER_ZONE_PART_TYPE } from "Features/innerLines/utils/innerZonePartIds";
import { getLegendPatternPathD } from "Features/legend/utils/getLegendPatternLines";
import {
  INNER_LINE_PART_TYPE,
  getInnerLinePartId,
} from "Features/innerLines/utils/innerLinePartIds";

// Extra padding on each side of the visible stroke for hit detection, in
// screen pixels (20 = ~10 px tolerance each side of the visible edge).
const HIT_STROKE_PADDING_SCREEN_PX = 20;

// Fixed screen radius of the ring drawn around a profile drawing's base
// point (« Point de référence »), zoom-invariant via vertexScaleTransform.
const PROFILE_BASE_POINT_RADIUS_PX = 8;

// A vertical segment drawn in 3D is stored as two consecutive refs to the
// same point id: one plan position, so one handle (and one React key).
function uniqueVertexEntries(entries) {
  const seen = new Set();
  return entries.filter(({ point, cutIndex, source }) => {
    const key = `${source ?? ""}|${cutIndex ?? ""}|${point?.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// SLOPE indicator ink, in page pt of the base map's print zone (see
// getCotePageScale): label + arrow glyphs stay FIXED relative to the plan.
// Drawn at the reference font size, then scaled to the template's
// `slopeFontSize` (getSlopeFontSizePt) so the arrow grows with the text.
const SLOPE_FONT_SIZE_PT = 14;
const SLOPE_TEXT_HALO_PT = 3;

// For POLYGON segment hit areas we skip the zoom-aware calc and use a fixed
// screen-space width — polygons have no visible stroke to "grow", so a zoom-
// independent band is what the user can rely on to click a specific edge.
const POLYGON_HIT_STROKE_WIDTH_PX = 10;
// Legend style made of textures only (no plain fill among the superposed
// styles): the surface keeps a light tint of the mixed color under them.
const LEGEND_TEXTURE_ONLY_FILL_OPACITY = 0.12;

// layoutLines (lignes de calepinage): half-length of a tick in screen px
// (counter-scaled like the vertices). The color is per line (`color`).
const LAYOUT_TICK_HALF_SCREEN_PX = 7;
// Arrowheads at the axis ends ("2 barres" render mode), in page pt of the
// print zone (fixed vs the plan).
const LAYOUT_ARROW_LENGTH_PT = 8;
const LAYOUT_ARROW_HALF_WIDTH_PT = 3;
// Screen width of the layout-line axis hit band (click / drag).
const LAYOUT_HIT_STROKE_WIDTH_PX = 16;
// Screen width of the line standing for a mesh sheet with no plan area.
const MESH3D_SEGMENT_STROKE_PX = 3;

// Per-half-arc sampling of the guide when building the inline "Extrusion"
// band (its offset must follow the true arc tangent — see the band memo).
const EXTRUSION_BAND_ARC_SAMPLES = 12;

// --- CONSTANTES DE STYLE ---
const STYLE_CONSTANTS = {
  COLORS: {
    SELECTED_PART: theme.palette.annotation?.selectedPart || "#ff0000", // Rouge (Segment/Contour sélectionné)
    CUT_SELECTED: "#2196f3", // Bleu (Trou sélectionné)
    CONTEXT: "rgba(0,0,0,0.4)", // Gris foncé (Parties non sélectionnées)
    GHOST: theme.palette.text.disabled || "#ccc", // Pointillés (Segments cachés)
  },
  OPACITIES: {
    FILL_DEFAULT: 0.8,

    // C'est ici qu'on règle la visibilité du reste de l'annotation quand une part est sélectionnée
    FILL_CONTEXT: 0.4, // Augmenté pour meilleure visibilité (était 0.1)
    STROKE_CONTEXT: 0.3, // Opacité des traits non sélectionnés

    CUT_SELECTED_FILL: 0.3, // Remplissage bleuté du trou sélectionné
    CUT_HOVER_FILL: 0.4, // Remplissage au survol d'un trou
    CUT_NORMAL_FILL: 0.1, // Remplissage passif d'un trou (pour le hit)

    GHOST_STROKE: 0.8, // Opacité des pointillés
  },
};

function NodePolylineStatic({
  annotation,
  annotationOverride,
  hovered,
  selected,
  baseMapMeterByPx,
  containerK,
  forceHideLabel,
  isTransient,
  selectedPointId,
  selectedPointIds = [],
  selectedPartId,
  selectedPartIds = [],
  highlightConnectedSegments = false,
  selectMode,
  printMode,
  disableVertexEditing = false,
  disableContourEditing = false,
}) {
  // Contour lock: the contour (vertices, segments, cuts, inner lines) is not
  // editable, while the embedded lines of the annotation — its "content":
  // guide / iso-height / layout lines — still are. Set alone for an
  // annotation painted on a part of a host (Features/hostParts), whose
  // contour belongs to the host; implied by disableVertexEditing.
  const contourLocked = disableVertexEditing || disableContourEditing;

  // select temp annotation

  if (annotation.id.startsWith("temp")) selected = true;

  // State local pour le survol immédiat (feedback visuel)
  const [hoveredPartId, setHoveredPartId] = useState(null);
  // Only selected annotations show the Shift "+"/"−" part cursor (see
  // getPartCursor) — unselected/transient nodes skip the subscription so a
  // Shift press never re-renders them.
  const isShiftDown = useIsShiftDown(Boolean(selected) && !isTransient);

  // EDIT (Modification) mode — or "no mode" (null) with its segment-drag
  // overlay toggle ON — drives the segment "move" cursor (getPartCursor).
  const interactionMode = useSelector(
    (s) => s.popperMapListings?.interactionMode
  );
  const segmentDragEnabled = useSelector((s) => s.mapEditor.segmentDragEnabled);

  // En aperçu transient (drag de vertex), on ignore complètement le hover :
  // sinon les segments clignotent quand le curseur les survole pendant le drag.
  const effectiveHoveredPartId = isTransient ? null : hoveredPartId;

  // Fusion des props et overrides, puis coercion des champs numériques au
  // cas où des valeurs string traîneraient en base (legacy data) — sinon
  // `computedStrokeWidth + 1` deviendrait `"3" + 1 === "31"` au hover.
  const mergedAnnotation = coerceAnnotationNumericFields({
    ...annotation,
    ...annotationOverride,
  });

  // --- PROPS EXTRACTION ---
  let {
    id: annotationId,
    type,
    points = [],
    cuts = [],
    strokeColor,
    closeLine = type === "POLYGON",
    fillColor,
    fillOpacity,
    fillType = "SOLID",
    strokeType = "SOLID",
    strokeOpacity,
    strokeWidth,
    strokeWidthUnit = "PX",
    hiddenSegmentsIdx = [],
    isoHeightSegmentsIdx = [],
    isExtEdgeSegmentsIdx = [],
  } = mergedAnnotation || {};

  if (type === "POLYGON") closeLine = true;

  // --- MESH SHEET WITH A SEGMENT PROJECTION ---
  // An isMesh3d annotation whose mesh has no plan area (a lone vertical
  // face): its points are a thin quad around the projected segment
  // (projectMesh3dToRings). Drawn as a 3 px line along that segment, in the
  // fill color — rendered as a virtual POLYLINE (no fill, polyline hit area,
  // no vertices since isMesh3d disables vertex editing). The data attributes
  // below keep the real type.
  const mesh3dSegment =
    mergedAnnotation.isMesh3d && mergedAnnotation.mesh3dPlanIsSegment
      ? getMesh3dSegmentFromQuad(points)
      : null;
  if (mesh3dSegment) {
    points = mesh3dSegment.map((p, i) => ({
      id: `${annotationId}::mesh3d-seg-${i}`,
      type: "square",
      x: p.x,
      y: p.y,
    }));
    type = "POLYLINE";
    closeLine = false;
    strokeColor = fillColor;
    strokeOpacity = fillOpacity ?? strokeOpacity;
    strokeWidth = MESH3D_SEGMENT_STROKE_PX;
    strokeWidthUnit = "PX";
  }

  const labelAnnotation =
    getAnnotationLabelPropsFromAnnotation(mergedAnnotation);
  const showLabel = mergedAnnotation.showLabel && !forceHideLabel;
  //const showLabel = false;

  strokeColor = type === "POLYGON" ? fillColor : strokeColor;

  // "Bordure" (POLYGON): the contour takes its own colour and width (screen
  // px) instead of the default hairline in the fill colour.
  const borderConfig = getAnnotationBorderConfig(mergedAnnotation);
  const hasBorder = type === "POLYGON" && borderConfig.enabled;
  const borderWidth = borderConfig.width;
  if (hasBorder) {
    strokeColor = borderConfig.color;
    // the border carries its own line style (solid / dashed)
    strokeType = borderConfig.type;
  }

  // --- CIRCULATION (access path) ---
  // Same annotation as a POLYLINE; only the look differs: the line is drawn
  // in a lighter tint, the arrows distributed along it keep the full colour.
  const isCirculation =
    type === "POLYLINE" && mergedAnnotation.drawingShape === "CIRCULATION";
  const circulationArrowColor = strokeColor;
  if (isCirculation) {
    try {
      strokeColor = lighten(strokeColor, 0.35);
    } catch {
      // keep strokeColor as is
    }
  }

  // --- DATA ATTRIBUTES ---
  const dataProps = {
    "data-node-id": annotationId,
    "data-node-entity-id": mergedAnnotation.entityId,
    "data-node-listing-id": mergedAnnotation.listingId,
    "data-node-type": "ANNOTATION",
    "data-annotation-type": mergedAnnotation.type,
  };

  const patternIdRef = useRef(
    `hatching-${Math.random().toString(36).substr(2, 9)}`
  );

  // --- COULEURS CALCULÉES (Mode Standard) ---
  const hoverStrokeColor = useMemo(() => {
    try {
      return darken(strokeColor, 0.2);
    } catch {
      return strokeColor;
    }
  }, [strokeColor]);

  const hoverFillColor = useMemo(() => {
    try {
      return darken(fillColor, 0.2);
    } catch {
      return fillColor;
    }
  }, [fillColor]);

  const displayStrokeColor = hovered ? hoverStrokeColor : strokeColor;
  const displayFillColor = hovered ? hoverFillColor : fillColor;

  // --- CALCUL ÉPAISSEUR TRAIT ---
  const isCmUnit = strokeWidthUnit === "CM" && baseMapMeterByPx > 0;
  // Px sizing of the host (usePxSizing): in "PAGE" mode (2D editor with
  // « Vue impression » on) a PX width is a page point of the print zone — it
  // scales with the plan like a CM width. "SCREEN" / no provider: fixed on
  // screen (non-scaling stroke).
  const pxSizingMode = usePxSizingMode();
  const pagePtScale = getCotePageScale(mergedAnnotation);
  const isPagePx = pxSizingMode === "PAGE" && !isCmUnit;
  const pxWidthScale = isPagePx ? pagePtScale : 1;
  const scalesWithZoom = isCmUnit || isPagePx;
  // Screen-constant ink in "SCREEN" mode: only the circulation arrows need
  // the zoom in JS (glyph path), the other inks are scaled in CSS.
  const isScreenPx = pxSizingMode === "SCREEN";
  const mapZoom = useMapZoom(isScreenPx && isCirculation);
  // Props of a `<g>` scaling page-pt ink to image px (× factor).
  const getPagePtScaleProps = (factor = 1) =>
    isScreenPx
      ? {
          style: {
            transform: `scale(calc(${factor} / (var(--map-zoom, 1) * ${containerK || 1})))`,
          },
        }
      : { transform: `scale(${pagePtScale * factor})` };

  const computedStrokeWidth = useMemo(() => {
    if (type === "POLYGON")
      return (hasBorder ? borderWidth : 0.5) * pxWidthScale;
    if (isCmUnit) return (strokeWidth * 0.01) / baseMapMeterByPx;
    // PX mode: raw value, vectorEffect="non-scaling-stroke" keeps it fixed on
    // screen ("PAGE" px sizing: page points, scaling with the plan).
    return strokeWidth * pxWidthScale;
  }, [
    pxWidthScale,
    strokeWidth,
    strokeWidthUnit,
    baseMapMeterByPx,
    isCmUnit,
    type,
    hasBorder,
    borderWidth,
  ]);

  // Hit-area stroke width for pointer detection — always computed in screen
  // pixels so the trigger distance is zoom-independent.
  // - `scalesWithZoom` (CM): visible stroke grows with zoom,
  //   so hit = visibleScreenPx + padding. The visible width in screen px is
  //   `computedStrokeWidth * --map-zoom * containerK`, hence the CSS calc.
  // - `!scalesWithZoom` (PX): visible stroke is already fixed on screen via
  //   `vectorEffect="non-scaling-stroke"`, so a fixed padding is enough.
  //   Adding `computedStrokeWidth` here would make thick PX strokes trigger
  //   hover way too far from the visible line.
  const hitStrokeWidthCss = useMemo(() => {
    if (scalesWithZoom) {
      const k = containerK || 1;
      return `calc((${computedStrokeWidth} * var(--map-zoom, 1) * ${k} + ${HIT_STROKE_PADDING_SCREEN_PX}) * 1px)`;
    }
    return `${HIT_STROKE_PADDING_SCREEN_PX}px`;
  }, [computedStrokeWidth, scalesWithZoom, containerK]);

  // --- HELPERS ID & STYLE ---

  const getPartId = (category, index = 0) =>
    `${annotationId}::${category}::${index}`;

  const SEGMENT_HOVER_COLOR = "#76ff03"; // neon green

  const hasAnyPartSelection =
    Boolean(selectedPartId) ||
    (Array.isArray(selectedPartIds) && selectedPartIds.length > 0);
  const isPartSelected = (currentPartId) =>
    selectedPartId === currentPartId ||
    (Array.isArray(selectedPartIds) && selectedPartIds.includes(currentPartId));

  // Cursor for a clickable part hit-area. When Shift is held *and the
  // annotation is already selected*, signal whether a click will add ("+")
  // or remove ("-") that part from the segment multi-selection. On an
  // unselected annotation, Shift means annotation-level multi-select, so
  // keep the plain pointer. In EDIT mode (or no-mode with the segment-drag
  // overlay toggle ON) a main-contour segment of the selected annotation is
  // draggable → 4-way move cursor.
  const getPartCursor = (currentPartId) => {
    if (isTransient) return "crosshair";
    if (isShiftDown && selected)
      return isPartSelected(currentPartId) ? CURSOR_REMOVE : CURSOR_ADD;
    if (
      selected &&
      (interactionMode === "EDIT" ||
        (interactionMode == null && segmentDragEnabled)) &&
      currentPartId?.includes("::SEG::")
    )
      return "move";
    return "pointer";
  };

  const getPartStyle = (currentPartId) => {
    // A0. Segment selection mode — highlight hovered segment in neon green
    if (
      selectMode === "SEGMENT" &&
      effectiveHoveredPartId === currentPartId &&
      !isTransient
    ) {
      return {
        stroke: SEGMENT_HOVER_COLOR,
        fill: SEGMENT_HOVER_COLOR,
        strokeWidth: computedStrokeWidth + 2,
      };
    }

    // A. Mode Standard (Pas de sous-sélection)
    if (!hasAnyPartSelection) {
      if (effectiveHoveredPartId === currentPartId && !isTransient) {
        return {
          stroke: hoverStrokeColor,
          fill: hoverFillColor,
          strokeWidth: computedStrokeWidth + 1,
        };
      }
      return {
        stroke: strokeColor,
        fill: fillColor,
        strokeWidth: computedStrokeWidth,
      };
    }

    // B. Mode Sous-Sélection
    const isSelected = isPartSelected(currentPartId);
    const isHovered = effectiveHoveredPartId === currentPartId;

    if (isSelected) {
      // Selected segments use a fixed-screen-px stroke (3 px, scaling
      // override) — otherwise polygon/polyline default strokes (often
      // 0.5 px or CM-scaled) make the selection hard to see at most
      // zoom levels.
      const SELECTED_STROKE_PX = 3;
      // Hover on a selected part: darken + thicken so the user gets
      // visual feedback (otherwise it blends in with its peers).
      if (isHovered && !isTransient) {
        let hoverSelectedColor = STYLE_CONSTANTS.COLORS.SELECTED_PART;
        try {
          hoverSelectedColor = darken(
            STYLE_CONSTANTS.COLORS.SELECTED_PART,
            0.25
          );
        } catch (e) {
          /* keep base color */
        }
        return {
          stroke: hoverSelectedColor,
          fill: hoverSelectedColor,
          strokeWidth: SELECTED_STROKE_PX,
          forceNonScaling: true,
        };
      }
      return {
        stroke: STYLE_CONSTANTS.COLORS.SELECTED_PART,
        fill: STYLE_CONSTANTS.COLORS.SELECTED_PART,
        strokeWidth: SELECTED_STROKE_PX,
        forceNonScaling: true,
      };
    } else if (isHovered) {
      return {
        stroke: darken(STYLE_CONSTANTS.COLORS.CONTEXT, 0.4),
        fill: darken(STYLE_CONSTANTS.COLORS.CONTEXT, 0.4),
        strokeWidth: computedStrokeWidth + 0,
      };
    } else {
      // Contexte (Parties non sélectionnées)
      return {
        stroke: STYLE_CONSTANTS.COLORS.CONTEXT,
        fill: STYLE_CONSTANTS.COLORS.CONTEXT,
        strokeWidth: computedStrokeWidth,
        strokeOpacity: STYLE_CONSTANTS.OPACITIES.STROKE_CONTEXT,
        fillOpacity: STYLE_CONSTANTS.OPACITIES.FILL_CONTEXT, // <--- C'est ici que l'opacité est gérée
      };
    }
  };

  // --- GÉOMÉTRIE (Path Building) ---

  const typeOf = (p) => (p?.type === "circle" ? "circle" : "square");

  function circleFromThreePoints(p0, p1, p2) {
    const x1 = p0.x,
      y1 = p0.y;
    const x2 = p1.x,
      y2 = p1.y;
    const x3 = p2.x,
      y3 = p2.y;
    const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
    if (Math.abs(d) < 1e-9) return null;
    const ux =
      (x1 * x1 + y1 * y1) * (y2 - y3) +
      (x2 * x2 + y2 * y2) * (y3 - y1) +
      (x3 * x3 + y3 * y3) * (y1 - y2);
    const uy =
      (x1 * x1 + y1 * y1) * (x3 - x2) +
      (x2 * x2 + y2 * y2) * (x1 - x3) +
      (x3 * x3 + y3 * y3) * (x2 - x1);
    const cx = ux / d;
    const cy = uy / d;
    return { center: { x: cx, y: cy }, r: Math.hypot(x1 - cx, y1 - cy) };
  }

  function buildPathAndMap(absPoints, close) {
    const res = { d: "", segmentMap: [] };
    // Render guard: drop points that didn't resolve to finite pixel
    // coordinates. This happens when an annotation references a point whose
    // db.points record is missing (orphaned ref) — resolvePoints then leaves
    // the ref without x/y, and the "d" string would become "L undefined
    // undefined", which React/SVG rejects. The aggregate count of affected
    // annotations is logged once in useAnnotationsV2.
    const pts = absPoints?.filter(
      (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y)
    );
    if (!pts?.length) return res;

    const types = pts.map(typeOf);
    const n = pts.length;
    const dParts = [`M ${pts[0].x} ${pts[0].y}`];

    if (n === 1) {
      res.d = dParts.join(" ");
      return res;
    }

    const idx = (i) => (close ? (i + n) % n : i);
    const limit = close ? n : n - 1;

    let i = 0;
    let iterations = 0;
    const MAX_ITERATIONS = n * 2; // Garde-fou de sécurité

    try {
      while (i < limit && iterations < MAX_ITERATIONS) {
        iterations++;
        const i0 = idx(i);
        const i1 = idx(i + 1);
        const t0 = types[i0];
        const t1 = types[i1];
        const pStart = pts[i0];

        // EDGE CASE : Si on commence par un cercle ou qu'on a des cercles consécutifs
        // qui ne rentrent pas dans le schéma S-C-S (Square-Circle-Square)
        if (t0 === "square" && t1 === "circle") {
          let j = i + 1;
          // On cherche la fin de la chaîne de cercles
          while (j < i + n && types[idx(j)] === "circle") {
            j += 1;
            if (j - i > n) break; // Sécurité supplémentaire
          }
          const i2 = idx(j);

          // Cas non-fermé : si on finit par des cercles, on trace des lignes droites
          if (!close && j >= n) {
            const P1 = pts[i1];
            const cmd = `L ${P1.x} ${P1.y}`;
            dParts.push(cmd);
            res.segmentMap.push({
              startPointIdx: i0,
              endPointIdx: i1,
              d: `M ${pStart.x} ${pStart.y} ${cmd}`,
            });
            i += 1;
            continue;
          }

          // Cas EXACT Square-Circle-Square (Arc de cercle parfait)
          const isExactSCS =
            j === i + 2 &&
            types[i1] === "circle" &&
            types[idx(i + 2)] === "square";

          if (isExactSCS) {
            const P0 = pts[i0];
            const P1 = pts[i1];
            const P2 = pts[i2];
            const circ = circleFromThreePoints(P0, P1, P2);

            if (
              !circ ||
              !Number.isFinite(circ.r) ||
              circ.r <= 0 ||
              circ.r > 100000
            ) {
              // Fallback en lignes si le cercle est invalide ou quasi plat
              const cmd1 = `L ${P1.x} ${P1.y}`;
              const cmd2 = `L ${P2.x} ${P2.y}`;
              dParts.push(cmd1, cmd2);
              res.segmentMap.push({
                startPointIdx: i0,
                endPointIdx: i1,
                d: `M ${P0.x} ${P0.y} ${cmd1}`,
              });
              res.segmentMap.push({
                startPointIdx: i1,
                endPointIdx: i2,
                d: `M ${P1.x} ${P1.y} ${cmd2}`,
              });
            } else {
              const { center: C, r } = circ;

              // Calcul du produit vectoriel pour déterminer le sens (0 ou 1)
              const cross =
                (P1.x - P0.x) * (P2.y - P0.y) - (P1.y - P0.y) * (P2.x - P0.x);
              const sweep = cross > 0 ? 1 : 0;

              // Important : Pour un arc passant par 3 points, le flag "large-arc"
              // doit être géré si l'angle total dépasse 180°.
              // Ici, on dessine deux demi-arcs pour une précision parfaite.
              const cmd1 = `A ${r} ${r} 0 0 ${sweep} ${P1.x} ${P1.y}`;
              const cmd2 = `A ${r} ${r} 0 0 ${sweep} ${P2.x} ${P2.y}`;

              dParts.push(cmd1, cmd2);

              res.segmentMap.push({
                startPointIdx: i0,
                endPointIdx: i1,
                isArc: true,
                d: `M ${P0.x} ${P0.y} ${cmd1}`,
              });
              res.segmentMap.push({
                startPointIdx: i1,
                endPointIdx: i2,
                isArc: true,
                d: `M ${P1.x} ${P1.y} ${cmd2}`,
              });
            }
            i += 2;
            continue;
          }

          // Cas Multi-Circles ou Complexe : On utilise des courbes de Bézier (C)
          let k = i;
          while (k < j && k < limit) {
            const curr = idx(k);
            const next = idx(k + 1);
            const p0 = pts[curr];
            const p1 = pts[next];
            // Approximation simple pour ne pas bloquer
            const cp1 = {
              x: p0.x + (p1.x - p0.x) / 3,
              y: p0.y + (p1.y - p0.y) / 3,
            };
            const cp2 = {
              x: p1.x - (p1.x - p0.x) / 3,
              y: p1.y - (p1.y - p0.y) / 3,
            };
            const cmd = `C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${p1.x} ${p1.y}`;
            dParts.push(cmd);
            res.segmentMap.push({
              startPointIdx: curr,
              endPointIdx: next,
              d: `M ${p0.x} ${p0.y} ${cmd}`,
            });
            k++;
          }
          i = j;
          continue;
        }

        // Cas par défaut : Ligne droite (Square to Square ou Circle isolé au début)
        const P1 = pts[i1];
        const cmd = `L ${P1.x} ${P1.y}`;
        dParts.push(cmd);
        res.segmentMap.push({
          startPointIdx: i0,
          endPointIdx: i1,
          d: `M ${pts[i0].x} ${pts[i0].y} ${cmd}`,
        });
        i++;
      }
    } catch (e) {
      console.error("Geometry Error: Infinite loop prevented", e);
    }

    if (close && dParts.length > 0) dParts.push("Z");
    res.d = dParts.join(" ");
    return res;
  }

  const { d: pathD, segmentMap } = useMemo(
    () => buildPathAndMap(points, closeLine),
    [points, closeLine]
  );

  const holesData = useMemo(() => {
    if (!cuts || cuts.length === 0) return [];
    return cuts.map((cut, index) => ({
      ...buildPathAndMap(cut.points, true),
      id: cut.id,
      partId: getPartId("CUT", index),
      hiddenSegmentsIdx: cut.hiddenSegmentsIdx ?? [],
    }));
  }, [cuts, annotationId]);

  // Height cuts: the faces delimited by the traces, recomputed here (not read
  // from annotation.heightFaces) so the drag previews — moved vertices, moved
  // annotation — show the faces of the geometry being dragged.
  const heightCutTraces = mergedAnnotation.heightCuts;
  const heightCutFaceEntries = mergedAnnotation.heightCutFaces;
  const heightFaces = useMemo(() => {
    if (type !== "POLYGON" || !heightCutTraces?.length) return [];
    if (mergedAnnotation.isMesh3d) return [];
    return computeHeightFaces({
      contour: points,
      holes: (cuts || []).map((cut) => cut.points),
      traces: heightCutTraces,
      faceEntries: heightCutFaceEntries,
      scale: baseMapMeterByPx > 0 ? baseMapMeterByPx : 1,
    });
  }, [
    type,
    points,
    cuts,
    heightCutTraces,
    heightCutFaceEntries,
    baseMapMeterByPx,
    mergedAnnotation.isMesh3d,
  ]);

  // Inner zones: the zones delimited by the inner lines, recomputed here for
  // the same reason (the hover / selection fills and the tints follow the
  // drag previews). Needed by the selected annotation (click targets) and by
  // any annotation with a zone moved as a block (tint + delta label).
  const innerZoneLines = mergedAnnotation.innerLines;
  const innerZonePoints = mergedAnnotation.innerPoints;
  const innerZoneFaceEntries = mergedAnnotation.innerLineFaces;
  const showInnerZoneHits =
    Boolean(selected) && !isTransient && !printMode && !contourLocked;
  const innerZones = useMemo(() => {
    if (type !== "POLYGON" || !innerZoneLines?.length) return [];
    if (!showInnerZoneHits && !innerZoneFaceEntries?.length) return [];
    if (mergedAnnotation.isMesh3d) return [];
    return computeInnerLineZones({
      contour: points,
      innerPoints: innerZonePoints,
      innerLines: innerZoneLines,
      holes: (cuts || []).map((cut) => cut.points),
      faceEntries: innerZoneFaceEntries,
    });
  }, [
    type,
    points,
    cuts,
    innerZoneLines,
    innerZonePoints,
    innerZoneFaceEntries,
    showInnerZoneHits,
    mergedAnnotation.isMesh3d,
  ]);

  const getCutSegPartId = (cutIdx, segIdx) =>
    `${annotationId}::CUT_SEG::${cutIdx}::${segIdx}`;

  // Strip the leading "M x y" from a segment's `d` string so it can be
  // appended to an already-started path (for building continuous runs).
  // Segments in `segmentMap` always start with "M x y <cmd>".
  const stripLeadingMove = (d) => {
    const m = d.match(/^M\s+\S+\s+\S+\s+(.*)$/);
    return m ? m[1] : d;
  };

  // Holes opened by the subtraction targets of a FLAT polygon (read-only,
  // resolved by useAnnotationsV2): part of the fill only, never editable.
  const subtractionHoles = mergedAnnotation._subtractionHoles;
  const subtractionHolesD = useMemo(
    () =>
      (subtractionHoles ?? [])
        .map((ring) => `M ${ring.map((p) => `${p.x} ${p.y}`).join(" L ")} Z`)
        .join(" "),
    [subtractionHoles]
  );
  const subtractionHoleSegments = useMemo(
    () =>
      getSubtractionHoleSegments({
        id: annotationId,
        _subtractionHoles: subtractionHoles,
      }),
    [annotationId, subtractionHoles]
  );
  const fullFillD = useMemo(() => {
    let d = pathD;
    if (holesData.length > 0) d += " " + holesData.map((h) => h.d).join(" ");
    if (subtractionHolesD) d += " " + subtractionHolesD;
    return d;
  }, [pathD, holesData, subtractionHolesD]);

  // --- RENDU SEGMENTS (Strokes) ---

  // Build the partId for a given segment inside the current render call.
  // - POLYLINE: per-segment (existing)
  // - POLYGON main: per-segment (`SEG::idx`)
  // - POLYGON cut: per-segment (`CUT_SEG::cutIdx::segIdx`)
  // - Fallback (legacy): whole-part id `basePartType::contextIndex`.
  const getSegmentPartId = (basePartType, contextIndex, idx) => {
    if (type === "POLYLINE") return getPartId("SEG", idx);
    if (type === "POLYGON" && basePartType === "MAIN")
      return getPartId("SEG", idx);
    if (type === "POLYGON" && basePartType === "CUT")
      return getCutSegPartId(contextIndex, idx);
    return getPartId(basePartType, contextIndex);
  };

  const renderSegments = (segmentsList, basePartType, contextIndex = 0) => {
    // For POLYGON, per-segment hit-areas only render when the annotation
    // itself is selected — outside selection, clicks pass through to the
    // fill (which selects the whole polygon / whole cut). Same when vertex
    // editing is disabled: a segment part would be draggable on its own.
    if (type === "POLYGON" && (!selected || contourLocked)) return null;

    const isMainPath = segmentsList === segmentMap;
    const hiddenList = isMainPath
      ? (hiddenSegmentsIdx ?? [])
      : (cuts[contextIndex]?.hiddenSegmentsIdx ?? []);
    const isoList = isMainPath
      ? (isoHeightSegmentsIdx ?? [])
      : (cuts[contextIndex]?.isoHeightSegmentsIdx ?? []);

    const useFixedPolygonHit = type === "POLYGON";

    return segmentsList.map((seg, idx) => {
      const partId = getSegmentPartId(basePartType, contextIndex, idx);
      // "SEG" / "CUT_SEG" — exposed so the generic part-click handler
      // sets selectedItem.partType (mirrors the explicit VERTEX path).
      const segPartType = partId.split("::")[1];
      const style = getPartStyle(partId);
      const isSelectedSeg = isPartSelected(partId);
      const isHoveredSeg = effectiveHoveredPartId === partId;

      // Hit area — transparent stroke that captures pointer events.
      const hitAreaPath = useFixedPolygonHit ? (
        <path
          d={seg.d}
          fill="none"
          stroke="transparent"
          strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX}
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <path
          d={seg.d}
          fill="none"
          stroke="transparent"
          style={{ strokeWidth: hitStrokeWidthCss }}
          vectorEffect="non-scaling-stroke"
        />
      );

      // --- Ghost (hidden) segment ---
      const isHidden = hiddenList.includes(idx);

      if (isHidden) {
        if (!selected) return null;

        const ghostColor =
          isSelectedSeg || isHoveredSeg
            ? style.stroke
            : STYLE_CONSTANTS.COLORS.GHOST;

        const ghostStrokeWidth = type === "POLYGON" ? 2 : computedStrokeWidth;

        return (
          <g
            key={`seg-hidden-${basePartType}-${contextIndex}-${idx}`}
            onMouseEnter={(e) => {
              e.stopPropagation();
              if (!isTransient) setHoveredPartId(partId);
            }}
            onMouseLeave={() => setHoveredPartId(null)}
            data-part-id={partId}
            data-part-type={segPartType}
            data-node-id={annotationId}
            style={{ cursor: getPartCursor(partId) }}
          >
            {hitAreaPath}
            <path
              d={seg.d}
              fill="none"
              stroke={ghostColor}
              strokeWidth={ghostStrokeWidth}
              strokeDasharray="4 12"
              strokeOpacity={STYLE_CONSTANTS.OPACITIES.GHOST_STROKE}
              strokeLinecap="round"
              vectorEffect={
                type === "POLYGON" || !scalesWithZoom
                  ? "non-scaling-stroke"
                  : undefined
              }
              style={{ pointerEvents: "none" }}
            />
          </g>
        );
      }

      // --- Normal segment ---
      // For POLYLINE, visible strokes come from renderContinuousStrokes.
      // For POLYGON we add a thin visible overlay on hover / selected so
      // the user gets feedback even when strokeType is NONE or the
      // visible stroke is the default 0.5 px.
      const showPolygonOverlay =
        type === "POLYGON" && (isSelectedSeg || isHoveredSeg);

      // isoHeight (contour line) segments are drawn in red while the
      // annotation is selected so the user can see which edge keeps a
      // constant height when the face is reshaped as a ramp in 3D.
      const isIsoSeg = selected && isoList.includes(idx);

      return (
        <g
          key={`seg-${basePartType}-${contextIndex}-${idx}-${seg.startPointIdx}`}
          onMouseEnter={(e) => {
            e.stopPropagation();
            if (!isTransient) setHoveredPartId(partId);
          }}
          onMouseLeave={() => setHoveredPartId(null)}
          // The virtual segment of a mesh sheet is not a part: a click
          // selects the whole annotation (its geometry is locked in 2D).
          {...(mesh3dSegment
            ? {}
            : { "data-part-id": partId, "data-part-type": segPartType })}
          data-node-id={annotationId}
          style={{ cursor: getPartCursor(partId) }}
        >
          {hitAreaPath}
          {isIsoSeg && (
            <path
              d={seg.d}
              fill="none"
              stroke="#d32f2f"
              strokeWidth={3}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              style={{ pointerEvents: "none" }}
            />
          )}
          {showPolygonOverlay && (
            <path
              d={seg.d}
              fill="none"
              stroke={style.stroke || hoverStrokeColor}
              strokeWidth={style.strokeWidth || 3}
              vectorEffect="non-scaling-stroke"
              strokeLinecap="round"
              style={{ pointerEvents: "none" }}
            />
          )}
        </g>
      );
    });
  };

  // --- RENDU CONTINUOUS STROKES (Visual) ---
  //
  // Groups consecutive non-hidden segments sharing the same style into
  // continuous SVG sub-paths so that:
  //   - polyline extremities get flat `butt` caps (net/sharp ends)
  //   - interior junctions are smooth via `strokeLinejoin="round"`
  //     (S-C-S arc patterns are already continuous by construction)
  // A run is only broken when a segment is hidden, or when per-segment
  // styling differs (e.g. hover/selection/CUT highlight).
  const renderContinuousStrokes = (
    segmentsList,
    isClosed,
    basePartType,
    contextIndex = 0
  ) => {
    if (!segmentsList || segmentsList.length === 0) return null;
    if (strokeType === "NONE") return null;

    const isMainPath = segmentsList === segmentMap;
    const hiddenList = isMainPath
      ? (hiddenSegmentsIdx ?? [])
      : (cuts[contextIndex]?.hiddenSegmentsIdx ?? []);

    // If the whole cut (not a single segment) is selected, every segment
    // in that cut gets the blue highlight — mirrors legacy behavior.
    const wholeCutSelected =
      basePartType === "CUT" &&
      selectedPartId === getPartId("CUT", contextIndex);

    // Per-segment metadata (partId, style, hidden flag)
    const segMeta = segmentsList.map((seg, idx) => {
      const partId = getSegmentPartId(basePartType, contextIndex, idx);
      const style = getPartStyle(partId);
      const finalStrokeOpacity = style.strokeOpacity ?? strokeOpacity;
      let displayColor = wholeCutSelected
        ? STYLE_CONSTANTS.COLORS.CUT_SELECTED
        : style.stroke;
      const segStrokeWidth = style.strokeWidth ?? computedStrokeWidth;
      const forceNonScaling = !!style.forceNonScaling;
      const isHidden = hiddenList.includes(idx);
      return {
        seg,
        displayColor,
        strokeOpacity: finalStrokeOpacity,
        strokeWidth: segStrokeWidth,
        forceNonScaling,
        isHidden,
      };
    });

    const total = segmentsList.length;
    const runs = [];
    let current = null;
    const flush = () => {
      if (current) {
        runs.push(current);
        current = null;
      }
    };

    for (let idx = 0; idx < total; idx++) {
      const m = segMeta[idx];

      if (m.isHidden) {
        flush();
        continue;
      }

      if (!current) {
        current = {
          dParts: [m.seg.d],
          displayColor: m.displayColor,
          strokeOpacity: m.strokeOpacity,
          strokeWidth: m.strokeWidth,
          forceNonScaling: m.forceNonScaling,
          firstSegIdx: idx,
          count: 1,
        };
        continue;
      }

      const styleMatches =
        m.displayColor === current.displayColor &&
        m.strokeOpacity === current.strokeOpacity &&
        m.strokeWidth === current.strokeWidth &&
        m.forceNonScaling === current.forceNonScaling;

      if (styleMatches) {
        current.dParts.push(stripLeadingMove(m.seg.d));
        current.count += 1;
      } else {
        flush();
        current = {
          dParts: [m.seg.d],
          displayColor: m.displayColor,
          strokeOpacity: m.strokeOpacity,
          strokeWidth: m.strokeWidth,
          forceNonScaling: m.forceNonScaling,
          firstSegIdx: idx,
          count: 1,
        };
      }
    }
    flush();

    // Closed polygon whose single run covers every segment: append `Z` so
    // the wrap-around join is also smooth via strokeLinejoin.
    if (isClosed && runs.length === 1 && runs[0].count === total) {
      runs[0].dParts.push("Z");
    }

    const isDashed = strokeType === "DASHED";

    return runs.map((run, rIdx) => {
      const d = run.dParts.join(" ");
      return (
        <path
          key={`run-${basePartType}-${contextIndex}-${rIdx}-${run.firstSegIdx}`}
          d={d}
          fill="none"
          stroke={run.displayColor}
          strokeWidth={run.strokeWidth ?? computedStrokeWidth}
          strokeOpacity={run.strokeOpacity}
          strokeLinecap="butt"
          strokeLinejoin={isDashed ? "bevel" : "round"}
          vectorEffect={
            run.forceNonScaling || !scalesWithZoom
              ? "non-scaling-stroke"
              : undefined
          }
          style={{ pointerEvents: "none", transition: "stroke 0.2s" }}
          {...(isDashed && {
            strokeDasharray: getStrokeDasharray(
              run.strokeWidth ?? computedStrokeWidth
            ),
          })}
        />
      );
    });
  };

  // --- RENDU INDICATEURS GHOST (Image D) ---
  //
  // When a polygon is NOT in nested selection mode but has at least one
  // hidden segment on the main contour or a cut, render a thin white dashed
  // line offset slightly toward the polygon fill for each hidden straight
  // segment. Arcs are skipped in v1 — the helper returns null for them.
  const renderGhostOffsetIndicators = () => {
    if (type !== "POLYGON") return null;
    if (selected) return null;
    // Editor helper only — suppress in deliverables (portfolio viewer + PDF/print exports).
    if (printMode) return null;

    const hasMainGhost = (hiddenSegmentsIdx ?? []).length > 0;
    const hasCutGhost = (cuts || []).some(
      (c) => (c.hiddenSegmentsIdx ?? []).length > 0
    );
    if (!hasMainGhost && !hasCutGhost) return null;

    const k = containerK || 1;
    // Screen-space offset = stroke thickness, so the white indicator sits
    // just next to the edge. Adapted to zoom via --map-zoom so it stays
    // constant on screen without React re-renders.
    const STROKE_PX = 2;
    const OFFSET_PX = STROKE_PX;

    const makeIndicator = (key, offset) => {
      const tx = `calc(${offset.nx} * ${OFFSET_PX}px / (var(--map-zoom, 1) * ${k}))`;
      const ty = `calc(${offset.ny} * ${OFFSET_PX}px / (var(--map-zoom, 1) * ${k}))`;
      return (
        <g
          key={key}
          style={{
            transform: `translate(${tx}, ${ty})`,
            pointerEvents: "none",
          }}
        >
          <path
            d={offset.d}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={STROKE_PX}
            strokeDasharray="2 2"
            strokeLinecap="butt"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      );
    };

    const indicators = [];

    if (hasMainGhost) {
      (hiddenSegmentsIdx ?? []).forEach((idx) => {
        const seg = segmentMap[idx];
        if (!seg) return;
        const offset = getInnerOffsetSegmentPath({
          seg,
          contourPoints: points,
          isCut: false,
        });
        if (!offset) return;
        indicators.push(makeIndicator(`ghost-ind-main-${idx}`, offset));
      });
    }

    (cuts || []).forEach((cut, cutIdx) => {
      const hiddenIdxs = cut.hiddenSegmentsIdx ?? [];
      if (hiddenIdxs.length === 0) return;
      const hole = holesData[cutIdx];
      if (!hole?.segmentMap) return;
      hiddenIdxs.forEach((idx) => {
        const seg = hole.segmentMap[idx];
        if (!seg) return;
        const offset = getInnerOffsetSegmentPath({
          seg,
          contourPoints: cut.points,
          isCut: true,
        });
        if (!offset) return;
        indicators.push(
          makeIndicator(`ghost-ind-cut-${cutIdx}-${idx}`, offset)
        );
      });
    });

    return indicators;
  };

  // --- RENDU EXT EDGES (Segment extérieur) ---
  //
  // Segments flagged `isExtEdge` are drawn with a fluo-blue solid stroke
  // directly on the edge. Unlike the isoHeight overlay (selected-only), these
  // stay visible regardless of selection so the user can always see which
  // edges feed the auto-drawing algorithms. Suppressed in print/portfolio.
  const renderExtEdges = () => {
    if (printMode) return null;

    const hasMainExt = (isExtEdgeSegmentsIdx ?? []).length > 0;
    const hasCutExt = (cuts || []).some(
      (c) => (c.isExtEdgeSegmentsIdx ?? []).length > 0
    );
    if (!hasMainExt && !hasCutExt) return null;

    const makeEdge = (key, seg) => (
      <path
        key={key}
        d={seg.d}
        fill="none"
        stroke="#00e5ff"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
        style={{ pointerEvents: "none" }}
      />
    );

    const edges = [];

    (isExtEdgeSegmentsIdx ?? []).forEach((idx) => {
      const seg = segmentMap[idx];
      if (!seg) return;
      edges.push(makeEdge(`ext-edge-main-${idx}`, seg));
    });

    (cuts || []).forEach((cut, cutIdx) => {
      const extIdxs = cut.isExtEdgeSegmentsIdx ?? [];
      if (extIdxs.length === 0) return;
      const hole = holesData[cutIdx];
      if (!hole?.segmentMap) return;
      extIdxs.forEach((idx) => {
        const seg = hole.segmentMap[idx];
        if (!seg) return;
        edges.push(makeEdge(`ext-edge-cut-${cutIdx}-${idx}`, seg));
      });
    });

    return edges;
  };

  // --- RENDU IS_EXT INDICATOR (guide "Extérieur") ---
  //
  // Polylines and polygons flagged isExt (exterior-side guides for the
  // auto-drawing algorithms) get a dashed 1px line drawn along the MAIN
  // centerline / outer contour, non-scaling, in the same fluo-cyan as the
  // per-segment "Segment extérieur" markers — visible over the band or fill
  // whatever their color and opacity. Pure visual indicator: never captures
  // pointer events. Suppressed in print.
  const renderIsExtIndicator = () => {
    if (!mergedAnnotation.isExt || printMode) return null;
    if ((type !== "POLYLINE" && type !== "POLYGON") || !pathD) return null;

    return (
      <path
        d={pathD}
        fill="none"
        stroke="#00e5ff"
        strokeWidth={1}
        strokeOpacity={1}
        strokeDasharray="4 4"
        strokeLinecap="butt"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        style={{ pointerEvents: "none" }}
      />
    );
  };

  // --- RENDU CONNECTED SEGMENTS (Highlight temporaire) ---
  const renderConnectedSegments = () => {
    if (!selectedPointId || !highlightConnectedSegments) return null;

    const allPaths = [
      { points: mergedAnnotation.points, map: segmentMap },
      ...holesData.map((h) => ({
        points: h.points || cuts.find((c) => c.id === h.id)?.points,
        map: h.segmentMap,
      })),
    ];

    const segmentsToDraw = [];
    allPaths.forEach(({ points, map }) => {
      if (!points || !map) return;
      map.forEach((seg) => {
        const pStart = points[seg.startPointIdx];
        const pEnd = points[seg.endPointIdx];
        const isConnected =
          pStart?.id === selectedPointId || pEnd?.id === selectedPointId;
        if (isConnected) {
          segmentsToDraw.push(
            <path
              key={`highlight-${seg.d}`}
              d={seg.d}
              fill="none"
              stroke={theme.palette.annotation.selected}
              strokeWidth={(computedStrokeWidth || 2) + 2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: "none" }}
            />
          );
        }
      });
    });
    return segmentsToDraw;
  };

  // --- RENDU POINTS (VERTEX) ---

  // User-tunable vertex handle size (2D editor settings popover).
  const vertexSizeMultiplier =
    useSelector((s) => s.mapEditor.vertexSizeMultiplier) || 1;
  const POINT_SIZE = 6 * vertexSizeMultiplier;
  const HALF_SIZE = POINT_SIZE / 2;
  const vertexScaleTransform = useMemo(() => {
    const k = containerK || 1;
    return `scale(calc(1 / (var(--map-zoom, 1) * ${k})))`;
  }, [containerK]);

  // « Point de référence » of a profile drawing (annotation.isProfile —
  // effective flag, the template's isProfile merged at resolve time): the
  // vertex flagged isBasePoint (resolvePoints keeps the flag).
  const profileBasePoint = useMemo(() => {
    if (!mergedAnnotation.isProfile) return null;
    return points.find((p) => p?.isBasePoint) ?? null;
  }, [mergedAnnotation.isProfile, points]);

  // Slope ink (label + arrow glyphs) is sized in page pt of the print zone,
  // hence FIXED relative to the base map — same rule as COTE / FREE_TEXT.
  const slopeFontScale =
    getSlopeFontSizePt(mergedAnnotation.slopeFontSize) / SLOPE_FONT_SIZE_PT;
  const slopeScaleProps = getPagePtScaleProps(slopeFontScale);

  // --- CIRCULATION ARROWS ---
  // Anchors every `arrowStep` meters along the path (centred distribution).
  // The glyph is FIXED relative to the base map: its length is set in page pt
  // of the print zone (getCotePageScale, same rule as a text), its thickness
  // is a share of the band width.
  const circulationArrows = useMemo(() => {
    if (!isCirculation) return [];
    const { arrowStep, arrowRight = true, arrowLeft = true } = mergedAnnotation;
    if (!arrowRight && !arrowLeft) return [];
    if (!(baseMapMeterByPx > 0)) return [];
    const stepM = Number(arrowStep);
    const stepPx = (stepM > 0 ? stepM : 3) / baseMapMeterByPx;
    return getArrowsAlongPolyline({ points, stepPx, closeLine });
  }, [
    isCirculation,
    mergedAnnotation.arrowStep,
    mergedAnnotation.arrowRight,
    mergedAnnotation.arrowLeft,
    baseMapMeterByPx,
    points,
    closeLine,
  ]);

  function renderCirculationArrows() {
    if (!isCirculation || circulationArrows.length === 0) return null;
    const { arrowRight = true, arrowLeft = true } = mergedAnnotation;

    const lengthPt = Number(mergedAnnotation.arrowLength);
    const length =
      (lengthPt > 0 ? lengthPt : CIRCULATION_ARROW_DEFAULT_LENGTH_PT) *
      (isScreenPx ? 1 / ((mapZoom || 1) * (containerK || 1)) : pagePtScale);

    // Thickness (head height) as a share of the band width. A PX band has a
    // screen-fixed width, a share of it means nothing in base map space: the
    // glyph then keeps its own proportions (headHeight left undefined).
    const ratio = Number(mergedAnnotation.arrowWidthRatio);
    const headHeight = isCmUnit
      ? ((ratio > 0 ? ratio : CIRCULATION_ARROW_DEFAULT_WIDTH_RATIO) / 100) *
        computedStrokeWidth
      : undefined;

    const d = getCirculationArrowPath({
      length,
      headHeight,
      arrowRight,
      arrowLeft,
    });
    if (!d) return null;

    const opacity = Number(mergedAnnotation.arrowOpacity);
    const fillOpacity = Number.isFinite(opacity)
      ? Math.min(1, Math.max(0, opacity))
      : CIRCULATION_ARROW_DEFAULT_OPACITY;

    return (
      <g data-part-type="CIRCULATION_ARROWS" style={{ pointerEvents: "none" }}>
        {circulationArrows.map((a, i) => (
          <path
            key={`circ-arrow-${i}`}
            transform={`translate(${a.x}, ${a.y}) rotate(${a.angleDeg})`}
            d={d}
            fill={circulationArrowColor}
            fillOpacity={fillOpacity}
          />
        ))}
      </g>
    );
  }

  // --- SLOPE INDICATOR (POLYGON with per-vertex offsetTop) ---
  // Computes the best-fit plane direction over the polygon vertices; null
  // when the surface is flat, has too few points, or the toggle is off.
  const slope = useMemo(() => {
    if (type !== "POLYGON") return null;
    if (mergedAnnotation.hideSlope) return null;
    return getPolygonSlope({ points, meterByPx: baseMapMeterByPx });
  }, [type, mergedAnnotation.hideSlope, points, baseMapMeterByPx]);

  const slopeCentroid = useMemo(() => {
    if (!slope || !points || points.length === 0) return null;
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const p of points) {
      if (!p || typeof p.x !== "number" || typeof p.y !== "number") continue;
      if (p.isSliding) continue;
      sx += p.x;
      sy += p.y;
      n += 1;
    }
    if (n === 0) return null;
    return { x: sx / n, y: sy / n };
  }, [slope, points]);

  // Faces delimited by the inner lines: one slope (uphill arrow + %) per
  // face, at its centre — replaces the single arrow above.
  const faceSlopes = useMemo(() => {
    if (type !== "POLYGON" || mergedAnnotation.hideSlope) return [];
    return getInnerLineFaceSlopes({
      annotation: mergedAnnotation,
      meterByPx: baseMapMeterByPx,
    });
  }, [
    type,
    mergedAnnotation.hideSlope,
    mergedAnnotation.points,
    mergedAnnotation.innerPoints,
    mergedAnnotation.innerLines,
    baseMapMeterByPx,
  ]);

  // guideLines (ordered ramp-axis sequence): per-line arc-expanded pixel
  // polyline + slope-arrow geometry. Each line carries an indexed partId so
  // it can be selected / edited independently, and shows its own slope.
  const guideLinesData = useMemo(() => {
    if (type !== "POLYGON") return [];
    const gls = mergedAnnotation.guideLines;
    if (!Array.isArray(gls)) return [];
    return gls
      .map((g, index) => {
        const pts = Array.isArray(g?.points) ? g.points : [];
        const polyline = expandArcsInPath(pts, 16, false)
          .filter((p) => typeof p?.x === "number" && typeof p?.y === "number")
          .map((p) => ({ x: p.x, y: p.y }));
        if (polyline.length < 2) return null;

        // Cumulative arc length along the (arc-expanded) line.
        const cum = [0];
        for (let i = 0; i < polyline.length - 1; i++) {
          cum.push(
            cum[i] +
              Math.hypot(
                polyline[i + 1].x - polyline[i].x,
                polyline[i + 1].y - polyline[i].y
              )
          );
        }
        const L2D = cum[cum.length - 1];
        if (!Number.isFinite(L2D) || L2D < 1e-6) return null;

        // Point on the polyline at a given arc length.
        const at = (s) => {
          const t = Math.max(0, Math.min(L2D, s));
          let i = 0;
          while (i < cum.length - 2 && cum[i + 1] < t) i++;
          const seg = cum[i + 1] - cum[i] || 1;
          const f = (t - cum[i]) / seg;
          return {
            x: polyline[i].x + (polyline[i + 1].x - polyline[i].x) * f,
            y: polyline[i].y + (polyline[i + 1].y - polyline[i].y) * f,
          };
        };

        // Central window = arrow shaft (follows the curve).
        let shaft = [at(L2D * 0.3)];
        for (let i = 0; i < cum.length; i++) {
          if (cum[i] > L2D * 0.3 && cum[i] < L2D * 0.7) shaft.push(polyline[i]);
        }
        shaft.push(at(L2D * 0.7));

        // Uphill = increasing arc-length (height rises along the line in
        // drawing order). Reverse the arrow for a negative slope.
        const slopePct = Number(g?.slopePct) || 0;
        if (slopePct < 0) shaft = shaft.slice().reverse();
        const head = shaft[shaft.length - 1];
        const prev = shaft[shaft.length - 2] || shaft[0];
        const angleDeg =
          (Math.atan2(head.y - prev.y, head.x - prev.x) * 180) / Math.PI;

        // Tangent at the middle, in drawing order (span arrows direction).
        const midA = at(L2D * 0.49);
        const midB = at(L2D * 0.51);
        const midAngleDeg =
          (Math.atan2(midB.y - midA.y, midB.x - midA.x) * 180) / Math.PI;

        return {
          index,
          partId: `${annotationId}::GUIDE_LINE::${index}`,
          polyline,
          slopePct,
          isStairs: Boolean(g?.isStairs),
          isSpan: Boolean(g?.isSpan),
          shaft,
          head,
          angleDeg,
          mid: at(L2D / 2),
          midAngleDeg,
        };
      })
      .filter(Boolean);
  }, [type, mergedAnnotation.guideLines, annotationId]);

  // isoHeightLines (constant-height contour lines): per-line pixel polyline +
  // midpoint (for the height label). Straight segments only (V1: no arcs).
  // Each line carries an indexed partId so it can be selected / edited
  // independently.
  const isoHeightLinesData = useMemo(() => {
    if (type !== "POLYGON") return [];
    const lines = mergedAnnotation.isoHeightLines;
    if (!Array.isArray(lines)) return [];
    return lines
      .map((l, index) => {
        const polyline = (l?.points || [])
          .filter((p) => typeof p?.x === "number" && typeof p?.y === "number")
          .map((p) => ({ x: p.x, y: p.y }));
        if (polyline.length < 2) return null;

        // Midpoint by cumulative arc length (label anchor).
        const cum = [0];
        for (let i = 0; i < polyline.length - 1; i++) {
          cum.push(
            cum[i] +
              Math.hypot(
                polyline[i + 1].x - polyline[i].x,
                polyline[i + 1].y - polyline[i].y
              )
          );
        }
        const L2D = cum[cum.length - 1];
        if (!Number.isFinite(L2D) || L2D < 1e-6) return null;
        const half = L2D / 2;
        let i = 0;
        while (i < cum.length - 2 && cum[i + 1] < half) i++;
        const seg = cum[i + 1] - cum[i] || 1;
        const f = (half - cum[i]) / seg;
        const mid = {
          x: polyline[i].x + (polyline[i + 1].x - polyline[i].x) * f,
          y: polyline[i].y + (polyline[i + 1].y - polyline[i].y) * f,
        };

        return {
          index,
          partId: `${annotationId}::ISO_HEIGHT_LINE::${index}`,
          polyline,
          height: Number(l?.height) || 0,
          mid,
        };
      })
      .filter(Boolean);
  }, [type, mergedAnnotation.isoHeightLines, annotationId]);

  // innerLines (faces of a POLYGON): one segment per line between two
  // vertices of the contour / inner points, addressed by id — the positions
  // are read on those points, so a dragged vertex carries its lines.
  const innerLinesData = useMemo(() => {
    if (type !== "POLYGON") return [];
    const byId = new Map();
    for (const p of mergedAnnotation.points || []) byId.set(p.id, p);
    for (const p of mergedAnnotation.innerPoints || []) byId.set(p.id, p);
    return getValidInnerLines(mergedAnnotation)
      .map((line) => {
        const a = byId.get(line.points[0].pointId);
        const b = byId.get(line.points[1].pointId);
        if (typeof a?.x !== "number" || typeof b?.x !== "number") return null;
        return {
          partId: getInnerLinePartId(annotationId, line.id),
          a,
          b,
          isoHeight: Boolean(line.isoHeight),
          isAuto: Boolean(line.isAuto),
        };
      })
      .filter(Boolean);
  }, [
    type,
    mergedAnnotation.points,
    mergedAnnotation.innerPoints,
    mergedAnnotation.innerLines,
    annotationId,
  ]);

  // profileLines (shell / extrusion cross-sections): per-line pixel polyline.
  // Each line carries an indexed partId so it can be selected / deleted
  // independently; the vertical profile itself is edited in the Élévation
  // panel. POLYGON = shell (Coque): the drawn plan polyline IS the section
  // path. POLYLINE = extrusion (FREE cross-section): the plan trace is the
  // profile's PROJECTION — rendered as a plain SEGMENT (the extreme
  // projections on the cut axis), whatever the vertex count.
  const profileLinesData = useMemo(() => {
    if (type !== "POLYGON" && type !== "POLYLINE") return [];
    const lines = mergedAnnotation.profileLines;
    if (!Array.isArray(lines)) return [];
    const isExtrusion = type === "POLYLINE";
    return lines
      .map((l, index) => {
        const vertices = (l?.points || []).filter(
          (p) => typeof p?.x === "number" && typeof p?.y === "number"
        );
        if (vertices.length < 2) return null;
        let polyline = vertices.map((p) => ({ x: p.x, y: p.y }));
        if (isExtrusion) {
          const axis = getProfileAxis(vertices);
          if (axis) {
            let sMin = Infinity;
            let sMax = -Infinity;
            for (const p of vertices) {
              const s = (p.x - axis.ox) * axis.ux + (p.y - axis.oy) * axis.uy;
              if (s < sMin) sMin = s;
              if (s > sMax) sMax = s;
            }
            polyline = [
              { x: axis.ox + axis.ux * sMin, y: axis.oy + axis.uy * sMin },
              { x: axis.ox + axis.ux * sMax, y: axis.oy + axis.uy * sMax },
            ];
          }
        }
        return {
          index,
          partId: `${annotationId}::PROFILE_LINE::${index}`,
          polyline,
          vertices,
          isExtrusion,
        };
      })
      .filter(Boolean);
  }, [type, mergedAnnotation.profileLines, annotationId]);

  // layoutLines (lignes de calepinage): arc-expanded contour rings (outer +
  // cuts), computed only when the polygon carries layout lines.
  const hasLayoutLines =
    type === "POLYGON" &&
    Array.isArray(mergedAnnotation.layoutLines) &&
    mergedAnnotation.layoutLines.length > 0;
  const layoutRings = useMemo(() => {
    if (!hasLayoutLines) return null;
    return getLayoutLineRingsPx(mergedAnnotation);
  }, [hasLayoutLines, mergedAnnotation]);

  // layoutLines: per-line polyline + bars (orthogonal chords clipped to the
  // contour, holes deducted) from the shared util, so the ticks / bars drawn
  // here always match the lengths listed in the properties panel. Each line
  // carries an indexed partId so it can be selected / deleted independently.
  // Sample bars being dragged along one of this annotation's layout lines
  // (InteractionLayer): the live position wins over the stored one.
  const sampleDrag = useSyncExternalStore(
    subscribeLayoutLineSampleDrag,
    getLayoutLineSampleDrag
  );
  const sampleDragLineIndex =
    sampleDrag?.annotationId === annotationId ? sampleDrag.lineIndex : -1;
  const sampleDragPosition =
    sampleDragLineIndex >= 0 ? sampleDrag.samplePosition : null;
  const layoutLinesData = useMemo(() => {
    if (!hasLayoutLines || !layoutRings) return [];
    return mergedAnnotation.layoutLines
      .map((raw, index) => {
        const l = { ...LAYOUT_LINE_DEFAULTS, ...raw };
        const layout = computeLayoutLineBars({
          linePoints: l.points,
          outerRing: layoutRings.outerRing,
          cutRings: layoutRings.cutRings,
          meterByPx: baseMapMeterByPx,
          densityMode: l.densityMode,
          densityValue: l.densityValue,
          layoutAlign: l.layoutAlign,
          coverWholeSurface: l.coverWholeSurface,
        });
        if (!layout?.polyline || layout.polyline.length < 2) return null;
        const bars = layout.bars;
        // TICKS mode: two ADJACENT sample bars (the pair shows the real
        // spacing), placed along the distribution by `samplePosition` (%,
        // default: around the first fifth).
        const sampleStart = getLayoutLineSampleStart(
          bars.length,
          index === sampleDragLineIndex ? sampleDragPosition : l.samplePosition
        );
        const sampleBars = bars.slice(sampleStart, sampleStart + 2);
        // Label lines: the user label, then (option) the density + bar
        // count — same wording as the standalone LINEAR_LAYOUT label.
        const densityValueNum = parseFloat(l.densityValue);
        const densityText = Number.isFinite(densityValueNum)
          ? l.densityMode === "PER_METER"
            ? `${densityValueNum} ${l.densityUnitLabel ?? ""}`.trim()
            : `esp. ${densityValueNum} cm`
          : "";
        const barsText = `${layout.barCount} barre${layout.barCount > 1 ? "s" : ""}`;
        const labelLines = [l.label || ""];
        if (l.showDensityInLabel) {
          labelLines.push([densityText, barsText].filter(Boolean).join(" · "));
        }
        return {
          index,
          partId: `${annotationId}::LAYOUT_LINE::${index}`,
          polyline: layout.polyline,
          mid: layout.mid,
          bars,
          extensions: layout.extensions,
          sampleBars,
          barCount: layout.barCount,
          totalLengthM: layout.totalLengthM,
          labelLines: labelLines.filter(Boolean),
          renderMode: l.renderMode,
          color: l.color || LAYOUT_LINE_DEFAULTS.color,
          fontSize:
            Number(l.fontSize) > 0
              ? Number(l.fontSize)
              : LAYOUT_LINE_DEFAULTS.fontSize,
        };
      })
      .filter(Boolean);
  }, [
    hasLayoutLines,
    layoutRings,
    mergedAnnotation.layoutLines,
    baseMapMeterByPx,
    annotationId,
    sampleDragLineIndex,
    sampleDragPosition,
  ]);

  // Inline "Extrusion" band (POLYLINE + profileLines): plan footprint of the
  // swept profile — ONE thick stroke along the guide, offset to the center of
  // the profile's transverse extents, width = the extents (image px, scales
  // with zoom). Clickable: it lives inside the node group, so clicking it
  // selects the annotation.
  const inlineExtrusionBand = useMemo(() => {
    if (type !== "POLYLINE") return null;
    // « Masquer l'empreinte » (SectionAnnotationProfileLines).
    if (mergedAnnotation.hideProfileFootprint) return null;
    if (!mergedAnnotation.profileLines?.some((l) => l?.points?.length >= 2)) {
      return null;
    }
    const metrics = getInlineExtrusionBandMetrics(
      mergedAnnotation,
      baseMapMeterByPx
    );
    if (!metrics) return null;
    // Expand the guide's S-C-S arcs to a polyline BEFORE offsetting: the
    // per-vertex normal used to offset must follow the true arc TANGENT.
    // Offsetting the raw control points instead derives the endpoint normal
    // from the chord (control point → endpoint), which diverges wildly from
    // the arc tangent on a strongly-curved end arc — the band then overshoots
    // past the guide's end and tilts. Sampled points carry no `type`, so the
    // band renders as straight sub-segments (butt caps end it flush on the
    // guide's transverse end-cut).
    const guidePoly = expandArcsInPath(
      points,
      EXTRUSION_BAND_ARC_SAMPLES,
      closeLine
    );
    const offsetPts = offsetPointsAlongNormals(
      guidePoly,
      metrics.offset,
      closeLine
    );
    const { d } = buildPathAndMap(offsetPts, closeLine);
    if (!d) return null;
    return { d, width: metrics.width };
  }, [type, mergedAnnotation, baseMapMeterByPx, points, closeLine]);

  // Stairs nosings: transverse strokes (one per step) clipped to the polygon
  // outline, for every guideLine flagged `isStairs`. Always visible (they are
  // part of the plan drawing), rendered in the annotation color.
  const stairsNosingSegments = useMemo(() => {
    if (type !== "POLYGON") return [];
    const gls = mergedAnnotation.guideLines;
    if (!Array.isArray(gls) || !gls.some(isStairsGuideLine)) return [];
    const segments = [];
    gls.forEach((g, index) => {
      const layout = getGuideLineStairsLayout({
        guideLine: g,
        polygonPts: points,
        cuts: (mergedAnnotation.cuts || []).map((c) => c?.points || []),
      });
      if (!layout) return;
      layout.nosings.forEach((nosing) => {
        nosing.segments.forEach((seg, si) => {
          segments.push({
            key: `stairs-${index}-${nosing.index}-${si}`,
            a: seg.a,
            b: seg.b,
          });
        });
      });
    });
    return segments;
  }, [type, mergedAnnotation.guideLines, points, mergedAnnotation.cuts]);

  // Counter-scale for patterns (hatching, eraser) to keep fixed size on screen in PX mode
  const patternTransformStyle = useMemo(() => {
    if (isPagePx) return { transform: `scale(${pagePtScale})` };
    if (scalesWithZoom) return undefined;
    const k = containerK || 1;
    return { transform: `scale(calc(1 / (var(--map-zoom, 1) * ${k})))` };
  }, [containerK, scalesWithZoom, isPagePx, pagePtScale]);

  const renderVertex = (pt, cutIndex, source) => {
    const isPointSelected =
      selectedPointId === pt.id || selectedPointIds.includes(pt.id);
    const isCircle = pt.type === "circle";
    const isCut = cutIndex !== undefined && cutIndex !== null;
    const isInner = source === "INNER";
    const isSliding = !!pt.isSliding;
    const isGuide = source === "GUIDE";
    const keyPrefix = isGuide
      ? "guide"
      : isInner
        ? "inner"
        : isCut
          ? `cut-${cutIndex}`
          : "main";
    // Dashed stroke for sliding vertices: the handle is still visible but
    // visually flagged as "derived" — its position is recomputed at each
    // commit rather than user-controlled.
    const strokeDasharray = isSliding ? "3,2" : undefined;
    // Break point (« point de rupture », explicit 3D edge + face split): a
    // thick dark outline tells it from a plain vertex.
    const isBreak = !!pt.isBreak && !isCircle;
    const vertexStroke = isBreak ? "#212121" : "#2196f3";
    const vertexStrokeWidth = isBreak ? 2.5 : 1.5;

    return (
      <g
        key={`${keyPrefix}-${pt.id}`}
        transform={`translate(${pt.x}, ${pt.y})`}
        style={{
          cursor: isTransient ? "crosshair" : "pointer",
          pointerEvents: "all",
        }}
        data-node-type="VERTEX"
        data-point-id={pt.id}
        data-annotation-id={annotationId}
        {...(isCut ? { "data-cut-index": cutIndex } : {})}
        {...(isInner ? { "data-inner": "1" } : {})}
        {...(isGuide ? { "data-guide": "1" } : {})}
      >
        <g style={{ transform: vertexScaleTransform }}>
          {isCircle ? (
            <circle
              cx={0}
              cy={0}
              r={HALF_SIZE}
              fill={isPointSelected ? "#FF0000" : "#FFFFFF"}
              stroke="#2196f3"
              strokeWidth={1.5}
              strokeDasharray={strokeDasharray}
            />
          ) : (
            <rect
              x={-HALF_SIZE}
              y={-HALF_SIZE}
              width={POINT_SIZE}
              height={POINT_SIZE}
              fill={isPointSelected ? "#FF0000" : "#FFFFFF"}
              stroke={vertexStroke}
              strokeWidth={vertexStrokeWidth}
              strokeDasharray={strokeDasharray}
            />
          )}
        </g>
      </g>
    );
  };

  // --- FILTRAGE DES POINTS À AFFICHER ---
  // Each entry is { point, cutIndex, source } where:
  //   - cutIndex is undefined for the outer contour and inner points,
  //     and an index into mergedAnnotation.cuts for hole points.
  //   - source is "INNER" for points coming from mergedAnnotation.innerPoints
  //     (Steiner points dropped via the ADD_INNER_POINT tool), undefined
  //     otherwise.
  // The cutIndex/source flow into renderVertex so the SVG vertex carries
  // data-cut-index / data-inner, allowing InteractionLayer and
  // PanelPropertiesPoints to address points across all rings.
  const allPointEntries = [
    ...(mergedAnnotation.points || []).map((p) => ({
      point: p,
      cutIndex: undefined,
      source: undefined,
    })),
    ...(mergedAnnotation.cuts || []).flatMap((c, ci) =>
      (c?.points || []).map((p) => ({
        point: p,
        cutIndex: ci,
        source: undefined,
      }))
    ),
    ...(mergedAnnotation.innerPoints || []).map((p) => ({
      point: p,
      cutIndex: undefined,
      source: "INNER",
    })),
    ...(mergedAnnotation.guideLines || [])
      .flatMap((g) => g?.points || [])
      .map((p) => ({ point: p, cutIndex: undefined, source: "GUIDE" })),
    ...(mergedAnnotation.isoHeightLines || [])
      .flatMap((l) => l?.points || [])
      .map((p) => ({ point: p, cutIndex: undefined, source: "ISO" })),
    ...(mergedAnnotation.layoutLines || [])
      .flatMap((l) => l?.points || [])
      .map((p) => ({ point: p, cutIndex: undefined, source: "GUIDE" })),
    // Height cut traces: their vertices are edited like a guide line's.
    ...(mergedAnnotation.heightCuts || [])
      .flatMap((l) => l?.points || [])
      .map((p) => ({ point: p, cutIndex: undefined, source: "GUIDE" })),
  ];

  let pointEntriesToRender = [];
  // Multi-selection context (lasso, or successive shift+clicks curating
  // points / segments): keep ALL vertices on screen — even when segments are
  // selected — so the user can freely add or remove points by shift+clicking
  // the squares / circles alongside the highlighted segments.
  const hasMultiSelection =
    (selectedPointIds?.length || 0) > 0 || (selectedPartIds?.length || 0) > 0;

  if (hasMultiSelection) {
    pointEntriesToRender = allPointEntries;
  } else if (selectedPartId) {
    const parts = selectedPartId.split("::");
    const partType = parts[1];
    const partIndex = parseInt(parts[2], 10);

    if (partType === "CUT" || partType === "CUT_SEG") {
      pointEntriesToRender = (
        mergedAnnotation.cuts?.[partIndex]?.points || []
      ).map((p) => ({ point: p, cutIndex: partIndex, source: undefined }));
    } else if (
      partType === "MAIN" ||
      partType === "SEG" ||
      partType === INNER_LINE_PART_TYPE ||
      partType === INNER_ZONE_PART_TYPE
    ) {
      pointEntriesToRender = (mergedAnnotation.points || []).map((p) => ({
        point: p,
        cutIndex: undefined,
        source: undefined,
      }));
    }
    // Inner points are always rendered alongside the part-restricted set so
    // the user can still see/select them while a contour part is focused.
    pointEntriesToRender = [
      ...pointEntriesToRender,
      ...(mergedAnnotation.innerPoints || []).map((p) => ({
        point: p,
        cutIndex: undefined,
        source: "INNER",
      })),
      ...(mergedAnnotation.guideLines || [])
        .flatMap((g) => g?.points || [])
        .map((p) => ({ point: p, cutIndex: undefined, source: "GUIDE" })),
      ...(mergedAnnotation.isoHeightLines || [])
        .flatMap((l) => l?.points || [])
        .map((p) => ({ point: p, cutIndex: undefined, source: "ISO" })),
      ...(mergedAnnotation.layoutLines || [])
        .flatMap((l) => l?.points || [])
        .map((p) => ({ point: p, cutIndex: undefined, source: "GUIDE" })),
      ...(mergedAnnotation.heightCuts || [])
        .flatMap((l) => l?.points || [])
        .map((p) => ({ point: p, cutIndex: undefined, source: "GUIDE" })),
    ];
  } else {
    pointEntriesToRender = allPointEntries;
  }

  // Sécurité : inclure le point sélectionné (legacy single selection only)
  if (selectedPointId) {
    const specificEntry = allPointEntries.find(
      (e) => e.point.id === selectedPointId
    );
    if (
      specificEntry &&
      !pointEntriesToRender.find((e) => e.point.id === selectedPointId)
    ) {
      pointEntriesToRender = [...pointEntriesToRender, specificEntry];
    }
  }

  // --- RENDER FINAL ---

  if (!points?.length) return null;

  const showFill = type === "POLYGON";
  const HATCHING_SPACING = 12;

  // --- NOUVEAU : Logique Eraser ---
  const isEraser = mergedAnnotation.isEraser;
  const ERASER_PATTERN_ID = `eraser-${annotationId}`;
  const ERASER_SPACING = 10; // Espacement des tirets

  const mainPartId = getPartId("MAIN", 0);
  const mainFillStyle = getPartStyle(mainPartId);

  // Read-only footprints (revolution / subtraction projections) are often
  // thin rings: a revolved wall is a few screen px wide, so the even-odd
  // fill alone is a poor click target. Unselected, they get an invisible
  // hit band along their contour (same idiom as the per-segment hit areas,
  // which POLYGONs only render once selected). Ordinary polygons keep the
  // fill-only hit: a band spilling past the edge would steal clicks from
  // adjacent polygons.
  const showFootprintHitBand =
    showFill &&
    mergedAnnotation.isForeignFootprint &&
    !selected &&
    !isTransient;

  // Détermination de la valeur finale de fill (Couleur ou Pattern)
  let finalFill = mainFillStyle?.fill;

  if (isEraser) {
    finalFill = `url(#${ERASER_PATTERN_ID})`;
  } else if (fillType === "HATCHING" || fillType === "HATCHING_LEFT") {
    finalFill = `url(#${patternIdRef.current})`;
  }

  // Hatching lines must follow the same color as a solid fill would:
  // grey when the body is "context" (a segment is sub-selected), hover
  // color on body hover, etc. Otherwise hatching stays its raw color while
  // the FILL variant correctly greys out (mismatch on selection).
  const hatchingStroke = mainFillStyle?.fill ?? fillColor;

  // Legend style (annotation._legend, see applyBusinessObjectLegend): the
  // fill is the mixed color — plain when one of the superposed styles is a
  // plain fill, transparent otherwise — and every texture of the blend is
  // drawn on top, each in its own color.
  const legend = !isEraser && showFill ? mergedAnnotation._legend : null;
  const legendPatterns = legend?.patterns ?? [];

  // « Motif » (fillType PATTERN): hatch pattern at its real size on the
  // sheet (FillPatternLayers). The main fill path stays, fully transparent,
  // as the hit area. A legend style replaces it, like any other fill.
  const fillPatternDef =
    showFill && !isEraser && !legend
      ? getAnnotationFillPattern(mergedAnnotation)
      : null;
  const fillPatternMetrics = fillPatternDef
    ? getFillPatternMetrics(mergedAnnotation)
    : null;

  return (
    <g {...dataProps}>
      {/* HATCHING PATTERN */}
      <defs>
        {/* 1. PATTERN ERASER (Petits tirets horizontaux) */}
        {isEraser && (
          <pattern
            id={ERASER_PATTERN_ID}
            patternUnits="userSpaceOnUse"
            width={ERASER_SPACING}
            height={ERASER_SPACING}
            style={patternTransformStyle}
          >
            {/* Petit trait horizontal centré */}
            <line
              x1={2}
              y1={ERASER_SPACING / 2}
              x2={ERASER_SPACING - 2}
              y2={ERASER_SPACING / 2}
              stroke={fillColor}
              strokeWidth={1.5}
              strokeOpacity={0.7}
            />
          </pattern>
        )}

        {/* LEGEND TEXTURES (one pattern per superposed style) */}
        {legendPatterns.map((pattern, index) => (
          <pattern
            key={index}
            id={`${patternIdRef.current}-legend-${index}`}
            patternUnits="userSpaceOnUse"
            width={HATCHING_SPACING}
            height={HATCHING_SPACING}
            style={patternTransformStyle}
          >
            <path
              d={getLegendPatternPathD(pattern.fillType, HATCHING_SPACING)}
              stroke={pattern.color}
              strokeWidth={2}
              fill="none"
            />
          </pattern>
        ))}

        {/* 2. PATTERN HACHURES (Existant) */}
        {!isEraser &&
          showFill &&
          (fillType === "HATCHING" || fillType === "HATCHING_LEFT") && (
            <pattern
              id={patternIdRef.current}
              patternUnits="userSpaceOnUse"
              width={HATCHING_SPACING}
              height={HATCHING_SPACING}
              style={patternTransformStyle}
            >
              {fillType === "HATCHING" ? (
                <path
                  d={`M 0,${HATCHING_SPACING} L ${HATCHING_SPACING},0`}
                  stroke={hatchingStroke}
                  strokeWidth={2}
                />
              ) : (
                <path
                  d={`M 0,0 L ${HATCHING_SPACING},${HATCHING_SPACING}`}
                  stroke={hatchingStroke}
                  strokeWidth={2}
                />
              )}
            </pattern>
          )}
      </defs>

      {/* FOOTPRINT HIT BAND — contour-wide click target, see above */}
      {showFootprintHitBand && (
        <path
          d={fullFillD}
          fill="none"
          stroke="transparent"
          strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX * 2}
          vectorEffect="non-scaling-stroke"
          pointerEvents="stroke"
          style={{ cursor: "pointer" }}
          onMouseEnter={() => setHoveredPartId(mainPartId)}
          onMouseLeave={() => setHoveredPartId(null)}
          data-part-type="MAIN"
          {...dataProps}
        />
      )}

      {/* MAIN FILL */}
      {showFill && (
        <path
          d={fullFillD}
          fill={finalFill} // Utilise le pattern calculé
          fillOpacity={
            isEraser
              ? 1
              : fillPatternDef
                ? 0
                : legend && !legend.hasSolid
                ? LEGEND_TEXTURE_ONLY_FILL_OPACITY
                : (mainFillStyle.fillOpacity ?? fillOpacity)
          } // Opacité pleine pour le motif eraser
          fillRule="evenodd"
          stroke="none"
          style={{
            cursor: isTransient ? "crosshair" : "pointer",
            transition: "fill 0.2s",
          }}
          onMouseEnter={() => {
            if (!isTransient) setHoveredPartId(mainPartId);
          }}
          onMouseLeave={() => setHoveredPartId(null)}
          data-part-type="MAIN"
          {...dataProps}
        />
      )}

      {/* PATTERN FILL (display only) */}
      {fillPatternDef && (
        <FillPatternLayers
          d={fullFillD}
          fillPattern={fillPatternDef}
          unitPx={fillPatternMetrics.unitPx}
          lineWidthPx={fillPatternMetrics.lineWidthPx}
          color={hatchingStroke}
          opacity={mainFillStyle.fillOpacity ?? fillOpacity}
        />
      )}

      {/* LEGEND TEXTURES over the main fill (display only) */}
      {legendPatterns.map((_, index) => (
        <path
          key={"legend-" + index}
          d={fullFillD}
          fill={`url(#${patternIdRef.current}-legend-${index})`}
          fillRule="evenodd"
          stroke="none"
          pointerEvents="none"
        />
      ))}

      {/* INNER ZONES (Hit Areas + Selection Feedback): the zones delimited
          by the inner lines of the selected annotation. Right above the main
          fill: everything painted later stays clickable over a zone. */}
      {showInnerZoneHits && innerZones.length > 0 && (
        <NodeInnerZonesStatic
          layer="HIT"
          annotation={mergedAnnotation}
          containerK={containerK}
          zones={innerZones}
          selectedPartId={selectedPartId}
          hoveredPartId={effectiveHoveredPartId}
          onHoverPart={setHoveredPartId}
          getPartCursor={getPartCursor}
        />
      )}

      {/* SUBTRACTION HOLES — their edges belong to this annotation (they
          count in its length) but their geometry is the subtracted
          annotation's: thin solid lines on selection, selectable like the
          segments (HOLE_SEG parts: click / Shift+click / double click),
          no vertex. */}
      {selected &&
        !isTransient &&
        subtractionHoleSegments.map((seg) => {
          const style = getPartStyle(seg.partId);
          const isActive =
            isPartSelected(seg.partId) || effectiveHoveredPartId === seg.partId;
          const d = `M ${seg.p0.x} ${seg.p0.y} L ${seg.p1.x} ${seg.p1.y}`;
          return (
            <g
              key={seg.partId}
              onMouseEnter={(e) => {
                e.stopPropagation();
                setHoveredPartId(seg.partId);
              }}
              onMouseLeave={() => setHoveredPartId(null)}
              data-part-id={seg.partId}
              data-part-type={HOLE_SEG_PART_TYPE}
              data-node-id={annotationId}
              style={{ cursor: getPartCursor(seg.partId) }}
            >
              <path
                d={d}
                fill="none"
                stroke="transparent"
                strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={d}
                fill="none"
                stroke={
                  isActive
                    ? style.stroke || hoverStrokeColor
                    : strokeColor || fillColor
                }
                strokeWidth={isActive ? 3 : 1}
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                style={{ pointerEvents: "none" }}
              />
            </g>
          );
        })}

      {/* CUTS FILL (Hit Area + Selection Feedback) */}
      {selected &&
        !isTransient &&
        holesData.map((hole, i) => {
          const partId = getPartId("CUT", i);
          const style = getPartStyle(partId);
          const isSelected = selectedPartId === partId;
          const isHovered = effectiveHoveredPartId === partId;

          // Bleu si sélectionné, sinon couleur dynamique (ou contexte)
          const holeFill = isSelected
            ? STYLE_CONSTANTS.COLORS.CUT_SELECTED
            : isHovered
              ? style.fill
              : displayFillColor;

          // Gestion fine des opacités pour les trous
          let holeOpacity = STYLE_CONSTANTS.OPACITIES.CUT_NORMAL_FILL; // Par défaut faible
          if (isSelected)
            holeOpacity = STYLE_CONSTANTS.OPACITIES.CUT_SELECTED_FILL;
          else if (isHovered)
            holeOpacity = STYLE_CONSTANTS.OPACITIES.CUT_HOVER_FILL;

          return (
            <path
              key={`hole-fill-${i}`}
              d={hole.d}
              fill={holeFill}
              fillOpacity={holeOpacity}
              stroke="none"
              style={{ cursor: getPartCursor(partId) }}
              data-part-id={partId}
              data-part-type="CUT"
              data-node-id={annotationId}
              onMouseEnter={(e) => {
                e.stopPropagation();
                if (!isTransient) setHoveredPartId(partId);
              }}
              onMouseLeave={() => setHoveredPartId(null)}
            />
          );
        })}

      {/* HEIGHT CUTS (Hit Areas + Selection Feedback): faces and open
          traces of the selected annotation. */}
      {selected && !isTransient && !printMode && heightFaces.length > 0 && (
        <NodeHeightCutsStatic
          layer="HIT"
          annotation={mergedAnnotation}
          containerK={containerK}
          faces={heightFaces}
          traces={heightCutTraces}
          selectedPartId={selectedPartId}
          hoveredPartId={effectiveHoveredPartId}
          onHoverPart={setHoveredPartId}
          getPartCursor={getPartCursor}
        />
      )}

      {/* EXTRUSION PROFILE OFFSET — drawn UNDER the main strokes so it
                never blocks selection / editing of the contour. */}

      {/* Inline "Extrusion" band: plan footprint of the profile swept along
          the whole chain — ONE thick stroke (real-world width, centered on
          the projection's middle), behind the main strokes. Clickable so the
          band selects the annotation. */}
      {inlineExtrusionBand && (
        <path
          d={inlineExtrusionBand.d}
          fill="none"
          stroke={strokeColor}
          strokeWidth={inlineExtrusionBand.width}
          strokeOpacity={0.5}
          // Butt caps: the 3D sweep ends FLUSH at the guide's end
          // cross-section (a straight transverse cut) — round caps would
          // bulge half the band width past each end (lollipop ends).
          strokeLinecap="butt"
          strokeLinejoin="round"
          data-part-id={`${annotationId}::MAIN`}
          data-part-type="MAIN"
          data-node-id={annotationId}
          style={{ cursor: "pointer" }}
        />
      )}

      {/* STROKES (Main) — continuous visual runs, then per-segment hit areas */}
      {strokeType !== "NONE" &&
        renderContinuousStrokes(segmentMap, closeLine, "MAIN", 0)}
      {strokeType !== "NONE" && renderSegments(segmentMap, "MAIN", 0)}

      {/* STROKES (Cuts) */}
      {strokeType !== "NONE" &&
        holesData.map((hole, i) => (
          <g key={`hole-strokes-${i}`}>
            {renderContinuousStrokes(hole.segmentMap, true, "CUT", i)}
            {renderSegments(hole.segmentMap, "CUT", i)}
          </g>
        ))}

      {/* HEIGHT CUTS (Ink): tint of the raised / lowered faces, lines
          between faces, delta labels — part of the plan drawing. */}
      {heightFaces.length > 0 && (
        <NodeHeightCutsStatic
          layer="INK"
          annotation={mergedAnnotation}
          containerK={containerK}
          faces={heightFaces}
          traces={heightCutTraces}
        />
      )}

      {/* INNER ZONES (Ink): tint and delta label of the zones moved as
          blocks — part of the plan drawing. */}
      {innerZones.length > 0 && (
        <NodeInnerZonesStatic
          layer="INK"
          annotation={mergedAnnotation}
          containerK={containerK}
          zones={innerZones}
        />
      )}

      {/* CIRCULATION ARROWS — on top of the strokes, non-interactive */}
      {renderCirculationArrows()}

      {/* GHOST OFFSET INDICATORS (Image D — polygon only, when unselected) */}
      {renderGhostOffsetIndicators()}

      {/* EXT EDGES (Segment extérieur — fluo-blue, always visible) */}
      {renderExtEdges()}

      {/* IS_EXT INDICATOR (guide "Extérieur" — 1px axis line, no events) */}
      {renderIsExtIndicator()}

      {/* CONNECTED SEGMENTS HIGHLIGHT */}
      {renderConnectedSegments()}

      {/* POINTS — full handles when the annotation is selected.
                Skipped for non-editable annotations (e.g. revolution proxies):
                they can be selected but not vertex-edited. */}
      {selected &&
        !disableVertexEditing &&
        uniqueVertexEntries(
          // contour locked: only the vertices of the embedded lines
          contourLocked
            ? pointEntriesToRender.filter(
                (e) => e.source === "GUIDE" || e.source === "ISO"
              )
            : pointEntriesToRender
        ).map(({ point, cutIndex, source }) =>
          renderVertex(point, cutIndex, source)
        )}

      {/* PROFILE BASE POINT — « Point de référence » of a profile drawing
                (annotation / template isProfile): fixed 8 px ring in the stroke
                color, always visible (selected or not — the vertex handle draws
                on top when selected), non-interactive. */}
      {profileBasePoint && (
        <g
          transform={`translate(${profileBasePoint.x}, ${profileBasePoint.y})`}
          style={{ pointerEvents: "none" }}
        >
          <g style={{ transform: vertexScaleTransform }}>
            <circle
              cx={0}
              cy={0}
              r={PROFILE_BASE_POINT_RADIUS_PX}
              fill="none"
              stroke={strokeColor}
              strokeWidth={2}
            />
          </g>
        </g>
      )}

      {/* INNER POINT CURSORS — visible even when the annotation is not selected.
                Small fixed-size cross (zoom-invariant via vertexScaleTransform),
                non-interactive (pointerEvents:none). To interact (select / drag /
                edit offsets) the user must first select the parent polygon, which
                switches over to the full square/circle handles above. */}
      {!selected &&
        (mergedAnnotation.innerPoints || []).map((pt) => (
          <g
            key={`inner-cursor-${pt.id}`}
            transform={`translate(${pt.x}, ${pt.y})`}
            style={{ pointerEvents: "none" }}
          >
            <g style={{ transform: vertexScaleTransform }}>
              <line
                x1={-4}
                y1={0}
                x2={4}
                y2={0}
                stroke="#2196f3"
                strokeWidth={2}
              />
              <line
                x1={0}
                y1={-4}
                x2={0}
                y2={4}
                stroke="#2196f3"
                strokeWidth={2}
              />
            </g>
          </g>
        ))}

      {/* LABEL */}
      {showLabel && (
        <NodeLabelStatic
          annotation={labelAnnotation}
          containerK={containerK}
          hidden={!mergedAnnotation.showLabel}
          showElbowHandle={Boolean(selected)}
        />
      )}

      {/* SLOPE INDICATOR — arrow pointing uphill + percentage label.
                `getPolygonSlope` returns a downhill unit vector by convention,
                so we negate the components when computing the arrow rotation.
                Visible on POLYGON unless the template sets `hideSlope`, and
                a measurable gradient (rounded slope >= 1%). Arrow glyphs + text
                are wrapped in `slopeScaleProps` (page pt of the print
                zone) so they keep a fixed size relative to the base map,
                matching the technique used by NodeCoteStatic. */}
      {/* STAIRS NOSINGS — transverse strokes separating the steps of an
                `isStairs` guideLine, clipped to the polygon outline. Always
                visible (part of the plan drawing), annotation color. */}
      {stairsNosingSegments.map((seg) => (
        <line
          key={seg.key}
          x1={seg.a.x}
          y1={seg.a.y}
          x2={seg.b.x}
          y2={seg.b.y}
          stroke={displayStrokeColor}
          strokeWidth={1.5}
          strokeOpacity={strokeOpacity ?? 1}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ pointerEvents: "none" }}
        />
      ))}

      {/* guideLine: drawn while the annotation is selected so the user
                can see / re-draw the ramp axis. Solid when the slope arrow is
                shown, dashed otherwise. */}
      {selected &&
        !disableVertexEditing &&
        guideLinesData.map((gl) => {
          const guidePartId = gl.partId;
          const isSelectedGuide = selectedPartId === guidePartId;
          const isHoveredGuide = effectiveHoveredPartId === guidePartId;
          const pointsStr = gl.polyline.map((p) => `${p.x},${p.y}`).join(" ");
          const strokeColor = isSelectedGuide
            ? STYLE_CONSTANTS.COLORS.SELECTED_PART
            : "#1976d2";
          const strokeWidth = isSelectedGuide || isHoveredGuide ? 3 : 2;
          const strokeOpacity = isSelectedGuide || isHoveredGuide ? 1 : 0.7;
          return (
            <g
              key={guidePartId}
              onMouseEnter={(e) => {
                e.stopPropagation();
                if (!isTransient) setHoveredPartId(guidePartId);
              }}
              onMouseLeave={() => setHoveredPartId(null)}
              data-part-id={guidePartId}
              data-part-type="GUIDE_LINE"
              data-node-id={annotationId}
              style={{ cursor: getPartCursor(guidePartId) }}
            >
              {/* Hit area (transparent wide stroke) */}
              <polyline
                points={pointsStr}
                fill="none"
                stroke="transparent"
                strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX}
                vectorEffect="non-scaling-stroke"
              />
              {/* Visible stroke */}
              <polyline
                points={pointsStr}
                fill="none"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeOpacity={strokeOpacity}
                strokeDasharray={mergedAnnotation.hideSlope ? "6 5" : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: "none" }}
              />
            </g>
          );
        })}

      {/* isoHeightLines when the annotation is NOT selected: always visible
                as a discreet 1px dashed stroke in the annotation color (they
                are part of the plan drawing). */}
      {(!selected || disableVertexEditing) &&
        isoHeightLinesData.map((line) => (
          <polyline
            key={`iso-idle-${line.partId}`}
            points={line.polyline.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={strokeColor}
            strokeWidth={1}
            strokeDasharray="2 4"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            style={{ pointerEvents: "none" }}
          />
        ))}

      {/* isoHeightLines: constant-height contour lines, drawn while the
                annotation is selected. Dashed purple (vs guideLines solid
                blue and iso contour segments red), with the line height (m)
                labelled at the midpoint. */}
      {selected &&
        !disableVertexEditing &&
        isoHeightLinesData.map((line) => {
          const isoPartId = line.partId;
          const isSelectedIso = selectedPartId === isoPartId;
          const isHoveredIso = effectiveHoveredPartId === isoPartId;
          const pointsStr = line.polyline.map((p) => `${p.x},${p.y}`).join(" ");
          const strokeColor = isSelectedIso
            ? STYLE_CONSTANTS.COLORS.SELECTED_PART
            : "#9c27b0";
          const strokeWidth = isSelectedIso || isHoveredIso ? 3 : 2;
          const strokeOpacity = isSelectedIso || isHoveredIso ? 1 : 0.7;
          const heightLabel = `${line.height >= 0 ? "+" : ""}${
            Math.round(line.height * 100) / 100
          } m`;
          return (
            <g
              key={isoPartId}
              onMouseEnter={(e) => {
                e.stopPropagation();
                if (!isTransient) setHoveredPartId(isoPartId);
              }}
              onMouseLeave={() => setHoveredPartId(null)}
              data-part-id={isoPartId}
              data-part-type="ISO_HEIGHT_LINE"
              data-node-id={annotationId}
              style={{ cursor: getPartCursor(isoPartId) }}
            >
              {/* Hit area (transparent wide stroke) */}
              <polyline
                points={pointsStr}
                fill="none"
                stroke="transparent"
                strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX}
                vectorEffect="non-scaling-stroke"
              />
              {/* Visible stroke */}
              <polyline
                points={pointsStr}
                fill="none"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeOpacity={strokeOpacity}
                strokeDasharray="2 4"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                style={{ pointerEvents: "none" }}
              />
              {/* Height label at the midpoint */}
              <g
                transform={`translate(${line.mid.x}, ${line.mid.y})`}
                style={{ pointerEvents: "none" }}
              >
                <g style={{ transform: vertexScaleTransform }}>
                  <text
                    x={0}
                    y={-8}
                    textAnchor="middle"
                    dominantBaseline="alphabetic"
                    fontSize={12}
                    fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
                    fill={strokeColor}
                    style={{
                      userSelect: "none",
                      paintOrder: "stroke",
                      stroke: "white",
                      strokeWidth: 3,
                      strokeLinejoin: "round",
                    }}
                  >
                    {heightLabel}
                  </text>
                </g>
              </g>
            </g>
          );
        })}

      {/* innerLines: ALWAYS visible (they are part of the plan drawing: roof
                ridges and hips, slope lines) as a thin dark stroke, dashed when
                flagged isoHeight. Selectable one by one while the annotation is
                selected (properties panel: isoHeight, heights, deletion). */}
      {innerLinesData.map((line) => {
        const isSelectedLine = selected && selectedPartId === line.partId;
        const isHoveredLine =
          selected && effectiveHoveredPartId === line.partId;
        const isInteractive = selected && !contourLocked;
        return (
          <g
            key={line.partId}
            {...(isInteractive
              ? {
                  onMouseEnter: (e) => {
                    e.stopPropagation();
                    if (!isTransient) setHoveredPartId(line.partId);
                  },
                  onMouseLeave: () => setHoveredPartId(null),
                  "data-part-id": line.partId,
                  "data-part-type": INNER_LINE_PART_TYPE,
                  "data-node-id": annotationId,
                }
              : {})}
            style={
              isInteractive
                ? { cursor: getPartCursor(line.partId) }
                : { pointerEvents: "none" }
            }
          >
            {isInteractive && (
              <line
                x1={line.a.x}
                y1={line.a.y}
                x2={line.b.x}
                y2={line.b.y}
                stroke="transparent"
                strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX}
                vectorEffect="non-scaling-stroke"
              />
            )}
            <line
              x1={line.a.x}
              y1={line.a.y}
              x2={line.b.x}
              y2={line.b.y}
              stroke={
                isSelectedLine
                  ? STYLE_CONSTANTS.COLORS.SELECTED_PART
                  : "#263238"
              }
              // Auto lines (folds of the 3D faces, not drawn by the user)
              // read lighter than the drawn ones.
              strokeWidth={
                isSelectedLine || isHoveredLine ? 3 : line.isAuto ? 1 : 1.5
              }
              strokeOpacity={
                line.isAuto && !isSelectedLine && !isHoveredLine ? 0.55 : 1
              }
              strokeDasharray={line.isoHeight ? "6 4" : undefined}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: "none" }}
            />
          </g>
        );
      })}

      {/* profileLines: always visible (selected or not) as a discreet 1px
                long-dashed stroke in the annotation color — they are part of
                the plan drawing. They are NOT editable from the selected
                annotation: the profile itself is edited in the Élévation
                panel, and the line is sub-selected from there / from the
                « Ajouter un profil » command. */}
      {profileLinesData.map((line) => (
        <polyline
          key={`profile-idle-${line.partId}`}
          points={line.polyline.map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={strokeColor}
          strokeWidth={1}
          strokeDasharray="8 4"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          style={{ pointerEvents: "none" }}
        />
      ))}

      {/* layoutLines (lignes de calepinage): ALWAYS visible — they are part
                of the plan drawing. Axis, the bars themselves clipped to the
                contour with the holes left blank (two adjacent sample bars in
                TICKS mode — no graduation; every bar + a screen-sized tick at
                each bar position in ALL_BARS mode), and the line label kept
                upright at the midpoint, sized in page pt of the print zone
                (fixed vs the plan, like the COTE / RULER texts). */}
      {layoutLinesData.map((line) => {
        const isSelectedLayout =
          selected && !disableVertexEditing && selectedPartId === line.partId;
        const isHoveredLayout =
          selected &&
          !disableVertexEditing &&
          effectiveHoveredPartId === line.partId;
        // Selection / hover keep the line's own color: only the stroke
        // width and opacity change.
        const layoutStroke = line.color;
        const isLayoutHighlighted = isSelectedLayout || isHoveredLayout;
        const isAllBars = line.renderMode === "ALL_BARS";
        const barsToDraw = isAllBars ? line.bars : line.sampleBars;
        // Upright label (NodeCoteStatic pattern): flip past ±90°.
        let labelAngleDeg = line.mid?.angleDeg ?? 0;
        if (labelAngleDeg > 90) labelAngleDeg -= 180;
        else if (labelAngleDeg < -90) labelAngleDeg += 180;
        return (
          <g key={`layout-${line.partId}`} style={{ pointerEvents: "none" }}>
            {/* bars (pieces only — holes stay blank) */}
            {barsToDraw.map((bar) =>
              bar.pieces.map((piece, pi) => (
                <line
                  key={`layout-bar-${line.partId}-${bar.index}-${pi}`}
                  x1={piece.a.x}
                  y1={piece.a.y}
                  x2={piece.b.x}
                  y2={piece.b.y}
                  stroke={layoutStroke}
                  strokeWidth={1}
                  strokeOpacity={0.8}
                  vectorEffect="non-scaling-stroke"
                />
              ))
            )}
            {/* axis */}
            <polyline
              points={line.polyline.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={layoutStroke}
              strokeWidth={isLayoutHighlighted ? 3 : 1.5}
              strokeOpacity={isLayoutHighlighted ? 1 : 0.9}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {/* dashed axis extensions (coverWholeSurface): from each line
                end to the furthest extended bar */}
            {line.extensions.map((ext, ei) => (
              <line
                key={`layout-ext-${line.partId}-${ei}`}
                x1={ext.a.x}
                y1={ext.a.y}
                x2={ext.b.x}
                y2={ext.b.y}
                stroke={layoutStroke}
                strokeWidth={1}
                strokeOpacity={0.7}
                strokeDasharray="4 4"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {/* arrowheads at both ends of the axis (TICKS / "2 barres" mode
                only), pointing outwards, sized in page pt of the print zone
                (fixed vs the plan, like the label). An end
                carrying a dashed extension gets its arrow at the tip of the
                extension. */}
            {!isAllBars &&
              (() => {
                const pl = line.polyline;
                const first = pl[0];
                const last = pl[pl.length - 1];
                const tipFor = (end, inner) => {
                  const ext = line.extensions.find(
                    (x) => x.a.x === end.x && x.a.y === end.y
                  );
                  const tip = ext ? ext.b : end;
                  const from = ext ? end : inner;
                  return {
                    tip,
                    angle:
                      (Math.atan2(tip.y - from.y, tip.x - from.x) * 180) /
                      Math.PI,
                  };
                };
                return [
                  tipFor(first, pl[1]),
                  tipFor(last, pl[pl.length - 2]),
                ].map((arrow, ai) => (
                  <g
                    key={`layout-arrow-${line.partId}-${ai}`}
                    transform={`translate(${arrow.tip.x}, ${arrow.tip.y}) rotate(${arrow.angle})`}
                  >
                    <g {...getPagePtScaleProps()}>
                      <polygon
                        points={`0,0 ${-LAYOUT_ARROW_LENGTH_PT},${-LAYOUT_ARROW_HALF_WIDTH_PT} ${-LAYOUT_ARROW_LENGTH_PT},${LAYOUT_ARROW_HALF_WIDTH_PT}`}
                        fill={layoutStroke}
                      />
                    </g>
                  </g>
                ));
              })()}
            {/* ticks (real-world positions, constant screen length, along
                the bar direction) */}
            {(isAllBars ? line.bars : []).map((bar) => {
              const tickAngle =
                (Math.atan2(bar.dir.y, bar.dir.x) * 180) / Math.PI;
              return (
                <g
                  key={`layout-tick-${line.partId}-${bar.index}`}
                  transform={`translate(${bar.point.x}, ${bar.point.y}) rotate(${tickAngle})`}
                >
                  <g style={{ transform: vertexScaleTransform }}>
                    <line
                      x1={-LAYOUT_TICK_HALF_SCREEN_PX}
                      y1={0}
                      x2={LAYOUT_TICK_HALF_SCREEN_PX}
                      y2={0}
                      stroke={layoutStroke}
                      strokeWidth={1.5}
                    />
                  </g>
                </g>
              );
            })}
            {/* label lines above the midpoint, upright, sized in page pt
                (fixed vs the plan): user label (bold) then the optional
                density line */}
            {line.labelLines.length > 0 && line.mid && (
              <g
                transform={`translate(${line.mid.point.x}, ${line.mid.point.y}) rotate(${labelAngleDeg})`}
              >
                <g {...getPagePtScaleProps()}>
                  {line.labelLines.map((text, li) => {
                    const isPrimary = li === 0;
                    const fontSize = isPrimary
                      ? line.fontSize
                      : line.fontSize * 0.9;
                    const baselineY =
                      -line.fontSize * 0.8 -
                      (line.labelLines.length - 1 - li) * line.fontSize * 1.2;
                    // White plate under each text line (one for the label,
                    // one for the density line), sized on the measured text.
                    const textWidth =
                      measureTextWidth(text, fontSize, {
                        fontWeight: isPrimary ? "bold" : "italic",
                      }) ?? text.length * fontSize * 0.6;
                    const padX = fontSize * 0.3;
                    return (
                      <g key={li}>
                        <rect
                          x={-textWidth / 2 - padX}
                          y={baselineY - fontSize * 0.95}
                          width={textWidth + 2 * padX}
                          height={fontSize * 1.25}
                          rx={fontSize * 0.15}
                          fill="white"
                        />
                        <text
                          x={0}
                          y={baselineY}
                          textAnchor="middle"
                          dominantBaseline="alphabetic"
                          fontSize={fontSize}
                          fontWeight={isPrimary ? "bold" : "normal"}
                          fontStyle={isPrimary ? "normal" : "italic"}
                          fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
                          fill={printMode ? "#000000" : layoutStroke}
                          style={{ userSelect: "none" }}
                        >
                          {text}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </g>
            )}
          </g>
        );
      })}

      {/* layoutLines hit areas while the annotation is selected: a wide
                transparent stroke along the axis (+ the two sample bars in
                TICKS mode) carrying the partId so the line can be
                sub-selected (toolbar / properties panel), hovered, and —
                once sub-selected — dragged (InteractionLayer): the axis
                moves the whole line, the sample bars (data-layout-sample)
                slide along it. */}
      {selected &&
        !disableVertexEditing &&
        layoutLinesData.map((line) => (
          <g
            key={`layout-hit-${line.partId}`}
            onMouseEnter={(e) => {
              e.stopPropagation();
              if (!isTransient) setHoveredPartId(line.partId);
            }}
            onMouseLeave={() => setHoveredPartId(null)}
            data-part-id={line.partId}
            data-part-type="LAYOUT_LINE"
            data-node-id={annotationId}
            style={{
              cursor:
                !isShiftDown && !isTransient && selectedPartId === line.partId
                  ? "move"
                  : getPartCursor(line.partId),
            }}
          >
            <polyline
              points={line.polyline.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="transparent"
              strokeWidth={LAYOUT_HIT_STROKE_WIDTH_PX}
              vectorEffect="non-scaling-stroke"
            />
            {line.renderMode !== "ALL_BARS" &&
              line.sampleBars.map((bar) =>
                bar.pieces.map((piece, pi) => (
                  <line
                    key={`layout-hit-bar-${bar.index}-${pi}`}
                    x1={piece.a.x}
                    y1={piece.a.y}
                    x2={piece.b.x}
                    y2={piece.b.y}
                    stroke="transparent"
                    strokeWidth={POLYGON_HIT_STROKE_WIDTH_PX}
                    vectorEffect="non-scaling-stroke"
                    data-layout-sample="true"
                    style={
                      !isShiftDown &&
                      !isTransient &&
                      selectedPartId === line.partId
                        ? { cursor: "grab" }
                        : undefined
                    }
                  />
                ))
              )}
          </g>
        ))}

      {/* Slope arrow along the MIDDLE of the guideLine, following the
                curve and pointing uphill (replaces the centroid arrow when a
                guideLine exists). */}
      {!mergedAnnotation.hideSlope &&
        guideLinesData
          // Stairs guideLines replace the slope with a step count: no % arrow.
          .filter(
            (gl) =>
              !gl.isStairs &&
              !gl.isSpan &&
              Math.round(Math.abs(gl.slopePct)) >= 1
          )
          .map((gl) => {
            const headLen = 12;
            const headW = 9;
            const arrowColor = "#000";
            return (
              <g key={`arrow-${gl.partId}`} style={{ pointerEvents: "none" }}>
                <polyline
                  points={gl.shaft.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill="none"
                  stroke={arrowColor}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                <g transform={`translate(${gl.head.x}, ${gl.head.y})`}>
                  <g transform={`rotate(${gl.angleDeg})`}>
                    <g {...slopeScaleProps}>
                      <polygon
                        points={`0,0 ${-headLen},${-headW / 2} ${-headLen},${headW / 2}`}
                        fill={arrowColor}
                      />
                    </g>
                  </g>
                </g>
                <g transform={`translate(${gl.mid.x}, ${gl.mid.y})`}>
                  <g {...slopeScaleProps}>
                    <text
                      x={0}
                      y={-12}
                      textAnchor="middle"
                      dominantBaseline="alphabetic"
                      fontSize={SLOPE_FONT_SIZE_PT}
                      fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
                      fill={arrowColor}
                      style={{
                        userSelect: "none",
                        paintOrder: "stroke",
                        stroke: "white",
                        strokeWidth: SLOPE_TEXT_HALO_PT,
                        strokeLinejoin: "round",
                      }}
                    >
                      {`${Math.round(gl.slopePct)}%`}
                    </text>
                  </g>
                </g>
              </g>
            );
          })}

      {/* SPAN DIRECTION ("sens de portée") — structural span symbol at the
          middle of an `isSpan` guideLine: one stroke along the line with a
          HALF arrowhead (single 45° barb) at each end, on opposite sides.
          Always visible (part of the plan drawing), fixed size in page pt of
          the print zone (slopeScaleProps, like the slope value). */}
      {guideLinesData
        .filter((gl) => gl.isSpan)
        .map((gl) => {
          const L = 44; // symbol length in page pt
          const barb = 6; // barb extent (along and across) in page pt
          const h = L / 2;
          return (
            <g
              key={`span-${gl.partId}`}
              transform={`translate(${gl.mid.x}, ${gl.mid.y})`}
              style={{ pointerEvents: "none" }}
            >
              <g transform={`rotate(${gl.midAngleDeg})`}>
                <g {...slopeScaleProps}>
                  <polyline
                    points={`${-h + barb},${-barb} ${-h},0 ${h},0 ${h - barb},${barb}`}
                    fill="none"
                    stroke="#000"
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              </g>
            </g>
          );
        })}

      {/* Slope arrows (uphill) + percentage. With inner lines: one per
          face, at its centre. Otherwise the single best-fit plane of the
          polygon — meaningless under guide lines (own arrows) or iso /
          profile lines (heights pinned locally). */}
      {guideLinesData.length === 0 &&
        isoHeightLinesData.length === 0 &&
        profileLinesData.length === 0 &&
        (faceSlopes.length > 0
          ? faceSlopes
          : slope && slopeCentroid
            ? [{ ...slope, x: slopeCentroid.x, y: slopeCentroid.y }]
            : []
        )
          .filter((item) => Math.round(item.slopePct) >= 1)
          .map((item, index) => {
            const angleDeg =
              (Math.atan2(-item.dirY, -item.dirX) * 180) / Math.PI;
            const L = 40; // arrow total length in page pt
            const headLen = 8; // arrowhead length in page pt
            const headW = 6; // arrowhead width in page pt
            const arrowColor = "#000";
            // The value sits BESIDE the arrow, never on it (it would hide
            // the head of an arrow pointing up): pushed along the normal of
            // the arrow, on its upper side — on the right of a vertical one.
            const angleRad = (angleDeg * Math.PI) / 180;
            let normalX = -Math.sin(angleRad);
            let normalY = Math.cos(angleRad);
            if (normalY > 1e-6 || (Math.abs(normalY) <= 1e-6 && normalX < 0)) {
              normalX = -normalX;
              normalY = -normalY;
            }
            // Wider clearance sideways: the text is wider than it is tall.
            const textOffset = 10 + 8 * Math.abs(normalX);
            return (
              <g
                key={`slope-${index}`}
                transform={`translate(${item.x}, ${item.y})`}
                style={{ pointerEvents: "none" }}
              >
                <g transform={`rotate(${angleDeg})`}>
                  <g {...slopeScaleProps}>
                    <line
                      x1={-L / 2}
                      y1={0}
                      x2={L / 2 - headLen}
                      y2={0}
                      stroke={arrowColor}
                      strokeWidth={1.5}
                    />
                    <polygon
                      points={`${L / 2},0 ${L / 2 - headLen},${-headW / 2} ${L / 2 - headLen},${headW / 2}`}
                      fill={arrowColor}
                    />
                  </g>
                </g>
                <g {...slopeScaleProps}>
                  <text
                    x={normalX * textOffset}
                    y={normalY * textOffset}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={SLOPE_FONT_SIZE_PT}
                    fontFamily='"Roboto", "Helvetica", "Arial", sans-serif'
                    fill={arrowColor}
                    style={{
                      userSelect: "none",
                      paintOrder: "stroke",
                      stroke: "white",
                      strokeWidth: SLOPE_TEXT_HALO_PT,
                      strokeLinejoin: "round",
                    }}
                  >
                    {`${Math.round(item.slopePct)}%`}
                  </text>
                </g>
              </g>
            );
          })}

      {/* SEGMENT LENGTHS + quick-action row — editable per-segment cotes with
          lock constraints, EDIT (Modification) mode only. Main contour only
          in v1 (no cuts / innerPoints / guideLines). Rendered LAST: SVG
          paints in document order, so the action row stays above the label,
          the guide lines and the slope arrows of this annotation. */}
      {selected && !contourLocked && (
        <NodeSegmentLengthsStatic
          annotation={mergedAnnotation}
          points={points}
          closed={closeLine}
          selected={selected}
          selectedPointId={selectedPointId}
          baseMapMeterByPx={baseMapMeterByPx}
          containerK={containerK}
          printMode={printMode}
          isTransient={isTransient}
          disableVertexEditing={disableVertexEditing}
        />
      )}
    </g>
  );
}

export default memo(NodePolylineStatic);
