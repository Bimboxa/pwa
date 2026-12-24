import {
  MeshLambertMaterial,
  Color,
  Group,
  Object3D,
  Vector3,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  DoubleSide,
  LineSegments,
  LineBasicMaterial,
} from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

import getStripePolygons, {
  getStripDistancePx,
  getStripChunks,
  ARC_SAMPLES,
} from "Features/geometry/utils/getStripePolygons";
import offsetPolygon from "Features/geometry/utils/offsetPolygon";
import carryRingElevations from "./carryRingElevations";
import { offsetPolyline } from "Features/geometry/utils/offsetPolylineAsPolygon";
import buildSlopedStripMesh, {
  getStripStationZ,
  getSlopedStripRibbons,
} from "Features/geometry/utils/buildSlopedStripMesh";
import wallToRectRing, {
  wallToHollowRings,
} from "Features/geometry/utils/wallToRectRing";
import shrinkPolylineEnds from "Features/geometry/utils/shrinkPolylineEnds";
import {
  expandArcsInPath,
  expandArcsInPathWithHiddenMap,
  expandRingWithOffsetsAndHiddenMap,
  translateSegmentsIdxToExpandedPath,
} from "Features/geometry/utils/arcSampling";
import { scaleArcSamples } from "Features/geometry/utils/circleSegmentation";
import {
  buildView3dRunEdges,
  getWallEdgeLevels,
} from "./buildView3dEdgeLines.js";
import stripSlidingFromAnnotation from "Features/annotations/utils/stripSlidingFromAnnotation";
import { getRevolutionAxisContourArcs } from "Features/annotations/utils/revolutionAxisGlyph";
import getRevolutionAxisRimAnchors from "Features/revolutionAxes/utils/getRevolutionAxisRimAnchors";
import shadeMeshCellColor from "Features/mesh/utils/meshCellColor";
import {
  createAnnotationPbrMaterial,
  createMaterial3dMaterial,
} from "Features/photorealRender/utils/pbrMaterials";
import { createAquarelleMaterial } from "../postfx/aquarelleMaterials";
import { applyLegendPatternToMaterial } from "./legendPatternMaterial";

// Samples per half-arc of the wall / guide paths: 6 at the default arc
// segmentation (24 chords per circle), scaled with the 3D view setting —
// getAnnotationQties (WALL_ARC_SAMPLES) samples the same way.
const getGuideArcSamples = () => scaleArcSamples(6);

import {
  getShape3DKey,
  getShape3DOptionsForType,
  getEffectiveShellMode,
  isOpenTopPrism,
  isInvertedUWall,
} from "Features/annotations/constants/shape3DConfig";

import { isStairsGuideLine } from "Features/annotations/utils/getGuideLineStairsLayout";

import pixelToWorld from "./pixelToWorld";
import buildOffsetZoneObject3D from "./buildOffsetZoneObject3D";
import extrudeClosedShape from "./extrudeClosedShape";
import buildStairsFromGuideLine from "./buildStairsFromGuideLine";
import extrudePolylineWall from "./extrudePolylineWall";
import buildRevolutionMesh from "./buildRevolutionMesh";
import buildRevolutionCircleLine from "./buildRevolutionCircleLine";
import buildDiscObject3D from "./buildDiscObject3D";
import buildBaseMapLinkObject3D from "./buildBaseMapLinkObject3D";
import attachFatLineRaycast from "./attachFatLineRaycast";
import createPointSprite from "./createPointSprite";
import getAnnotationSvgIcon from "Features/annotations/utils/getAnnotationSvgIcon";
import buildInlineExtrusionMesh from "./buildInlineExtrusionMesh";
import buildInlineExtrusion3dMesh from "./buildInlineExtrusion3dMesh";
import {
  hasVerticalGuideOffsets,
  isSkewedSweepProfile,
} from "./sweepGeometry3d";
import buildMesh3dAnnotationObject from "./buildMesh3dAnnotationObject";
import expandProfileSectionArcs from "Features/geometry/utils/expandProfileSectionArcs";
import getInlineExtrusionSetup from "Features/annotations/utils/getInlineExtrusionSetup";
import createObject3DAnnotation from "./createObject3DAnnotation";
import createImageAnnotation3D from "./createImageAnnotation3D";
import getAnnotationVerticalLift from "./getAnnotationVerticalLift";
import isAntiAliasingShrinkEnabled from "./isAntiAliasingShrinkEnabled";
import getRectangleCorners from "Features/rectangles/utils/getRectangleCorners";
import getInnerLineEdges, {
  getValidInnerLines,
} from "Features/innerLines/utils/getInnerLineEdges";

// Screen-space thickness (px) of the vertical "trait" rendered for a POINT
// annotation with a height (the in-progress trait of DrawingOverlayThreed is
// drawn thinner, as a provisional line).
const POINT_TRAIT_LINEWIDTH_PX = 3;

// One DEVICE pixel expressed in CSS px: the fat-line `resolution` is the
// canvas CSS size (AnnotationsManager), so a LineMaterial linewidth of 1 is
// 1 CSS px = 2 device px on a retina display. Mirrors the renderer's
// setPixelRatio(min(devicePixelRatio, 2)) in SceneManager.
const HAIRLINE_PX =
  1 /
  Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
// Screen-space thickness of the vertical line rendered for a plan
// REVOLUTION_AXIS — a hairline dashed line, as thin as the in-scene axes of
// the user frame (AxesHelper, 1 device px) so the axis reads as a guide, not
// as geometry. Same width for the base circle and the elevation T.
const REVOLUTION_AXIS_LINEWIDTH_PX = HAIRLINE_PX;
// Dash pattern in world meters (computeLineDistances feeds world distances).
const REVOLUTION_AXIS_DASH_M = 0.3;
const REVOLUTION_AXIS_GAP_M = 0.2;
// Base circle of the plan axis: the OUTLINE of the displayed circle (radiusM)
// — or of the kept sector of a partial revolution — laid flat at the axis
// base, as a thin solid fat line in the axis colour (no fill: a circle, not a
// disc, like the 2D glyph and the 3D draw preview). Lifted 1 mm above the plan
// (a decoration, not annotation geometry: never snapped on).
const REVOLUTION_AXIS_CIRCLE_LIFT_M = 0.001;
const REVOLUTION_AXIS_CIRCLE_SEGMENTS = 64;
// Half-view split of the base circle: the kept half reads as the visible
// section edge (solid, twice the hairline), the cut-away half as a hint
// (hairline dashed, world metres like the axis line).
const REVOLUTION_AXIS_CIRCLE_VISIBLE_LINEWIDTH_PX = HAIRLINE_PX * 2;
const REVOLUTION_AXIS_CIRCLE_HIDDEN_LINEWIDTH_PX = HAIRLINE_PX;
const REVOLUTION_AXIS_CIRCLE_HIDDEN_DASH_M = 0.12;
const REVOLUTION_AXIS_CIRCLE_HIDDEN_GAP_M = 0.08;
const DEG_TO_RAD = Math.PI / 180;

// Vertices of the axis base outline in basemap-local metres (y up, CCW like
// the axis storage contract: directionDeg / revolutionAngleStartDeg / EndDeg
// live in that frame), z = 0. Full circle, or the sector [start, end] (CCW
// span, mod 2π) of a partial revolution closed through the centre — the
// half-view is display-only in 3D and ignored here, like the plan footprints.
// The circle closes as an open polyline (last sample = first): no LineLoop,
// same convention as buildRevolutionCircleLine.
function buildRevolutionAxisBasePoints({ cx, cy, r, annotation }) {
  const partial = Boolean(annotation.partialRevolution);
  let start = 0;
  let span = Math.PI * 2;
  if (partial) {
    start = (Number(annotation.revolutionAngleStartDeg) || 0) * DEG_TO_RAD;
    const end = (Number(annotation.revolutionAngleEndDeg) || 0) * DEG_TO_RAD;
    span = (end - start) % (Math.PI * 2);
    if (span < 0) span += Math.PI * 2;
    if (span < 1e-6) span = Math.PI * 2;
  }
  const isSector = partial && span < Math.PI * 2 - 1e-6;
  const segments = Math.max(
    2,
    Math.round((REVOLUTION_AXIS_CIRCLE_SEGMENTS * span) / (Math.PI * 2))
  );
  const points = [];
  if (isSector) points.push(new Vector3(cx, cy, 0));
  for (let i = 0; i <= segments; i++) {
    const phi = start + (span * i) / segments;
    points.push(new Vector3(cx + r * Math.cos(phi), cy + r * Math.sin(phi), 0));
  }
  if (isSector) points.push(new Vector3(cx, cy, 0));
  return points;
}

// Start (plan local frame, y up, CCW) of the half KEPT by the half-view of a
// REVOLUTION_AXIS for a camera `side` (1 | -1): the half is [theta, theta + π].
// Shared by the axis base circle split and the on-plan lathes so both always
// show the same half.
function getRevolutionAxisHalfViewTheta(axis, side) {
  return (
    (Number(axis.directionDeg) || 0) * DEG_TO_RAD +
    (axis.invertHalf ? Math.PI : 0) +
    (side === -1 ? Math.PI : 0)
  );
}

// Half-view split of the axis base circle, in basemap-local metres (z = 0):
// `[{ points, visible }]`, one entry per half. The cut runs along the axis's
// diameter (directionDeg / invertHalf, plan local frame, y up) and the kept
// half is the one the lathes keep for that camera side (getRevolutionPartialPhi):
// side 1 (camera on the +normal side of the vertical base map) keeps the half
// BEHIND the plane = the +90°-CCW side of the diameter (the "orange" half of
// getRevolutionAxisPlanFrame, [theta, theta + π]); side -1 keeps the other one.
// getRevolutionAxisContourArcs shows [theta, theta + π], so the side only
// turns theta by π. Each arc is sampled at the full-circle density.
function buildRevolutionAxisHalfArcs({ cx, cy, r, annotation, side }) {
  const theta = getRevolutionAxisHalfViewTheta(annotation, side);
  return getRevolutionAxisContourArcs({ theta, halfView: true }).map((arc) => {
    const span = arc.to - arc.from;
    const segments = Math.max(
      2,
      Math.round((REVOLUTION_AXIS_CIRCLE_SEGMENTS * span) / (Math.PI * 2))
    );
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const phi = arc.from + (span * i) / segments;
      points.push(
        new Vector3(cx + r * Math.cos(phi), cy + r * Math.sin(phi), 0)
      );
    }
    return { points, visible: arc.visible };
  });
}

// Partial sweep of an axis-based REVOLUTION, shared by the POLYLINE (lathe
// surface) and POINT (circle line) branches. Returns a `{ phiStart, phiLength }`
// spread, or `{}` for the default full turn.
//
// Explicit user-set angles (edited on the plan-view axis node, and resolved
// per-axis by useAnnotationsV2 into `revolutionPhi`) win over the display-only
// 180° half-view: the vertical base map image is shown, so we keep only the
// half opposite the camera and let the image read as a section plane. In the
// VERTICAL base-map local frame the lathe is unrotated and LatheGeometry places
// φ ∈ (−π/2, π/2) on local +Z (the image-facing side): side 1 (camera in front)
// keeps the back half, side -1 the front one.
// An arc hosted by the axis's OWN plan (`revolutionAxisOnPlan`) has no image
// to cut along: the section plane is the axis's own vertical plane (diameter
// direction), whose camera side is tracked per axis
// (options.revolutionSectionByAxisId). The lathe is then built in the plan
// frame (rotateX(π/2)), where a plan angle ψ maps to φ = ψ + π/2 (see
// getRevolutionPhi with θ = 0), so the kept half [θ, θ + π] of
// getRevolutionAxisHalfViewTheta starts at φ = θ + π/2 — the same half the
// axis base circle shows thick.
// Quantities are untouched — the headless carve/qty path builds without this
// option (full lathe), and the analytic surface is always full-turn.
function getRevolutionPartialPhi(annotation, baseMap, options) {
  if (annotation.revolutionPhi) return annotation.revolutionPhi;
  // The half-view is a property of the revolution AXIS (halfViewIn3d,
  // resolved per arc by useAnnotationsV2): two axes posed on the same base
  // map may differ.
  if (!annotation.revolutionHalfView) return {};
  if (annotation.revolutionAxisOnPlan) {
    const axis = annotation._revolutionAxis;
    const side =
      options?.revolutionSectionByAxisId?.[
        annotation.shape3D?.axisAnnotationId
      ];
    if (!axis || !side) return {};
    return {
      phiStart: getRevolutionAxisHalfViewTheta(axis, side) + Math.PI / 2,
      phiLength: Math.PI,
    };
  }
  const sectionSide = options?.revolutionSection?.[annotation.baseMapId];
  if (sectionSide && baseMap.orientation === "VERTICAL") {
    return {
      phiStart: sectionSide === 1 ? Math.PI / 2 : -Math.PI / 2,
      phiLength: Math.PI,
    };
  }
  return {};
}

// Factor applied to back-faces (the interior of a cavity / CSG-carved dome) so
// the inner wall seen through an opening reads as "inside" instead of blending
// into the exterior. 1 = no darkening.
const INTERIOR_DARKEN_FACTOR = 0.5;

// Fixed inward contraction (per side, in real-world mm) applied to the
// footprint of the EXTRUDED thick elements (CM POLYLINE walls, STRIP bands
// with a height) when the "Réduire le crénelage des parements" setting is
// on, so a parement drawn flush against a wall no longer shares a coplanar
// face (kills the aliasing shimmer). Uniform on lateral faces AND end caps,
// symmetric about the element axis. An element without a height (flat band,
// sloped ribbon) has no lateral face to separate: it is never contracted,
// and the geometry stays at true drawn dimensions when the setting is off.
// 10 mm (not 5) because procedure-generated parement polylines can
// deviate up to ~8 mm from the true arc inside curved walls — the shrink must
// exceed that sampling error or the parement pokes through the wall face.
const ANTI_ALIASING_SHRINK_MM = 10;

// Never remove more than 85% of a band's half-width so a thin element still
// shrinks partially instead of collapsing / inverting.
const SHRINK_MIN_HALF_WIDTH_RATIO = 0.15;

// Setting gate (toggle + per-annotation exemption): isAntiAliasingShrinkEnabled.
const isShrinkEnabled = isAntiAliasingShrinkEnabled;

// Convert the mm setting to pixels for a given baseMap scale (0 when off, or
// when the element is not extruded: `height` is its extrusion height).
function getAntiAliasingShrinkPx(options, meterByPx, annotation, height) {
  return isShrinkEnabled(options, annotation) && height > 0 && meterByPx > 0
    ? ANTI_ALIASING_SHRINK_MM / 1000 / meterByPx
    : 0;
}

// Vertical counterpart of the footprint shrink: the extruded top face is
// lowered by this amount (real-world mm) so a wall whose top is flush with a
// slab / ceiling no longer shares a coplanar face either. Only the top moves —
// the bottom stays on its drawn level so the element keeps sitting on its
// support. Same setting gate as the lateral shrink.
const ANTI_ALIASING_SHRINK_TOP_MM = 5;

// Height (m) to extrude after removing the top shrink (0 change when off).
// Clamped like the lateral shrink so a very low element never collapses.
// Exported for the tools that pick a displayed (shrunk) top (Extruder).
export function getShrunkHeight(height, options, annotation) {
  if (!isShrinkEnabled(options, annotation) || !(height > 0)) return height;
  const shrinkM = ANTI_ALIASING_SHRINK_TOP_MM / 1000;
  return Math.max(height - shrinkM, height * SHRINK_MIN_HALF_WIDTH_RATIO);
}

// Strip the alpha suffix from #RRGGBBAA hex strings so THREE.Color accepts them.
function normalizeHex(hex) {
  if (typeof hex !== "string") return hex;
  if (hex.length === 9 && hex.startsWith("#")) return hex.slice(0, 7);
  if (hex.length === 5 && hex.startsWith("#")) return hex.slice(0, 4);
  return hex;
}

// Material of an annotation's solid. An annotation drawn with a legend style
// (`_legend`, see applyBusinessObjectLegend) gets the legend textures on top
// of the material of the current render mode.
export function makeMaterial(annotation, options) {
  return applyLegendPatternToMaterial(
    makeBaseMaterial(annotation, options),
    annotation?._legend
  );
}

function makeBaseMaterial(annotation, options) {
  // POLYLINE and STRIP are stroke-driven in the data model (no fill props);
  // POLYGON / RECTANGLE are fill-driven. Opacity must follow the matching
  // prop, otherwise stroke-driven types fall back to fillOpacity = undefined
  // and render fully opaque.
  const isStrokeDriven =
    annotation.type === "POLYLINE" || annotation.type === "STRIP";
  // color3D / opacity3D are 3D-only overrides carried by the template: they let
  // an annotation be drawn one way in 2D (e.g. bright translucent, easy to spot
  // on the plan) and rendered another way in 3D (e.g. solid grey). When unset we
  // fall back to the 2D color/opacity resolved above — no behavior change.
  const resolvedColor = annotation.color3D
    ? normalizeHex(annotation.color3D)
    : normalizeHex(
        isStrokeDriven
          ? annotation.strokeColor || annotation.fillColor || "#cccccc"
          : annotation.fillColor || annotation.strokeColor || "#cccccc"
      );
  // adjacent mesh cells get a slightly different shade of the parent's color so
  // they're distinguishable in 3D (keyed by label → same label → same color).
  const color = annotation.isMeshCell
    ? shadeMeshCellColor(resolvedColor, annotation.label)
    : resolvedColor;
  const rawOpacity =
    annotation.opacity3D ??
    (isStrokeDriven
      ? (annotation.strokeOpacity ?? 1)
      : (annotation.fillOpacity ?? 1));
  const opacity = options?.disableOpacity ? 1 : rawOpacity;
  const baseColor = new Color(color);
  // AQUARELLE: flat toon washes (desaturated color + 3-step gradient), no
  // emissive lift and no interior-darken hack — the ink edge lines added by
  // AnnotationsManager's finishing pass carry the 3D form.
  if (options?.aquarelleShading) {
    return createAquarelleMaterial({ color: baseColor, opacity });
  }
  // Realistic render modes (Réaliste / Photoréaliste): true PBR material, no
  // emissive lift and no back-face darkening hack — the environment lighting
  // + shadows convey the 3D form. Same material mapping as the photoreal
  // export, so the live view and the exported image stay consistent.
  if (options?.realisticShading) {
    // PHOTOREAL honors the template's material3d preset (textured PBR);
    // REALISTIC keeps the flat-color PBR material.
    if (options?.photorealShading && annotation.material3d) {
      return createMaterial3dMaterial({
        presetKey: annotation.material3d,
        color: baseColor,
        opacity,
        onMapsLoaded: options?.onAsyncLoaded,
      });
    }
    return createAnnotationPbrMaterial({
      color: baseColor,
      opacity,
      // PHOTOREAL respects opacity via alpha blending; REALISTIC keeps the
      // transmission recipe (see createAnnotationPbrMaterial).
      alphaBlend: options?.photorealShading,
    });
  }
  // MeshLambertMaterial (was MeshBasicMaterial): diffuse shading reacts to the
  // scene lights, so a sloped/ramped top face reads as a 3D surface (the mesh
  // already computes smooth vertex normals). Flat annotations stay uniformly
  // lit thanks to the hemisphere light from above.
  const mat = new MeshLambertMaterial({
    color: baseColor,
    // Self-illumination at a fraction of the surface's own color: lifts the
    // overall brightness (otherwise the lit result reads too dark) while
    // keeping the directional/hemisphere gradient that conveys the 3D form.
    emissive: baseColor.clone(),
    emissiveIntensity: 0.45,
    transparent: opacity < 1,
    opacity,
    // depthWrite stays true even when transparent: prevents the rotation
    // flicker caused by unstable z-sorting between overlapping translucent
    // surfaces (Sol vs walls). Trade-off: a transparent surface in front
    // partially occludes a transparent surface behind it, instead of blending
    // through, but the rendering is stable when the camera moves.
    depthWrite: true,
  });

  // Darken back-faces: for a DoubleSide shell, the interior wall seen through an
  // opening is back-facing, so it comes out darker and reveals the cavity. The
  // emissive is already baked into gl_FragColor at this point, so multiplying
  // the final color also dims the emissive lift. Applies to the CSG-carved mesh
  // too (same material reference survives the geometry swap) and to clones
  // (revolution / extruded profile both call material.clone(), which preserves
  // onBeforeCompile + customProgramCacheKey).
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `if ( ! gl_FrontFacing ) { gl_FragColor.rgb *= ${INTERIOR_DARKEN_FACTOR.toFixed(
        3
      )}; }\n#include <dithering_fragment>`
    );
  };
  // Stable cache key so three compiles a program distinct from the unmodified
  // Lambert shader (and shares it across all our annotation materials).
  mat.customProgramCacheKey = () => "annotationInteriorDarken";

  return mat;
}

function pointsToLocal(points, baseMap) {
  return points.map((p) => ({
    ...pixelToWorld(p, baseMap),
    // Point id: the inner lines address their vertices by id
    // (partitionPolygonByInnerGraph).
    ...(p.id ? { id: p.id } : {}),
    type: p.type,
    offsetBottom: p.offsetBottom ?? 0,
    offsetTop: p.offsetTop ?? 0,
    // Break point (« point de rupture »): explicit edge + face split in 3D
    // (getBreakSegmentLabels).
    ...(p.isBreak ? { isBreak: true } : {}),
  }));
}

// Footprint of a RECTANGLE annotation in base map pixels: the 4 corners of
// its bbox, turned by its `rotation` around the bbox centre (same rotation as
// the 2D node — pointsToLocal then mirrors y, so no sign to flip here).
function rectangleToCorners(annotation) {
  return getRectangleCorners(annotation) ?? [];
}

// Lift the white fold lines just above the surface to avoid z-fighting.
const STRIP_FOLD_LINE_LIFT = 0.004;

// True when a STRIP carries per-point elevation (offsetTop, or the offsetBottom
// of a band drawn in 3D over points at different altitudes). Only then do we
// take the sloped-nappe path; flat strips (all offsets = 0) keep the existing
// polygon-clipping footprint path unchanged.
function stripHasElevation(annotation) {
  return (annotation.points || []).some((p) => getStripStationZ(p) !== 0);
}

// Build a sloped single-surface ("nappe sans épaisseur") STRIP from per-point
// offsetTop, as a quad-strip ribbon along the centerline (bypassing polygon-
// clipping so the elevation survives and each station yields a real transverse
// edge → clean horizontal↔slope junctions). Handles closed strips as a wrapping
// loop ribbon. Returns null when no ribbon can be built (caller falls back).
function buildSlopedStripGroup(annotation, baseMap, material, verticalLift) {
  const ribbons = getSlopedStripRibbons(annotation);
  if (!ribbons.length) return null;

  const distance = getStripDistancePx(annotation, baseMap.meterByPx);

  const group = new Group();
  const foldSegments = [];
  // A sloped strip is a SURFACE (no volume): both faces must read with the SAME
  // color, so drop the back-face darkening that makeMaterial bakes in for closed
  // shells (gl_FrontFacing). A distinct cache key forces three to compile this
  // un-darkened program separately from the shared annotation material.
  const surfaceMaterial = material.clone();
  surfaceMaterial.side = DoubleSide;
  surfaceMaterial.onBeforeCompile = () => {};
  surfaceMaterial.customProgramCacheKey = () =>
    "annotationStripSurfaceNoDarken";
  surfaceMaterial.needsUpdate = true;
  ribbons.forEach(({ points, closeLine }) => {
    const built = buildSlopedStripMesh({
      points,
      distance,
      baseMap,
      verticalLift,
      closeLine,
    });
    if (!built) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(built.positions, 3)
    );
    geometry.setIndex(Array.from(built.indices));
    geometry.computeVertexNormals();
    const solidMesh = new Mesh(geometry, surfaceMaterial);
    // Tag the solid so the CSG / subtraction pipeline can locate it.
    solidMesh.userData = { role: "SOLID" };
    group.add(solidMesh);
    if (built.transverseSegments?.length) {
      foldSegments.push(...built.transverseSegments);
    }
  });

  if (group.children.length === 0) return null;

  // White transverse lines marking the horizontal↔slope junctions.
  if (foldSegments.length > 0) {
    const lifted = [];
    for (let i = 0; i < foldSegments.length; i += 3) {
      lifted.push(
        foldSegments[i],
        foldSegments[i + 1],
        foldSegments[i + 2] + STRIP_FOLD_LINE_LIFT
      );
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(lifted, 3));
    group.add(
      new LineSegments(
        g,
        new LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
        })
      )
    );
  }

  return group;
}

// Drop the points coincident with their predecessor (same x / y).
function dropCoincidentPoints(points) {
  return (points || []).filter((p, i) => {
    if (i === 0) return true;
    const prev = points[i - 1];
    return Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-9;
  });
}

// "Affichage 3D" main line of a STRIP linked to a SOLO business object
// (annotation._view3d.bottomEdge, see businessObjects/utils/templateView3d):
// fat lines along the DRAWN line of the band — the line its length quantity
// is measured on —, split at the hidden segments like the band itself. z =
// the base of an extruded band, the station altitude of a flat / sloped one
// (lifted a hair above the ribbon it lies on).
function buildStripMainLines(
  annotation,
  baseMap,
  height,
  material,
  verticalLift,
  options
) {
  const { effectiveCloseLine, effectivePoints, chunks } =
    getStripChunks(annotation);
  const paths =
    effectiveCloseLine && effectivePoints.length >= 3
      ? [{ points: effectivePoints, closed: true }]
      : chunks.map((points) => ({ points, closed: false }));
  const runs = paths.map(({ points, closed }) => ({
    points: pointsToLocal(
      expandRingWithOffsetsAndHiddenMap(points, ARC_SAMPLES, [], closed).points,
      baseMap
    ),
    closed,
  }));
  const isExtruded = height > 0;
  return buildView3dRunEdges(runs, {
    levels: ["bottom"],
    zOf: {
      bottom: (p) =>
        isExtruded
          ? verticalLift + (p.offsetBottom ?? 0)
          : verticalLift + getStripStationZ(p) + STRIP_FOLD_LINE_LIFT,
    },
    color: material.color.getHex(),
    resolution: options?.resolution,
  });
}

// Extrude a CM-width STRIP as a wall: convert the stored band edge to its
// centerline (same offset geometry as the "Basculer ligne ↔ bande" tool:
// centerline = offset(edge, orientation * W/2)) and reuse extrudeWallPolygon,
// so the strip gets the same optional anti-aliasing shrink as CM polylines.
// Arcs are tessellated BEFORE offsetting (the offset output carries no arc
// type), with the same sample count as the 2D footprint so both stay in sync.
function extrudeStripAsWall(
  annotation,
  baseMap,
  height,
  material,
  verticalLift,
  options
) {
  const distance = getStripDistancePx(annotation, baseMap.meterByPx); // signed px
  const { effectiveCloseLine, effectivePoints, chunks } =
    getStripChunks(annotation);

  // Closed ring → closed centerline → hollow ring wall. Mirrors the 2D closed
  // band (which also ignores hiddenSegmentsIdx).
  if (effectiveCloseLine && effectivePoints.length >= 3) {
    const arcPts = expandArcsInPath(effectivePoints, ARC_SAMPLES, true);
    const offsetRing = offsetPolygon(arcPts, distance / 2);
    if (!offsetRing || offsetRing.length < 3) return null;
    // per-point elevations (sloped top / base) follow the edge points onto
    // the centerline, as on an open strip below
    const centerline = carryRingElevations(arcPts, offsetRing, distance / 2);
    // _view3d: the main line of a strip is drawn by the STRIP case itself
    return extrudeWallPolygon(
      { ...annotation, points: centerline, closeLine: true, _view3d: null },
      baseMap,
      height,
      material,
      verticalLift,
      options
    );
  }

  // Open strip: one wall per visible chunk (split at hiddenSegmentsIdx), like
  // the 2D footprint path.
  const group = new Group();
  chunks.forEach((chunk) => {
    // Coincident consecutive points are dropped first: offsetPolyline skips
    // zero-length segments, which would break the 1:1 edge → centerline index
    // mapping the per-point offsets rely on below.
    const arcPts = dropCoincidentPoints(
      expandArcsInPath(chunk, ARC_SAMPLES, false)
    );
    const offsetPts = offsetPolyline(arcPts, distance / 2);
    if (!offsetPts || offsetPts.length < 2) return;
    // Each centerline point is the station of the edge point at the same
    // index: carry its per-point elevation (offsetBottom / offsetTop) and break
    // flag over, so a wall with sloped top / base renders as a wall (same
    // convention as a CM polyline wall).
    const centerline =
      offsetPts.length === arcPts.length
        ? offsetPts.map((p, i) => ({
            ...p,
            offsetBottom: arcPts[i].offsetBottom ?? 0,
            offsetTop: arcPts[i].offsetTop ?? 0,
            ...(arcPts[i].isBreak ? { isBreak: true } : {}),
          }))
        : offsetPts;
    const wall = extrudeWallPolygon(
      { ...annotation, points: centerline, closeLine: false, _view3d: null },
      baseMap,
      height,
      material,
      verticalLift,
      options
    );
    if (wall) group.add(wall);
  });
  return group.children.length > 0 ? group : null;
}

// Uniformly inset a resolved strip polygon by `shrinkPx` on every edge: outer
// ring inward, holes outward (offsetPolygon is winding-normalized, so the
// signs are absolute), which contracts lateral faces and end caps alike.
// Falls back to the original ring when the inset degenerates (tiny polygon):
// better a coplanar face than a missing volume.
function insetStripPolygon(poly, shrinkPx) {
  const outer = offsetPolygon(poly.points, -shrinkPx);
  const points = outer && outer.length >= 3 ? outer : poly.points;
  const cuts = (poly.cuts || []).map((cut) => {
    if ((cut?.points?.length ?? 0) < 3) return cut;
    const grown = offsetPolygon(cut.points, shrinkPx);
    return grown && grown.length >= 3 ? { ...cut, points: grown } : cut;
  });
  return { ...poly, points, cuts };
}

// Resolve a STRIP annotation into closed polygons and extrude each one.
// Mirrors what NodeStripStatic does in 2D so the 3D matches the visible 2D
// footprint (closeLine, hiddenSegmentsIdx, cuts). CM-width strips with a
// height take the wall path instead (extrudeStripAsWall) so they get the same
// anti-aliasing shrink as CM polylines — except when the strip carries cuts
// (openings), which extrudeWallPolygon can't represent (those go through the
// footprint path, which applies the same shrink via insetStripPolygon).
function extrudeStripPolygons(
  annotation,
  baseMap,
  height,
  material,
  verticalLift,
  options
) {
  // Sloped single-surface strip ("nappe") when points carry offsetTop AND the
  // strip has no height; otherwise fall through to the flat footprint path
  // (zero behavior change for flat strips). A strip WITH a height is a volume:
  // it takes the wall path below, where offsetTop raises the top of the wall
  // instead of tilting a zero-thickness ribbon.
  if (!(height > 0) && stripHasElevation(annotation)) {
    const sloped = buildSlopedStripGroup(
      annotation,
      baseMap,
      material,
      verticalLift
    );
    if (sloped) return sloped;
  }

  const hasRealCuts = (annotation.cuts || []).some(
    (c) => (c?.points?.length ?? 0) >= 3
  );
  if (
    height > 0 &&
    !hasRealCuts &&
    annotation.strokeWidthUnit === "CM" &&
    Number(annotation.strokeWidth) > 0 &&
    baseMap.meterByPx > 0
  ) {
    const wall = extrudeStripAsWall(
      annotation,
      baseMap,
      height,
      material,
      verticalLift,
      options
    );
    if (wall) return wall;
    // null → fall through to the footprint path (safety)
  }

  const polys = getStripePolygons(annotation, baseMap.meterByPx, true);
  if (!polys || polys.length === 0) return null;

  // Same anti-aliasing shrink as the wall path, applied to the resolved
  // footprint: uniform inset on every edge (lateral faces AND end caps),
  // clamped by the band width so a thin band never collapses.
  const shrinkPx = getAntiAliasingShrinkPx(
    options,
    baseMap.meterByPx,
    annotation,
    height
  );
  const distancePx = Math.abs(
    getStripDistancePx(annotation, baseMap.meterByPx)
  );
  const effShrink =
    distancePx > 0
      ? Math.min(shrinkPx, distancePx * (0.5 - SHRINK_MIN_HALF_WIDTH_RATIO / 2))
      : shrinkPx;
  const shaped =
    effShrink > 0 ? polys.map((p) => insetStripPolygon(p, effShrink)) : polys;
  const effHeight = getShrunkHeight(height, options, annotation);

  const group = new Group();
  shaped.forEach((poly) => {
    const pts = pointsToLocal(poly.points || [], baseMap);
    const cuts = (poly.cuts || [])
      .map((cut) => pointsToLocal(cut.points || [], baseMap))
      .filter((c) => c.length >= 3);
    const sub = extrudeClosedShape(
      pts,
      effHeight,
      material,
      cuts,
      verticalLift,
      [],
      { wallEdges: true }
    );
    if (sub) group.add(sub);
  });
  if (group.children.length === 0) return null;
  return group;
}

// A CLOSED wall with per-point elevations (sloped top / base — a wall fitted
// under a ridge of a level plane) cannot go through the flat hollow-ring
// extrusion of the closed walls. It is built as the OPEN wall returning to
// its start instead: the ring is opened in the middle of its longest segment,
// so the two ends meet flush on a straight run (coplanar end faces, not
// built) and every corner keeps its mitre.
function hasPointElevation(points) {
  return points.some(
    (p) => (p?.offsetBottom ?? 0) !== 0 || (p?.offsetTop ?? 0) !== 0
  );
}

function openRingAtSeam(points) {
  let ring = points;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) {
    ring = ring.slice(0, -1);
  }
  const count = ring.length;
  if (count < 3) return null;
  let seamIdx = 0;
  let longest = -1;
  for (let i = 0; i < count; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % count];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length > longest) {
      longest = length;
      seamIdx = i;
    }
  }
  const a = ring[seamIdx];
  const b = ring[(seamIdx + 1) % count];
  const seam = {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    offsetBottom: ((a.offsetBottom ?? 0) + (b.offsetBottom ?? 0)) / 2,
    offsetTop: ((a.offsetTop ?? 0) + (b.offsetTop ?? 0)) / 2,
  };
  const opened = [seam];
  for (let k = 1; k <= count; k++) opened.push(ring[(seamIdx + k) % count]);
  opened.push({ ...seam });
  return opened;
}

// Build the rectangular footprint of a single wall polyline (CM stroke
// width) using the same offset algorithm as the 2D "Contour" action
// (wallToRectRing in useWallBoundaries), then extrude it. Arcs in the
// polyline are first expanded into straight samples so the offset stays
// well-defined.
function extrudeWallPolygon(
  annotation,
  baseMap,
  height,
  material,
  verticalLift,
  options
) {
  const pts = (annotation.points || []).map((p) => ({
    x: p.x,
    y: p.y,
    type: p.type,
    offsetBottom: p.offsetBottom ?? 0,
    offsetTop: p.offsetTop ?? 0,
    ...(p.isBreak ? { isBreak: true } : {}),
  }));
  if (pts.length < 2) return null;

  const expanded = expandArcsInPath(
    pts,
    getGuideArcSamples(),
    !!annotation.closeLine
  );
  const filtered = [expanded[0]];
  for (let i = 1; i < expanded.length; i++) {
    const prev = filtered[filtered.length - 1];
    if (
      Math.abs(expanded[i].x - prev.x) > 0.1 ||
      Math.abs(expanded[i].y - prev.y) > 0.1
    ) {
      filtered.push(expanded[i]);
    }
  }
  if (filtered.length < 2) return null;

  const strokeWidthCm = annotation.strokeWidth ?? 10;
  const meterByPx = baseMap.meterByPx;
  if (!meterByPx || meterByPx <= 0) return null;
  const thicknessPx = strokeWidthCm / (meterByPx * 100);
  const halfWidth = thicknessPx / 2;

  // Contract the footprint inward so a parement flush against a wall no longer
  // shares a coplanar face (z-fighting / aliasing): pull each side in by
  // `shrinkPx` (half-width reduction, symmetric about the centerline) and, for
  // open polylines, trim the two end caps inward by the same amount. Clamped
  // so a thin wall still shrinks partially but never collapses / inverts.
  const shrinkPx = getAntiAliasingShrinkPx(
    options,
    meterByPx,
    annotation,
    height
  );
  const effHalfWidth = Math.max(
    halfWidth - shrinkPx,
    halfWidth * SHRINK_MIN_HALF_WIDTH_RATIO
  );
  const applyShrink = shrinkPx > 0;
  // « U inversé »: the two side faces + the top face only (no bottom face,
  // no end faces) — an open sheet swept along the line.
  const invertedU = isInvertedUWall(annotation);
  // Same idea vertically: lower the top face by a few mm (bottom unchanged).
  const effHeight = getShrunkHeight(height, options, annotation);

  // "Affichage 3D" of a SOLO business object link (annotation._view3d, see
  // businessObjects/utils/templateView3d): the top / bottom edges of a thick
  // wall are drawn along its AXIS (the drawn line, the one its length
  // quantity is measured on), not around its footprint — the solid builder
  // only gets the `surface` flag.
  const view3d = annotation._view3d ?? null;
  const axisLevels = getWallEdgeLevels(view3d);
  const solidView3d = view3d ? { surface: view3d.surface !== false } : null;
  const withAxisLines = (axisPoints, closed, solid) => {
    if (axisLevels.length === 0) return solid;
    const lines = buildView3dRunEdges(
      [{ points: pointsToLocal(axisPoints, baseMap), closed }],
      {
        levels: axisLevels,
        zOf: {
          top: (p) => verticalLift + effHeight + (p.offsetTop ?? 0),
          bottom: (p) => verticalLift + (p.offsetBottom ?? 0),
        },
        color: material.color.getHex(),
        resolution: options?.resolution,
      }
    );
    if (lines.length === 0) return solid;
    const object = solid ?? new Group();
    object.add(...lines);
    return object;
  };

  // Closed centerline → hollow ring (outer contour + inner contour as a hole),
  // so the wall renders as a closed loop instead of a U. Per-vertex offsets are
  // not propagated here: the inset/outset rings have a different vertex count
  // than the centerline, so there is no straightforward 1:1 mapping yet.
  const isClosedRing = annotation.closeLine && filtered.length >= 3;
  // sloped closed wall: opened at a seam, built by the open path below
  const seamedPts =
    isClosedRing && hasPointElevation(filtered)
      ? openRingAtSeam(filtered)
      : null;

  if (isClosedRing && !seamedPts) {
    const rings = wallToHollowRings(filtered, effHalfWidth);
    if (!rings) return null;
    const outerLocal = pointsToLocal(rings.outer, baseMap);
    const innerLocal = pointsToLocal(rings.inner, baseMap);
    // the closed solid carries no per-vertex offsets: neither does its axis
    return withAxisLines(
      filtered.map((p) => ({ x: p.x, y: p.y })),
      true,
      extrudeClosedShape(
        outerLocal,
        effHeight,
        material,
        [innerLocal],
        verticalLift,
        [],
        {
          wallEdges: true,
          openBottom: invertedU,
          view3d: solidView3d,
          resolution: options?.resolution,
        }
      )
    );
  }

  // Open polyline: trim the two end caps inward as well so the contraction is
  // uniform on all sides. Length is preserved (and per-vertex offsets copied),
  // so the srcIdx → offsetBottom/offsetTop mapping below still holds.
  // (the two ends of a seamed ring meet: never trimmed)
  const wallPts =
    seamedPts ??
    (applyShrink ? shrinkPolylineEnds(filtered, shrinkPx) : filtered);

  const ring = wallToRectRing(wallPts, effHalfWidth);
  if (!ring || ring.length < 4) return null;

  // ring layout (closing duplicate removed): [left[0..n-1], right[n-1..0]].
  // Each ring corner maps back to one source point in `wallPts`, so the
  // per-source offsetBottom / offsetTop carry over to the rectangular
  // footprint without introducing interpolation. Synthetic arc samples that
  // expandArcsInPath produces have no offsets — they fall back to 0.
  const n = wallPts.length;
  const open = ring.slice(0, -1);
  const ringPoints = open.map(([x, y], i) => {
    const srcIdx = i < n ? i : 2 * n - 1 - i;
    const src = wallPts[srcIdx] || {};
    // A break point of the centerline breaks BOTH facings: its two footprint
    // corners carry the flag (the ends of the line separate nothing).
    const isBreak = !!src.isBreak && srcIdx > 0 && srcIdx < n - 1;
    return {
      x,
      y,
      offsetBottom: src.offsetBottom ?? 0,
      offsetTop: src.offsetTop ?? 0,
      ...(isBreak ? { isBreak: true } : {}),
    };
  });
  const local = pointsToLocal(ringPoints, baseMap);
  // Top / bottom faces: one quad per segment of the line (left[i],
  // left[i + 1], right[i + 1], right[i]), so a sloped top folds on the joint
  // between two segments, not across it.
  const capQuads =
    open.length === 2 * n
      ? Array.from({ length: n - 1 }, (_, i) => [
          i,
          i + 1,
          2 * n - 2 - i,
          2 * n - 1 - i,
        ])
      : null;
  return withAxisLines(
    filtered,
    Boolean(seamedPts),
    extrudeClosedShape(
      local,
      effHeight,
      material,
      undefined,
      verticalLift,
      [],
      {
        wallEdges: true,
        capQuads,
        // Break points: edge + face split on both facings.
        prismSides: true,
        // « U inversé »: the two end faces of the footprint (ring segments
        // left[n-1] → right[n-1] and right[0] → left[0]) are not built.
        // Same two end faces on a seamed ring: they face each other.
        ...(invertedU
          ? { openBottom: true, hiddenSegmentsIdx: [n - 1, 2 * n - 1] }
          : seamedPts
            ? { hiddenSegmentsIdx: [n - 1, 2 * n - 1] }
            : {}),
        view3d: solidView3d,
        resolution: options?.resolution,
      }
    )
  );
}

export default function createAnnotationObject3D(annotation, baseMap, options) {
  if (!annotation || !baseMap) return null;

  // Strip auto-generated "sliding" refs from the outer contour (and remap
  // hiddenSegmentsIdx), then strip them from cuts / innerPoints inline. The
  // 3D mesh always operates on the underlying raw geometry — sliding refs
  // are decorations re-derived at commit time and must not feed into mesh
  // construction (this also keeps sub-mode mesh modifications stable when
  // adjacent segments carry sliding points).
  const stripped = stripSlidingFromAnnotation(annotation);
  const filterSliding = (refs) => (refs || []).filter((r) => !r?.isSliding);
  annotation = {
    ...annotation,
    points: stripped.points,
    hiddenSegmentsIdx: stripped.hiddenSegmentsIdx,
    cuts: (annotation.cuts || []).map((cut) => ({
      ...cut,
      points: filterSliding(cut?.points),
    })),
    innerPoints: filterSliding(annotation.innerPoints),
  };

  const shape3DKey = getShape3DKey(annotation.shape3D);
  // REVOLUTION is a dynamic shape (it references a REVOLUTION_AXIS
  // annotation), so it never appears in the static SHAPE_3D_CONFIG registry —
  // exempt it from the check.
  if (shape3DKey !== null && shape3DKey !== "REVOLUTION") {
    const known = getShape3DOptionsForType(annotation.type).some(
      (o) => o.key === shape3DKey
    );
    if (!known) {
      console.warn(
        `[createAnnotationObject3D] Unknown shape3D.key="${shape3DKey}" for type="${annotation.type}", falling back to default`
      );
    }
  }

  const height = Number(annotation.height) || 0;
  // Vertical lift in basemap-local Z (perpendicular to the basemap plane).
  // The basemap's lay-flat rotation now sits on the parent group, so local Z
  // becomes world Y once the group transform applies. The floor's own world
  // height is owned by the group's position, so verticalLift is purely the
  // per-annotation offsetZ (plus the template "Delta offset 3D" on POLYGON
  // while the anti-aliasing toggle is on).
  const verticalLift = getAnnotationVerticalLift(annotation, options);
  const material = makeMaterial(annotation, options);

  let object = null;
  // An offset zone (Features/offsetZones) is a POLYGON drawn as its
  // frontiers only.
  switch (annotation.isOffsetZone ? "OFFSET_ZONE" : annotation.type) {
    case "OFFSET_ZONE": {
      object = buildOffsetZoneObject3D({
        annotation,
        baseMap,
        resolution: options?.resolution, // Vector2 from AnnotationsManager
      });
      break;
    }
    case "POLYGON": {
      // isMesh3d: the solid is the stored face mesh — annotation.points only
      // holds its plan projection (2D display), never the 3D geometry.
      if (annotation.isMesh3d && annotation.mesh3d?.faces?.length) {
        object = buildMesh3dAnnotationObject(
          annotation,
          baseMap,
          material,
          options
        );
        break;
      }
      const pts = pointsToLocal(annotation.points || [], baseMap);
      // Cut rings with their hidden segments (kept aligned by the filter).
      const cutRings = (annotation.cuts || [])
        .map((cut) => ({
          points: pointsToLocal(cut.points || [], baseMap),
          hiddenSegmentsIdx: cut.hiddenSegmentsIdx || [],
        }))
        .filter((c) => c.points.length >= 3);
      const cuts = cutRings.map((c) => c.points);
      const innerPts = pointsToLocal(annotation.innerPoints || [], baseMap);
      // profileLines and isoHeightLines COEXIST: when profiles exist the
      // shell build (triangulateAnnotationGeometry) merges the iso chords as
      // constant-height constraint lines. Only guideLines (stairs / ramps)
      // are exclusive with them.
      const hasProfileLines = !!annotation.profileLines?.some(
        (l) => l?.points?.length >= 2
      );
      const hasIsoHeightLines = !!annotation.isoHeightLines?.some(
        (l) => l?.points?.length >= 2
      );
      // Stairs guideLine: stepped treads + risers surface instead of the
      // continuous ramp nappe. annotation.height is ignored (surface-only,
      // like the ramp). On a degenerate layout, fall through to the flat
      // extrusion below.
      if (
        !hasProfileLines &&
        !hasIsoHeightLines &&
        annotation.guideLines?.some(isStairsGuideLine)
      ) {
        const stairs = buildStairsFromGuideLine({
          annotation,
          baseMap,
          material,
          verticalLift,
        });
        if (stairs) {
          object = stairs;
          break;
        }
      }
      const hasGuideLineRamp =
        !hasProfileLines &&
        !hasIsoHeightLines &&
        !!annotation.guideLines?.some(
          (g) => !g?.isStairs && g?.points?.length >= 2
        );
      // A ramp/nappe POLYGON is a sloped SURFACE (no volume): both faces must
      // read with the SAME color, so drop the back-face darkening that
      // makeMaterial bakes in for closed shells (gl_FrontFacing). Mirrors
      // buildSlopedStripGroup. A distinct cache key forces three to compile
      // this un-darkened program separately from the shared material.
      let polyMaterial = material;
      if (
        (hasGuideLineRamp || hasIsoHeightLines || hasProfileLines) &&
        (!height || height <= 0)
      ) {
        polyMaterial = material.clone();
        polyMaterial.side = DoubleSide;
        polyMaterial.onBeforeCompile = () => {};
        polyMaterial.customProgramCacheKey = () =>
          "annotationPolygonSurfaceNoDarken";
        polyMaterial.needsUpdate = true;
      }
      // isoHeightLines chords in basemap-local units for the exact
      // planar-strip partition (heights stay in meters).
      const isoHeightChords = hasIsoHeightLines
        ? (annotation.isoHeightLines || [])
            .filter((l) => l?.points?.length >= 2)
            .map((l) => ({
              polyline: pointsToLocal(l.points, baseMap),
              height: Number(l?.height) || 0,
            }))
            .filter((c) => c.polyline.length >= 2)
        : [];
      // Shell profiles in basemap-local units (per-vertex heights stay in
      // meters — pointsToLocal drops extra fields, so re-attach by index).
      const shellProfiles = hasProfileLines
        ? (annotation.profileLines || [])
            .filter((l) => l?.points?.length >= 2)
            .map((l) => ({
              polyline: pointsToLocal(l.points, baseMap).map((q, i) => ({
                ...q,
                height: Number(l.points[i]?.height) || 0,
              })),
            }))
            .filter((c) => c.polyline.length >= 2)
        : [];
      // Height cuts: the faces of the polygon in basemap-local units, each
      // at its own level (delta in meters). Only when a face actually steps.
      const heightFaces = annotation.heightFaces?.some((f) => f.delta !== 0)
        ? annotation.heightFaces.map((f) => ({
            points: pointsToLocal(f.points, baseMap),
            holes: (f.holes || []).map((hole) => pointsToLocal(hole, baseMap)),
            delta: f.delta,
            side: f.side,
          }))
        : null;
      object = extrudeClosedShape(
        pts,
        height,
        polyMaterial,
        cuts,
        verticalLift,
        innerPts,
        {
          heightFaces,
          gridEdgeThresholdDeg: options?.gridEdgeThresholdDeg,
          view3d: annotation._view3d,
          resolution: options?.resolution,
          isoLines: hasGuideLineRamp,
          isoHeightChords,
          // Inner lines: the top face folds on them (faces of a roof...).
          innerEdges: getInnerLineEdges(annotation),
          // Inner zones moved as blocks (delta in meters), in basemap-local
          // units. Only when a zone actually steps.
          innerZones: annotation.innerLineZones?.some((z) => z.delta !== 0)
            ? annotation.innerLineZones.map((z) => ({
                points: pointsToLocal(z.points, baseMap),
                holes: (z.holes || []).map((hole) =>
                  pointsToLocal(hole, baseMap)
                ),
                delta: z.delta,
                side: z.side,
              }))
            : null,
          // Prism sides of a POLYGON with a height: no side face on a hidden
          // segment, an edge and a face split at every break point.
          prismSides: true,
          hiddenSegmentsIdx: annotation.hiddenSegmentsIdx || [],
          cutsHiddenSegmentsIdx: cutRings.map((c) => c.hiddenSegmentsIdx),
          // « Fosse »: no top face.
          openTop: isOpenTopPrism(annotation),
          ...(shellProfiles.length
            ? {
                shell: {
                  mode: getEffectiveShellMode(annotation),
                  profiles: shellProfiles,
                },
              }
            : {}),
        }
      );
      break;
    }
    case "RECTANGLE": {
      if (!annotation.bbox) break;
      const pts = pointsToLocal(rectangleToCorners(annotation), baseMap);
      object = extrudeClosedShape(
        pts,
        height,
        material,
        undefined,
        verticalLift,
        [],
        {
          gridEdgeThresholdDeg: options?.gridEdgeThresholdDeg,
          view3d: annotation._view3d,
          resolution: options?.resolution,
        }
      );
      break;
    }
    case "POLYLINE": {
      if (shape3DKey === "REVOLUTION") {
        // Axis-based revolution: revolve the arc around the vertical axis
        // synthesized by useAnnotationsV2 from the base map's
        // REVOLUTION_AXIS_PLACEMENT (`revolutionAxisPoints`). No centerLocal is
        // needed — the base map was posed so its plane CONTAINS the axis, which
        // is exactly the builder's z = 0 default. When no placement exists, the
        // axis stays unresolved and we fall through to the default polyline wall
        // so the arc still renders.
        // Arc hosted by the axis's OWN plan (`revolutionAxisOnPlan`, drawn in
        // 3D above it): the lathe revolves around the plan normal through the
        // axis centre, heights from the points' altitudes (builder `onPlan`).
        const axisPx = annotation.revolutionAxisPoints || [];
        if (axisPx.length >= 2) {
          const onPlan = Boolean(annotation.revolutionAxisOnPlan);
          const arcPts = pointsToLocal(annotation.points || [], baseMap);
          const axisPts = pointsToLocal(axisPx, baseMap);
          // Partial revolution range, resolved from the AXIS.
          const partialPhi = getRevolutionPartialPhi(
            annotation,
            baseMap,
            options
          );
          object = buildRevolutionMesh({
            arcPoints: arcPts,
            axisPoints: axisPts,
            centerLocal:
              onPlan && annotation.revolutionAxisCenter
                ? pixelToWorld(annotation.revolutionAxisCenter, baseMap)
                : null,
            onPlan,
            verticalLift,
            orientation: baseMap.orientation,
            material,
            hiddenSegmentsIdx: annotation.hiddenSegmentsIdx || [],
            ...partialPhi,
            resolution: options?.resolution,
            sectionFill: options?.revolutionSectionFill,
            // Watertight volume (closed toward the axis) instead of the
            // open lathe shell — see shape3DConfig.isRevolutionSolid.
            solid: annotation.shape3D?.solid === true,
            gridEdgeThresholdDeg: options?.gridEdgeThresholdDeg,
          });
          // Display-only half-view (not the annotation's own partial
          // revolution): the real surface is the full turn — the displayed
          // fraction of it lets the face selection scale its area back
          // (resolveSurfaceFaceParts).
          if (object && partialPhi.phiLength && !annotation.revolutionPhi) {
            const turn = partialPhi.phiLength / (2 * Math.PI);
            object.traverse((child) => {
              if (child.userData?.role === "SOLID") {
                child.userData.isRevolutionHalfView = true;
                child.userData.revolutionHalfViewTurn = turn;
              }
            });
          }
          if (object) break;
        }
      }
      // "Extrusion" (inline profile): a POLYLINE carrying profileLines sweeps
      // its own cross-section along the whole chain — the simple default
      // mechanism (no separate profile baseMap). Registration against the
      // crossed guide segment comes from getInlineExtrusionSetup (WYSIWYG
      // with the Élévation section editor).
      if (annotation.profileLines?.some((l) => l?.points?.length >= 2)) {
        const line = annotation.profileLines.find(
          (l) => l?.points?.length >= 2
        );
        // "Extrusion plate" segments, on the arc-expanded chain both sweeps
        // below run on (same sampling → same indices as the hidden map).
        const flatSegmentsIdx = translateSegmentsIdxToExpandedPath(
          annotation.points || [],
          getGuideArcSamples(),
          annotation.isFlatExtrusionSegmentsIdx || [],
          !!annotation.closeLine
        );
        // A guide that climbs (vertex offsets, e.g. a sweep along a line
        // drawn in 3D) is swept as a true 3D chain: the vertical runs have
        // no plan length and the plan-only sweep below would drop them and
        // flatten the section. Falls through when degenerate.
        // A sweep « in place » (sweepSources, profile kept where it was
        // drawn — no sourceAnnotationId) also takes the 3D sweep on a flat
        // guide when its profile plane is skewed to the guide: the plan
        // sweep below would straighten it into a perpendicular section.
        const keepProfilePlane =
          Boolean(annotation.sweepSources) && !line.sourceAnnotationId;
        const isClimbingGuide = hasVerticalGuideOffsets(annotation.points);
        if (isClimbingGuide || keepProfilePlane) {
          const { points: pts3d, hiddenSegmentsIdx: hidden3d } =
            expandRingWithOffsetsAndHiddenMap(
              annotation.points || [],
              getGuideArcSamples(),
              annotation.hiddenSegmentsIdx || [],
              !!annotation.closeLine
            );
          const guide3d = pointsToLocal(pts3d, baseMap).map((q) => ({
            x: q.x,
            y: q.y,
            z: verticalLift + (q.offsetBottom ?? 0),
          }));
          // Profile in basemap-local units, heights (m) re-attached by
          // index, vertical S-C-S arcs expanded in the SECTION plane
          // (signed abscissa × height — same curve as the Élévation editor).
          const profile3d = expandProfileSectionArcs(
            pointsToLocal(line.points, baseMap).map((q, i) => ({
              ...q,
              height: Number(line.points[i]?.height) || 0,
            }))
          ).map((q) => ({
            x: q.x,
            y: q.y,
            z: verticalLift + q.height,
          }));
          if (
            isClimbingGuide ||
            isSkewedSweepProfile({
              guidePoints: guide3d,
              profilePoints: profile3d,
              hidden: new Set(hidden3d ?? []),
              closeLine: !!annotation.closeLine,
            })
          ) {
            object = buildInlineExtrusion3dMesh({
              guidePointsLocal3d: guide3d,
              profilePointsLocal3d: profile3d,
              material,
              hiddenSegmentsIdx: hidden3d,
              flatSegmentsIdx,
              closeLine: !!annotation.closeLine,
              keepProfilePlane,
              gridEdgeThresholdDeg: options?.gridEdgeThresholdDeg,
            });
            if (object) break;
          }
        }
        const { points: expandedPts, hiddenSegmentsIdx: expandedHidden } =
          expandArcsInPathWithHiddenMap(
            annotation.points || [],
            getGuideArcSamples(),
            annotation.hiddenSegmentsIdx || [],
            !!annotation.closeLine
          );
        const guideLocal = pointsToLocal(expandedPts, baseMap);
        // Profile in basemap-local units, heights (m) re-attached by index,
        // vertical S-C-S arcs expanded in the section plane (signed abscissa
        // × height — NOT the curvilinear chain, which unfolds a profile
        // folded on its base point into a V).
        const profileLocal = expandProfileSectionArcs(
          pointsToLocal(line.points, baseMap).map((q, i) => ({
            ...q,
            height: Number(line.points[i]?.height) || 0,
          }))
        );
        const setup = getInlineExtrusionSetup({
          guidePoints: guideLocal,
          profilePoints: profileLocal,
          closeLine: !!annotation.closeLine,
        });
        if (setup) {
          object = buildInlineExtrusionMesh({
            guidePointsLocal: guideLocal,
            crossSection: setup.crossSection,
            material,
            verticalLift,
            hiddenSegmentsIdx: expandedHidden,
            flatSegmentsIdx,
            closeLine: !!annotation.closeLine,
            gridEdgeThresholdDeg: options?.gridEdgeThresholdDeg,
          });
          if (object) break;
        }
      }
      // CM-width polylines have a real-world stroke width — render them as
      // an extruded polygon (using the same offset algorithm as the 2D
      // "Contour" action), instead of a thin wall.
      if (annotation.strokeWidthUnit === "CM") {
        object = extrudeWallPolygon(
          annotation,
          baseMap,
          height,
          material,
          verticalLift,
          options
        );
        break;
      }
      // Carry per-vertex offsets onto the sampled arc points (interpolated
      // along the arc) so moving one arc endpoint's offset ramps the whole arc
      // smoothly — not just the sub-segment next to the moved anchor.
      const { points: expanded, hiddenSegmentsIdx: expandedHidden } =
        expandRingWithOffsetsAndHiddenMap(
          annotation.points || [],
          getGuideArcSamples(),
          annotation.hiddenSegmentsIdx || [],
          !!annotation.closeLine
        );
      const pts = pointsToLocal(expanded, baseMap);
      object = extrudePolylineWall(
        pts,
        height,
        material,
        !!annotation.closeLine,
        verticalLift,
        expandedHidden,
        { resolution: options?.resolution, view3d: annotation._view3d }
      );
      break;
    }
    case "STRIP": {
      const view3d = annotation._view3d;
      const mainLines = view3d?.bottomEdge
        ? buildStripMainLines(
            annotation,
            baseMap,
            height,
            material,
            verticalLift,
            options
          )
        : [];
      // main line only: the band is not built
      if (mainLines.length > 0 && view3d.surface === false) {
        object = new Group();
        object.add(...mainLines);
        break;
      }
      object = extrudeStripPolygons(
        annotation,
        baseMap,
        height,
        material,
        verticalLift,
        options
      );
      if (object && mainLines.length > 0) object.add(...mainLines);
      break;
    }
    case "POINT": {
      // A REVOLUTION circle around a referenced axis (below), else a marker
      // sprite on the plan (createPointSprite) for a flat POINT, or, when the
      // POINT has a height, only the vertical fat-line trait standing up from
      // the basemap plane (base at offsetZ, top at offsetZ + height).
      const p = annotation.point;
      if (!p) break;
      // Axis-based revolution: the point sweeps a CIRCLE (a line, not a
      // surface) of radius = its distance to the referenced REVOLUTION_AXIS.
      // The circle replaces the vertical trait — the height field is hidden in
      // the toolbar for a REVOLUTION shape3D. Falls through to the trait when
      // the axis isn't resolved (missing/deleted) or the radius degenerates.
      if (
        shape3DKey === "REVOLUTION" &&
        (annotation.revolutionAxisPoints?.length ?? 0) >= 2
      ) {
        const onPlan = Boolean(annotation.revolutionAxisOnPlan);
        object = buildRevolutionCircleLine({
          pointLocal: {
            ...pixelToWorld(p, baseMap),
            offsetBottom: p.offsetBottom ?? 0,
          },
          axisPoints: pointsToLocal(annotation.revolutionAxisPoints, baseMap),
          centerLocal:
            onPlan && annotation.revolutionAxisCenter
              ? pixelToWorld(annotation.revolutionAxisCenter, baseMap)
              : null,
          onPlan,
          verticalLift,
          orientation: baseMap.orientation,
          material,
          ...getRevolutionPartialPhi(annotation, baseMap, options),
          resolution: options?.resolution,
        });
        if (object) break;
      }
      const local = pixelToWorld(p, baseMap); // { x, y } in basemap-local meters
      const z0 = verticalLift; // base at offsetZ
      const z1 = verticalLift + height; // top at offsetZ + height
      // A flat POINT gets a marker on the plan (dot + ring sprite, constant
      // on-screen size for a PX size); a POINT with a height is drawn as its
      // trait only, without the marker at its foot. Both carry snap-only
      // anchors read by useVertexSnap's buildIndex — the point itself, plus
      // the top of the trait when it has a height.
      const pointGroup = new Group();
      if (!(height > 0)) {
        const marker = createPointSprite({
          color: normalizeHex(annotation.fillColor || "#2196f3"),
          variant: annotation.variant,
          size: annotation.size,
          sizeUnit: annotation.sizeUnit,
          svgIconDataUrl: getAnnotationSvgIcon(annotation)?.dataUrl,
        });
        marker.position.set(local.x, local.y, z0);
        pointGroup.add(marker);
      }
      const pointAnchors = new Object3D();
      pointAnchors.userData.snapAnchors = [[local.x, local.y, z0]];
      if (height > 0)
        pointAnchors.userData.snapAnchors.push([local.x, local.y, z1]);
      pointGroup.add(pointAnchors);
      object = pointGroup;
      if (!(height > 0)) break; // no height → marker only
      const geom = new LineGeometry();
      geom.setPositions([local.x, local.y, z0, local.x, local.y, z1]);
      const lineMat = new LineMaterial({
        color: normalizeHex(annotation.fillColor || "#2196f3"),
        linewidth: POINT_TRAIT_LINEWIDTH_PX,
        resolution: options?.resolution, // Vector2 from AnnotationsManager
        worldUnits: false, // screen-space px thickness
        transparent: true,
        // Respect the depth buffer so the trait is occluded by walls / other
        // annotations standing in front of it (no more "always on top").
        depthTest: true,
      });
      const line = new Line2(geom, lineMat);
      line.computeLineDistances();
      // Make the trait hover/click-pickable in 3D (select the POINT) without
      // three's fragile screen-space Line2 raycast — see attachFatLineRaycast.
      attachFatLineRaycast(line, [
        new Vector3(local.x, local.y, z0),
        new Vector3(local.x, local.y, z1),
      ]);
      // Line2 is an `isMesh` holding INSTANCED geometry: without this tag it
      // exports as broken triangles. buildExportScene emits a plain THREE.Line
      // rebuilt from these positions instead.
      line.userData.exportLine = {
        positions: [local.x, local.y, z0, local.x, local.y, z1],
      };
      pointGroup.add(line);
      break;
    }
    case "REVOLUTION_AXIS": {
      // The plan axis renders as a single HAIRLINE vertical line standing on
      // the plan at its centre: base at offsetZ, top at offsetZ + height (the
      // drawing height, 5 m by default). Same screen-space fat-line technique
      // as the POINT vertical trait, 1 device px wide like the frame axes.
      const p = annotation.point;
      if (!p) break;
      const axisHeight = height > 0 ? height : 5;
      const local = pixelToWorld(p, baseMap); // { x, y } in basemap-local meters
      const z0 = verticalLift;
      const z1 = verticalLift + axisHeight;
      const geom = new LineGeometry();
      geom.setPositions([local.x, local.y, z0, local.x, local.y, z1]);
      const lineMat = new LineMaterial({
        color: normalizeHex(annotation.strokeColor || "#e85426"),
        linewidth: REVOLUTION_AXIS_LINEWIDTH_PX,
        resolution: options?.resolution, // Vector2 from AnnotationsManager
        worldUnits: false, // screen-space px thickness
        // Dashed like the 2D axis. dashSize/gapSize are world meters — the
        // Line2's computeLineDistances below feeds world distances.
        dashed: true,
        dashSize: REVOLUTION_AXIS_DASH_M,
        gapSize: REVOLUTION_AXIS_GAP_M,
        transparent: true,
        depthTest: true,
      });
      const line = new Line2(geom, lineMat);
      line.computeLineDistances();
      attachFatLineRaycast(line, [
        new Vector3(local.x, local.y, z0),
        new Vector3(local.x, local.y, z1),
      ]);
      // Line2 is an `isMesh` holding INSTANCED geometry: without this tag it
      // exports as broken triangles. buildExportScene emits a plain THREE.Line
      // rebuilt from these positions instead.
      line.userData.exportLine = {
        positions: [local.x, local.y, z0, local.x, local.y, z1],
      };
      // The same positions feed the 3D vertex snap (useVertexSnap buildIndex):
      // a Line2 is never indexed from its instanced geometry, so without this
      // tag the two ends of the axis could not be snapped onto.
      line.userData.isSnapLine = true;

      // Base circle (or sector outline) at the axis base, in the axis colour:
      // a thin solid fat line, same technique as the axis line. Pickable
      // through attachFatLineRaycast (clicking the circle selects the axis).
      // Display-only otherwise: `isRevolutionAxisCircle` keeps it out of the
      // scene export, the vertex snap index, the drawable faces and the
      // hover / dim material swaps.
      // While the axis's "Demi-vue 3D" is on (camera side per axis in
      // options.revolutionSectionByAxisId, from
      // useAutoLoadAnnotationsInThreedEditor — tracked against the axis's own
      // cut plane, or taken from a half-viewed arc on a vertical base map),
      // the full circle splits into two half circles: the kept half thick and
      // solid, the cut-away half thin and dashed, like the 2D glyph. An
      // explicit sector (partialRevolution) wins over the half-view, as for
      // the lathes.
      const axisGroup = new Group();
      axisGroup.add(line);
      const r = Number(annotation.radiusM) || 0;
      const addCircleLine = (points, linewidth, dashed = false) => {
        const circleGeom = new LineGeometry();
        circleGeom.setPositions(points.flatMap((v) => [v.x, v.y, v.z]));
        const circleMat = new LineMaterial({
          color: normalizeHex(annotation.strokeColor || "#e85426"),
          linewidth,
          resolution: options?.resolution,
          worldUnits: false,
          dashed,
          dashSize: REVOLUTION_AXIS_CIRCLE_HIDDEN_DASH_M,
          gapSize: REVOLUTION_AXIS_CIRCLE_HIDDEN_GAP_M,
          transparent: true,
          depthTest: true,
        });
        const circle = new Line2(circleGeom, circleMat);
        circle.computeLineDistances();
        circle.position.z = z0 + REVOLUTION_AXIS_CIRCLE_LIFT_M;
        attachFatLineRaycast(circle, points);
        circle.userData.isRevolutionAxisCircle = true;
        axisGroup.add(circle);
      };
      const halfViewSide =
        annotation.halfViewIn3d !== false && !annotation.partialRevolution
          ? options?.revolutionSectionByAxisId?.[annotation.id]
          : undefined;
      if (r > 0 && halfViewSide) {
        buildRevolutionAxisHalfArcs({
          cx: local.x,
          cy: local.y,
          r,
          annotation,
          side: halfViewSide,
        }).forEach(({ points, visible }) =>
          addCircleLine(
            points,
            visible
              ? REVOLUTION_AXIS_CIRCLE_VISIBLE_LINEWIDTH_PX
              : REVOLUTION_AXIS_CIRCLE_HIDDEN_LINEWIDTH_PX,
            !visible
          )
        );
      } else if (r > 0) {
        addCircleLine(
          buildRevolutionAxisBasePoints({
            cx: local.x,
            cy: local.y,
            r,
            annotation,
          }),
          REVOLUTION_AXIS_LINEWIDTH_PX
        );
      }
      // Rim snap anchors: the two diameter ends along the cut direction (or
      // the two sector ends), the 3D twin of the 2D `_snapPoints` of the
      // axis. The circle itself stays display-only; these ride a bare
      // Object3D read by useVertexSnap's buildIndex (userData.snapAnchors,
      // local space) — no geometry, no raycast. At z0 like the axis base
      // (not the 1 mm circle lift) so a snapped point lands on the plan.
      const rimAnchors = getRevolutionAxisRimAnchors({
        cx: local.x,
        cy: local.y,
        r,
        annotation,
      });
      if (rimAnchors.length) {
        const anchors = new Object3D();
        anchors.userData.snapAnchors = rimAnchors.map((a) => [a.x, a.y, z0]);
        axisGroup.add(anchors);
      }
      object = axisGroup;
      break;
    }
    case "DISC": {
      // Extruded disc / sector by default, « Coupole » (DISC_DOME) solid of
      // revolution otherwise — see buildDiscObject3D.
      object = buildDiscObject3D({
        annotation,
        baseMap,
        height,
        verticalLift,
        material,
        isDome: shape3DKey === "DISC_DOME",
        gridEdgeThresholdDeg: options?.gridEdgeThresholdDeg,
      });
      break;
    }
    case "BASE_MAP_LINK": {
      // Section mark ("trait de coupe"), flat in its base map plane — see
      // buildBaseMapLinkObject3D.
      object = buildBaseMapLinkObject3D({
        annotation,
        baseMap,
        verticalLift,
        resolution: options?.resolution, // Vector2 from AnnotationsManager
      });
      break;
    }
    case "REVOLUTION_AXIS_PLACEMENT": {
      // The placement is the axis's clone on a vertical map, drawn as the
      // same inverted T as in 2D (NodeRevolutionAxisPlacementStatic): a black
      // dashed stem of the axis height standing on the placement point and a
      // bar of the plan diameter in the axis colour, both flat in the image
      // plane. The vertical map is POSED so its plane contains the axis and
      // the placement point sits at the axis altitude (offsetZ): the T is
      // therefore drawn from the point itself, no lift to add.
      // Both lines are snappable at their ends (isSnapLine + exportLine, like
      // the plan axis): the T intersection, the two bar ends and the stem
      // top — the grab anchors of the 3D « Déplacer le fond de plan » tool.
      const p = annotation.point;
      if (!p) break;
      const local = pixelToWorld(p, baseMap); // { x, y } in basemap-local meters
      const h = Number(annotation.revolutionAxisHeightM);
      const stemHeight = Number.isFinite(h) && h > 0 ? h : 5;
      const r = Number(annotation.revolutionAxisRadiusM) || 0;
      const tGroup = new Group();
      const addTLine = (positions, materialProps) => {
        const geom = new LineGeometry();
        geom.setPositions(positions);
        const mat = new LineMaterial({
          linewidth: REVOLUTION_AXIS_LINEWIDTH_PX,
          resolution: options?.resolution, // Vector2 from AnnotationsManager
          worldUnits: false, // screen-space px thickness
          transparent: true,
          depthTest: true,
          // Coplanar with the base map image: pull the line towards the
          // camera in depth instead of lifting it geometrically, so the T
          // intersection stays EXACTLY on the plan axis base (snap parity).
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
          ...materialProps,
        });
        const line = new Line2(geom, mat);
        line.computeLineDistances();
        const pts = [];
        for (let i = 0; i + 2 < positions.length; i += 3) {
          pts.push(
            new Vector3(positions[i], positions[i + 1], positions[i + 2])
          );
        }
        attachFatLineRaycast(line, pts);
        line.userData.exportLine = { positions };
        line.userData.isSnapLine = true;
        tGroup.add(line);
      };
      // Stem: up in the image (local +Y = world +Y on a vertical map).
      addTLine([local.x, local.y, 0, local.x, local.y + stemHeight, 0], {
        color: normalizeHex("#000000"),
        dashed: true,
        dashSize: REVOLUTION_AXIS_DASH_M,
        gapSize: REVOLUTION_AXIS_GAP_M,
      });
      // Bar: the plan diameter laid flat on the elevation.
      if (r > 0) {
        addTLine([local.x - r, local.y, 0, local.x + r, local.y, 0], {
          color: normalizeHex(annotation.strokeColor || "#e85426"),
        });
      }
      object = tGroup;
      break;
    }
    case "OBJECT_3D": {
      // GLB loading is async — return a placeholder Group synchronously and
      // attach the parsed scene when ready. The basemap transform is applied
      // to the placeholder, so the GLB inherits it once added.
      const placeholder = new Group();
      // An imported model is out of the 3D snap index unless the row opts in
      // (`vertexSnap3d`, panel switch « Accroche sur les sommets (3D) »):
      // buildIndex walks every vertex and edge, a heavy GLB freezes the
      // drawing tools. Read by buildIndex / findBaseMapGroupsAtVertex.
      // The « Déplacer » tool still grabs it, by a ray cast
      // (threedAnnotationMove/utils/findObject3DGrabSnap).
      placeholder.userData.noVertexSnap = !annotation.vertexSnap3d;
      createObject3DAnnotation(annotation, baseMap, options)
        .then((sub) => {
          if (sub) {
            placeholder.add(sub);
            options?.onAsyncLoaded?.();
          }
        })
        .catch((err) => {
          console.error("[OBJECT_3D] failed to load GLB", err);
        });
      object = placeholder;
      break;
    }
    case "BLOCK_INSTANCE": {
      // Instance of a block (Features/blocks): an empty placeholder posed at
      // the insertion point (center of the zero-size anchor bbox), turned by
      // `rotation` (negated: pixelToWorld mirrors y, like OBJECT_3D) and
      // lifted by offsetZ. BlocksManager fills it with clones of the block's
      // prototypes (shared geometries / materials) — nothing is built here.
      const placeholder = new Group();
      const bbox = annotation.bbox ?? {};
      const anchor = pixelToWorld(
        {
          x: (bbox.x ?? 0) + (Number(bbox.width) || 0) / 2,
          y: (bbox.y ?? 0) + (Number(bbox.height) || 0) / 2,
        },
        baseMap
      );
      placeholder.position.set(
        anchor.x,
        anchor.y,
        Number(annotation.offsetZ) || 0
      );
      placeholder.rotation.z =
        -((Number(annotation.rotation) || 0) * Math.PI) / 180;
      placeholder.userData.instanceOfBlockId = annotation.instanceOfBlockId;
      // An instance has no vertex of its own to edit: out of the snap index
      // (buildIndex lets its content through for the move / rotate grab only).
      placeholder.userData.noVertexSnap = true;
      // Its insertion point stays a snap-only anchor (2D parity), whatever
      // the block holds. Not block content: survives the re-fills.
      const insertionAnchor = new Object3D();
      insertionAnchor.userData.snapAnchors = [[0, 0, 0]];
      placeholder.add(insertionAnchor);
      object = placeholder;
      break;
    }
    case "IMAGE": {
      // Managed root for the photo card in ThreedAnnotationLabels.
      object = createImageAnnotation3D(annotation, baseMap, options);
      break;
    }
    default:
      return null;
  }

  if (!object) return null;

  // For closed faces (POLYGON / RECTANGLE), expose a vertexRefs array on
  // userData so the hover/click raycaster can address individual vertices /
  // edges by their pointId. The contour comes first, in annotation.points[]
  // order, then the inner points of a POLYGON (`source: "INNER"`). Positions
  // are in basemap-local space, on the TOP sheet (the height handles act on
  // offsetTop); convert with annoObject.localToWorld at consumption.
  // `edgeRefs` lists the pickable edges as index pairs: the contour ring,
  // then the inner lines (`innerLineId`).
  let vertexRefs = null;
  let edgeRefs = null;
  if (
    (annotation.type === "POLYGON" || annotation.type === "RECTANGLE") &&
    !annotation.isMesh3d
  ) {
    const sourcePoints =
      annotation.type === "RECTANGLE"
        ? rectangleToCorners(annotation)
        : annotation.points || [];
    const localPts = pointsToLocal(sourcePoints, baseMap);
    // Basemap-local space: X/Y are planar, Z is the normal (offsetTop /
    // verticalLift apply to Z). The basemap group's rotation then maps
    // local Z to world Y at render time.
    const toRef = (local, pointId, index, source) => ({
      pointId: pointId ?? null,
      position: {
        x: local.x,
        y: local.y,
        z:
          (local.z ?? 0) +
          verticalLift +
          height +
          (local.offsetBottom ?? 0) +
          (local.offsetTop ?? 0),
      },
      index,
      source,
    });
    vertexRefs = localPts.map((local, i) =>
      toRef(local, sourcePoints[i]?.id, i, "CONTOUR")
    );
    const ringCount = vertexRefs.length;
    edgeRefs = vertexRefs.map((_, i) => ({
      a: i,
      b: (i + 1) % ringCount,
      innerLineId: null,
    }));
    if (annotation.type === "POLYGON") {
      const innerSource = annotation.innerPoints || [];
      pointsToLocal(innerSource, baseMap).forEach((local, i) => {
        vertexRefs.push(
          toRef(local, innerSource[i]?.id, vertexRefs.length, "INNER")
        );
      });
      const indexById = new Map();
      vertexRefs.forEach((ref) => {
        if (ref.pointId && !indexById.has(ref.pointId))
          indexById.set(ref.pointId, ref.index);
      });
      for (const line of getValidInnerLines(annotation)) {
        const a = indexById.get(line.points[0].pointId);
        const b = indexById.get(line.points[1].pointId);
        if (a == null || b == null) continue;
        edgeRefs.push({ a, b, innerLineId: line.id });
      }
    }
  }

  // No applyBaseMapTransform here: the annotation is attached as a child of
  // the basemap group, which already owns the basemap's position + rotation.
  // Merge into existing userData so that loader-set hooks (`dispose`
  // callbacks) survive.
  object.userData = {
    ...(object.userData ?? {}),
    // A system GENERATED annotation (Features/systems) stands for its
    // SOURCE: a pick on the detail selects the source annotation (the
    // instance as a whole) and exposes no vertex of its own.
    nodeId: annotation.systemSourceAnnotationId ?? annotation.id,
    nodeType: "ANNOTATION",
    annotationType: annotation.type,
    listingId: annotation.listingId,
    annotationTemplateId:
      annotation.systemSourceTemplateId ?? annotation.annotationTemplateId,
    vertexRefs: annotation.systemSourceAnnotationId ? [] : vertexRefs,
    edgeRefs: annotation.systemSourceAnnotationId ? [] : edgeRefs,
    // Child of a component (Features/annotationComponents): its own id, for
    // the hover tooltip (the pick itself resolves to the component).
    ...(annotation.componentSourceAnnotationId
      ? { elementAnnotationId: annotation.id }
      : {}),
  };

  // Hatched fill: planar sheets only (no height) — see applyHatchFill, run by
  // the finishing pass of AnnotationsManager.
  const hatchDirection = { HATCHING: 1, HATCHING_LEFT: -1 }[
    annotation.fillType
  ];
  const isSheet =
    (annotation.type === "POLYGON" && annotation.isMesh3d) ||
    (["POLYGON", "RECTANGLE"].includes(annotation.type) && height <= 0);
  if (hatchDirection && isSheet) {
    object.userData.hatchFill = { direction: hatchDirection };
  }

  // Inner zones of a surface (base-map-local meters): coplanar, they are one
  // face for the geometry but faces of their own for the user — the freeze
  // into a face mesh keeps them apart (convertObject3DToMesh3d).
  if (
    annotation.type === "POLYGON" &&
    !annotation.isMesh3d &&
    annotation.innerLineZones?.length >= 2
  ) {
    const toLocal = (ring) => (ring || []).map((p) => pixelToWorld(p, baseMap));
    object.userData.innerZonesLocal = annotation.innerLineZones.map((zone) =>
      (zone.polygons || []).map((polygon) => ({
        points: toLocal(polygon.points),
        holes: (polygon.holes || []).map(toLocal),
      }))
    );
  }

  return object;
}
