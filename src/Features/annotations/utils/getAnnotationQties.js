import getStripePolygons from "Features/geometry/utils/getStripePolygons";
import { getSurfaceCutsRemovedM2 } from "Features/threedFaceCut/utils/surfaceCutsFrame";
import { computeSlopedStripQty } from "Features/geometry/utils/buildSlopedStripMesh";
import triangulateAnnotationGeometry, {
  ISO_BAND_LEVELS,
} from "Features/geometry/utils/triangulateAnnotationGeometry";
import {
  expandRingWithOffsets,
  expandRingWithOffsetsAndHiddenMap,
  expandArcsInPath,
  expandArcsInPathWithHiddenMap,
  adaptiveArcSamples,
  translateSegmentsIdxToExpandedPath,
} from "Features/geometry/utils/arcSampling";
import { scaleArcSamples } from "Features/geometry/utils/circleSegmentation";
import expandProfileSectionArcs from "Features/geometry/utils/expandProfileSectionArcs";
import getPrismSideSegments from "Features/geometry/utils/getPrismSideSegments";
import getMesh3dEdgesLength from "Features/annotationMesh3d/utils/getMesh3dEdgesLength";
import getMesh3dQties from "Features/annotationMesh3d/utils/getMesh3dQties";
import { mesh3dToLocal } from "Features/annotationMesh3d/utils/mesh3dFrame";
import {
  getDiscSector,
  getDiscSurfaceM2,
  getDomeStretchAt,
  isDiscDome,
} from "Features/annotations/utils/discGeometry";
import getInlineExtrusionSetup from "Features/annotations/utils/getInlineExtrusionSetup";
import {
  getLinearLayoutSpacing,
  getLinearLayoutTickOffsets,
} from "Features/annotations/utils/getLinearLayoutBars";
import getInnerLineEdges from "Features/innerLines/utils/getInnerLineEdges";
import computeLayoutLineBars, {
  getLayoutLineRingsPx,
  LAYOUT_LINE_DEFAULTS,
} from "Features/annotations/utils/computeLayoutLineBars";
import {
  computeVertexFrames,
  buildSweepArraysForProfile,
} from "Features/threedEditor/js/utilsAnnotationsManager/sweepGeometry";
import {
  buildSweepArrays3d,
  computeSegmentFrames3d,
  getGuideLength3d,
  getSweep3dSetup,
  getSweepArea3d,
  hasVerticalGuideOffsets,
  isSkewedSweepProfile,
} from "Features/threedEditor/js/utilsAnnotationsManager/sweepGeometry3d";
import getGuideLineStairsLayout, {
  findStairsGuideLine,
} from "Features/annotations/utils/getGuideLineStairsLayout";
import {
  getEffectiveShellMode,
  getShape3DKey,
  isOpenTopPrism,
  isInvertedUWall,
} from "Features/annotations/constants/shape3DConfig";

// Match the sampling used by the 3D mesh builders so quantities are computed
// on the SAME arc-expanded rings as the rendered geometry:
//   - developed surface path → extrudeClosedShape (angle-adaptive, ~24
//     segments per full circle),
//   - wall path → extrudePolylineWall (6 per half-arc at the default
//     segmentation, scaled with it — createAnnotationObject3D).
// Both follow the arc segmentation of the 3D view settings
// (geometry/utils/circleSegmentation).
const ARC_SAMPLES = adaptiveArcSamples;
const getWallArcSamples = () => scaleArcSamples(6);

// True iff any point on the contour, any cut, or any innerPoint carries a
// non-zero offsetBottom / offsetTop. Used to gate the per-vertex-Z surface
// computation. Inner points alone (no offsets) don't trigger this — a flat
// inner point doesn't deform the surface so the planar shoelace stays exact.
export function hasPerVertexZOffsets(annotation) {
  const ringHas = (ring) =>
    (ring || []).some(
      (p) => (p?.offsetBottom ?? 0) !== 0 || (p?.offsetTop ?? 0) !== 0
    );
  if (ringHas(annotation?.points)) return true;
  if (Array.isArray(annotation?.cuts)) {
    for (const c of annotation.cuts) {
      if (ringHas(c?.points)) return true;
    }
  }
  if (ringHas(annotation?.innerPoints)) return true;
  return false;
}

// Developed (3D) perimeter of a ring: sums edge lengths in meters using each
// vertex height z = offsetBottom + offsetTop (already meters) as the third
// dimension, so edges that climb the ramp count their true sloped length.
// Hidden segments are excluded. Arcs are treated as straight chords (v1).
function computeDevelopedPerimeter(
  ring,
  meterByPx,
  isClosed,
  hiddenSegmentsIdx = []
) {
  const pts = (ring || []).filter((p) => p && typeof p.x === "number");
  const n = pts.length;
  if (n < 2) return 0;
  const limit = isClosed ? n : n - 1;
  const zOf = (p) => (p.offsetBottom ?? 0) + (p.offsetTop ?? 0);
  let len = 0;
  for (let i = 0; i < limit; i++) {
    if (hiddenSegmentsIdx.includes(i)) continue;
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const dx = (p1.x - p0.x) * meterByPx;
    const dy = (p1.y - p0.y) * meterByPx;
    const dz = zOf(p1) - zOf(p0);
    len += Math.hypot(dx, dy, dz);
  }
  return len;
}

// Quantities of a vertical wall (paroi) POLYLINE whose points carry per-vertex
// offsetBottom (ground) / offsetTop (wall top), in meters. The wall span at a
// vertex is `height + offsetTop - offsetBottom`, matching the data model
// (Z_top = height + offsetTop, Z_bottom = offsetBottom) and the 3D mesh builder
// `cornerSpan` in extrudePolylineWall.js. Only the portion that actually carries
// a wall (positive span) is counted — non-physical points (span ≤ 0, i.e. the
// bottom rising above the top) contribute nothing, mirroring how the mesh splits
// / hides those segments.
//   - length:  the bottom junction line between the ramp and the wall, in 3D
//              (it climbs the ramp, so dz = the ground height difference).
//   - surface: the wall's lateral area = Σ horizontalLength × meanHeight.
function computeWallQty(points, meterByPx, hiddenSegmentsIdx = [], height = 0) {
  const pts = (points || []).filter((p) => p && typeof p.x === "number");
  const n = pts.length;
  // A 3D line (no vertex carries any wall height, e.g. a polyline drawn in
  // 3D with per-vertex offsetBottom and height 0) still has a length: its
  // bottom line, vertical segments (same plan position, different
  // offsetBottom) included.
  const isLine = pts.every(
    (p) => height + (p.offsetTop ?? 0) - (p.offsetBottom ?? 0) < 1e-9
  );
  let length = 0;
  let surface = 0;
  for (let i = 0; i < n - 1; i++) {
    if (hiddenSegmentsIdx.includes(i)) continue;
    const a = pts[i];
    const b = pts[i + 1];
    const bottomA = a.offsetBottom ?? 0;
    const bottomB = b.offsetBottom ?? 0;
    const hA = Math.max(0, height + (a.offsetTop ?? 0) - bottomA);
    const hB = Math.max(0, height + (b.offsetTop ?? 0) - bottomB);
    const hasWall = hA >= 1e-9 || hB >= 1e-9;
    if (!hasWall && !isLine) continue; // no wall on this segment
    const dx = (b.x - a.x) * meterByPx;
    const dy = (b.y - a.y) * meterByPx;
    length += Math.hypot(dx, dy, bottomB - bottomA);
    if (hasWall) surface += Math.hypot(dx, dy) * ((hA + hB) / 2);
  }
  return { length, surface };
}

/**
 * --- HELPERS GÉOMÉTRIQUES ---
 */

const getDistance = (p1, p2) => {
  if (!p1 || !p2) return 0;
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
};

function getPointToLineDistance(p, a, b) {
  try {
    const numerator = Math.abs(
      (b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)
    );
    const denominator = Math.hypot(b.x - a.x, b.y - a.y);
    return denominator === 0 ? 0 : numerator / denominator;
  } catch (e) {
    return 0;
  }
}

function circleFromThreePoints(p0, p1, p2) {
  try {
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
    return { x: ux / d, y: uy / d, r: Math.hypot(x1 - ux / d, y1 - uy / d) };
  } catch (e) {
    return null;
  }
}

function getArcMetrics(p0, p1, p2) {
  try {
    const sagitta = getPointToLineDistance(p1, p0, p2);
    const chordLength = getDistance(p0, p2);

    if (sagitta < chordLength * 0.001 || chordLength < 1e-9) {
      return {
        length: getDistance(p0, p1) + getDistance(p1, p2),
        chordArea: 0,
        isFlat: true,
      };
    }

    const circ = circleFromThreePoints(p0, p1, p2);
    if (!circ || !Number.isFinite(circ.r)) {
      return {
        length: getDistance(p0, p1) + getDistance(p1, p2),
        chordArea: 0,
        isFlat: true,
      };
    }

    const { x: cx, y: cy, r } = circ;
    const a0 = Math.atan2(p0.y - cy, p0.x - cx);
    const a1 = Math.atan2(p1.y - cy, p1.x - cx);
    const a2 = Math.atan2(p2.y - cy, p2.x - cx);

    const normalize = (a) => {
      while (a <= -Math.PI) a += 2 * Math.PI;
      while (a > Math.PI) a -= 2 * Math.PI;
      return a;
    };

    const totalTheta =
      Math.abs(normalize(a1 - a0)) + Math.abs(normalize(a2 - a1));
    const arcLength = r * totalTheta;
    const chordArea = 0.5 * r * r * (totalTheta - Math.sin(totalTheta));

    const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
    return {
      length: arcLength,
      chordArea: cross > 0 ? chordArea : -chordArea,
      isFlat: false,
    };
  } catch (e) {
    return {
      length: getDistance(p0, p1) + getDistance(p1, p2),
      chordArea: 0,
      isFlat: true,
    };
  }
}

// Lateral surface of the 360° revolution generated by rotating `points`
// around the line through their two endpoints. Hidden segments (indices in
// `hiddenSegmentsIdx`) are excluded from the sum. Returns null when the axis
// is degenerate (P0 == Pn) so the caller can fall back to default behavior.
// Arcs (point.type === "circle") are treated as straight points — out of
// scope for v1.
// `onPlanCenter` (plan pixels): the arc is hosted by the axis's own plan
// (`revolutionAxisOnPlan`) — the radius is the plan distance to the axis
// centre and each segment's length includes its altitude change
// (offsetBottom, metres), mirroring buildRevolutionMesh's `onPlan` profile.
function computeRevolutionSurface(
  points,
  meterByPx,
  hiddenSegmentsIdx = [],
  axisPoints = null,
  onPlanCenter = null
) {
  const n = points?.length ?? 0;
  if (n < 2) return 0;

  // Pappus lateral surface = Σ π·(r1+r2)·segLen, with r = distance to the axis.
  // The revolution axis is the SEPARATE, strictly-vertical REVOLUTION_AXIS line
  // (radius = horizontal distance to it). Returns null when the axis is missing
  // so the caller can fall back to default polyline behavior.
  let radiusPx;
  if (onPlanCenter) {
    radiusPx = (p) => Math.hypot(p.x - onPlanCenter.x, p.y - onPlanCenter.y);
  } else if (axisPoints && axisPoints.length >= 2) {
    const axisX =
      axisPoints.reduce((sum, p) => sum + p.x, 0) / axisPoints.length;
    radiusPx = (p) => Math.abs(p.x - axisX);
  } else {
    return null;
  }
  let surfacePx2 = 0;
  for (let i = 0; i < n - 1; i++) {
    if (hiddenSegmentsIdx.includes(i)) continue;
    const r1 = radiusPx(points[i]);
    const r2 = radiusPx(points[i + 1]);
    const dzPx = onPlanCenter
      ? ((points[i + 1].offsetBottom ?? 0) - (points[i].offsetBottom ?? 0)) /
        meterByPx
      : 0;
    const seg = Math.hypot(
      points[i + 1].x - points[i].x,
      points[i + 1].y - points[i].y,
      dzPx
    );
    surfacePx2 += Math.PI * (r1 + r2) * seg;
  }
  return surfacePx2 * meterByPx * meterByPx;
}

// Perimeter of the circle swept by a POINT revolved around a REVOLUTION_AXIS.
// Mirrors buildRevolutionCircleLine's radius rule (|point.x − axisX|, axisX =
// mean x of the axis line) so the quantity and the 3D circle always agree.
// Returns null when the shape / axis / point isn't a resolved revolution, so
// the caller falls back to the default POINT behavior (length = height).
export function getRevolutionCirclePerimeter(annotation, meterByPx) {
  if (getShape3DKey(annotation?.shape3D) !== "REVOLUTION") return null;
  const axisPoints = annotation?.revolutionAxisPoints;
  const point = annotation?.point;
  if (!point || !axisPoints || axisPoints.length < 2) return null;
  // POINT hosted by the axis's own plan: plan distance to the axis centre.
  const c = annotation.revolutionAxisOnPlan
    ? annotation.revolutionAxisCenter
    : null;
  const axisX = axisPoints.reduce((sum, p) => sum + p.x, 0) / axisPoints.length;
  const radiusM =
    (c ? Math.hypot(point.x - c.x, point.y - c.y) : Math.abs(point.x - axisX)) *
    meterByPx;
  return 2 * Math.PI * radiusM;
}

// Surface of the inline "Extrusion" sweep (POLYLINE carrying profileLines):
// rebuild the exact 3D mesh triangles — same arc expansion, registration
// (getInlineExtrusionSetup) and mitered sweep as buildInlineExtrusionMesh —
// in meters, and sum their areas. One-sided by construction (each triangle
// emitted once). Returns null when the sweep is degenerate so the caller can
// fall back to the flat profileLength × guideLength rule.
const INLINE_GUIDE_ARC_SAMPLES = 6; // matches createAnnotationObject3D

// 3D length (vertical runs included) of a climbing guide, hidden segments
// excluded — same sampling as computeInlineExtrusionSurface.
function computeClimbingGuideLength(annotation, guidePoints, meterByPx) {
  const closeLine = !!annotation.closeLine;
  const { points: pts3d, hiddenSegmentsIdx: hidden3d } =
    expandRingWithOffsetsAndHiddenMap(
      guidePoints,
      INLINE_GUIDE_ARC_SAMPLES,
      annotation.hiddenSegmentsIdx || [],
      closeLine
    );
  return getGuideLength3d(
    pts3d.map((p) => ({
      x: p.x * meterByPx,
      y: p.y * meterByPx,
      z: Number(p.offsetBottom) || 0,
    })),
    new Set(hidden3d ?? []),
    closeLine
  );
}

function computeInlineExtrusionSurface(
  annotation,
  guidePoints,
  profilePoints,
  meterByPx,
  keepProfilePlane = false
) {
  try {
    const closeLine = !!annotation.closeLine;
    // "Extrusion plate" segments on the expanded chain (same sampling as the
    // hidden map below): chord sheets + junction caps count in the surface,
    // exactly like the 3D mesh.
    const flat = new Set(
      translateSegmentsIdxToExpandedPath(
        guidePoints,
        INLINE_GUIDE_ARC_SAMPLES,
        annotation.isFlatExtrusionSegmentsIdx || [],
        closeLine
      )
    );
    // Climbing guide (vertex offsets): mirror the 3D sweep of
    // buildInlineExtrusion3dMesh (z = offsetBottom / inline height, both
    // relative to the annotation's offsetZ).
    // Same routing as createAnnotationObject3D: a sweep « in place » whose
    // profile plane is skewed to a flat guide also takes the 3D sweep.
    const isClimbingGuide = hasVerticalGuideOffsets(guidePoints);
    if (isClimbingGuide || keepProfilePlane) {
      const { points: pts3d, hiddenSegmentsIdx: hidden3d } =
        expandRingWithOffsetsAndHiddenMap(
          guidePoints,
          INLINE_GUIDE_ARC_SAMPLES,
          annotation.hiddenSegmentsIdx || [],
          closeLine
        );
      const guide3d = pts3d.map((p) => ({
        x: p.x * meterByPx,
        y: p.y * meterByPx,
        z: Number(p.offsetBottom) || 0,
      }));
      // Profile in meters, vertical S-C-S arcs expanded in the section
      // plane (same sampling as createAnnotationObject3D).
      const profile3d = expandProfileSectionArcs(
        profilePoints.map((p) => ({
          x: p.x * meterByPx,
          y: p.y * meterByPx,
          height: Number(p.height) || 0,
          ...(p.type === "circle" ? { type: "circle" } : {}),
        }))
      ).map((p) => ({ x: p.x, y: p.y, z: p.height }));
      const hidden = new Set(hidden3d ?? []);
      const sweepArgs = {
        guidePoints: guide3d,
        profilePoints: profile3d,
        hidden,
        closeLine,
      };
      if (isClimbingGuide || isSkewedSweepProfile(sweepArgs)) {
        const setup = getSweep3dSetup({ ...sweepArgs, keepProfilePlane });
        if (!setup) return null;
        const frames = computeSegmentFrames3d(
          guide3d,
          hidden,
          closeLine,
          setup.segIndex,
          setup.frame
        );
        const arrays = buildSweepArrays3d(
          guide3d,
          frames,
          hidden,
          setup.section,
          closeLine,
          flat
        );
        const area = getSweepArea3d(arrays);
        return area > 0 && Number.isFinite(area) ? area : null;
      }
    }
    const { points: expandedPts, hiddenSegmentsIdx: expandedHidden } =
      expandArcsInPathWithHiddenMap(
        guidePoints,
        INLINE_GUIDE_ARC_SAMPLES,
        annotation.hiddenSegmentsIdx || [],
        closeLine
      );
    const guideM = expandedPts.map((p) => ({
      x: p.x * meterByPx,
      y: p.y * meterByPx,
    }));
    if (guideM.length < 2) return null;
    // Profile in meters (heights are already meters — expandProfileSectionArcs
    // needs consistent units), vertical S-C-S arcs expanded in the section
    // plane (signed abscissa × height, like the 3D sweep).
    const profileM = expandProfileSectionArcs(
      profilePoints.map((p) => ({
        x: p.x * meterByPx,
        y: p.y * meterByPx,
        height: Number(p.height) || 0,
        ...(p.type === "circle" ? { type: "circle" } : {}),
      }))
    );
    const setup = getInlineExtrusionSetup({
      guidePoints: guideM,
      profilePoints: profileM,
      closeLine,
    });
    if (!setup) return null;
    const section = (setup.crossSection || []).filter(
      (c) => Number.isFinite(c?.u) && Number.isFinite(c?.h)
    );
    if (section.length < 2) return null;

    const hidden = new Set(expandedHidden ?? []);
    const frames = computeVertexFrames(guideM, hidden, closeLine);
    const arrays = buildSweepArraysForProfile(
      guideM,
      frames,
      hidden,
      section.map((c) => ({ x: c.u, y: c.h })),
      0,
      closeLine,
      flat
    );
    if (!arrays) return null;

    const { positions, indices } = arrays;
    let area = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3;
      const b = indices[i + 1] * 3;
      const c = indices[i + 2] * 3;
      const abx = positions[b] - positions[a];
      const aby = positions[b + 1] - positions[a + 1];
      const abz = positions[b + 2] - positions[a + 2];
      const acx = positions[c] - positions[a];
      const acy = positions[c + 1] - positions[a + 1];
      const acz = positions[c + 2] - positions[a + 2];
      const cx = aby * acz - abz * acy;
      const cy = abz * acx - abx * acz;
      const cz = abx * acy - aby * acx;
      area += Math.sqrt(cx * cx + cy * cy + cz * cz) / 2;
    }
    return area > 0 && Number.isFinite(area) ? area : null;
  } catch {
    return null;
  }
}

/**
 * --- FONCTION PRINCIPALE ---
 */

// Quantities of a mesh 3D annotation (isMesh3d), read from its stored mesh:
// surface = sum of the face areas (holes deducted), length = sum of the edge
// lengths (each edge once). The stored vertices are normalized against the
// base map image, so the image size is required (the resolved annotation's
// own `imageSize`, set by useAnnotationsV2, else the `imageSize` argument) —
// without it (or without a mesh) the annotation carries no quantity.
function computeMesh3dAnnotationQties({ annotation, meterByPx, imageSize }) {
  const size = annotation.imageSize ?? imageSize;
  if (!size?.width || !size?.height || !annotation.mesh3d?.faces?.length)
    return { enabled: false };
  const mesh = mesh3dToLocal(annotation.mesh3d, {
    imageWidth: size.width,
    imageHeight: size.height,
    meterByPx,
  });
  const { surface } = getMesh3dQties(mesh);
  const length = getMesh3dEdgesLength(mesh);
  return {
    enabled: true,
    length,
    surface,
    lengthDeveloped: length,
    surfaceDeveloped: surface,
  };
}

// Pieces of a cut surface host deleted by the user (surfaceCuts REMOVE
// entries, see removeSurfacePiecesService) leave the quantities: their area,
// as recorded when removed, comes off the surface.
//
// The holes its subtraction targets open in a FLAT polygon
// (`_subtractionHoles`, read-time field of useAnnotationsV2) count as cuts:
// their area comes off the surface, their edges add to the length.
export default function getAnnotationQties(rawArgs) {
  const holes = rawArgs?.annotation?._subtractionHoles;
  const args =
    holes?.length > 0 && !rawArgs.annotation.isMesh3d
      ? {
          ...rawArgs,
          annotation: {
            ...rawArgs.annotation,
            cuts: [
              ...(rawArgs.annotation.cuts ?? []),
              ...holes.map((points, index) => ({
                id: `subtractionHole::${index}`,
                points,
              })),
            ],
          },
        }
      : rawArgs;
  const qties = withSurfaceVpp(computeAnnotationQties(args), args);
  // A mesh no longer holds the faces removed from it: nothing to deduct.
  if (args?.annotation?.isMesh3d) return qties;
  const removedM2 = getSurfaceCutsRemovedM2(args?.annotation?.surfaceCuts);
  if (!(removedM2 > 0) || !qties?.enabled || !Number.isFinite(qties.surface)) {
    return qties;
  }
  return { ...qties, surface: Math.max(0, qties.surface - removedM2) };
}

// qties.surfaceVpp = « vide pour plein » surface (m²): the surface of the
// annotation as if nothing was cut through it — its holes (`cuts`, incl. the
// subtraction holes of a flat polygon) are ignored, and the pieces deleted
// after a cut (surfaceCuts REMOVE) are NOT deducted: it is set before that
// deduction (two coplanar surfaces drawn side by side with a piece removed
// in between still count in full). The later read-time
// deductions of useAnnotationsV2 (subtraction targets, glued openings) only
// touch surface / surfaceDeveloped, so surfaceVpp stays the gross value.
// Developed (sloped) value preferred, like the S variable of the quantity
// formulas. A mesh 3D no longer knows its holes: surfaceVpp = its surface.
function withSurfaceVpp(qties, args) {
  if (!qties?.enabled) return qties;
  let gross = qties;
  const annotation = args?.annotation;
  if (!annotation?.isMesh3d && annotation?.cuts?.length > 0) {
    const grossQties = computeAnnotationQties({
      ...args,
      annotation: { ...annotation, cuts: [] },
    });
    if (grossQties?.enabled) gross = grossQties;
  }
  const surfaceVpp =
    gross.surfaceDeveloped != null ? gross.surfaceDeveloped : gross.surface;
  if (!Number.isFinite(surfaceVpp)) return qties;
  return { ...qties, surfaceVpp };
}

// « U inversé » (shape3DConfig.isInvertedUWall): developed width of the
// section swept along the line, in meters — the two side faces + the top
// face (no bottom face). `sideHeightM` is the height of ONE side face.
function getInvertedUSectionLength(annotation, sideHeightM) {
  return 2 * sideHeightM + (Number(annotation.strokeWidth) || 0) / 100;
}

function computeAnnotationQties({ annotation, meterByPx, imageSize }) {
  try {
    if (!annotation) return null;
    if (!meterByPx || !Number.isFinite(meterByPx) || meterByPx <= 0)
      return { enabled: false };

    // Mesh 3D: the stored mesh is the geometry. Checked first — the plan
    // points / height of the row no longer describe it.
    if (annotation.isMesh3d)
      return computeMesh3dAnnotationQties({ annotation, meterByPx, imageSize });

    // RULER is a measurement object (a dimension chain), like COTE: it
    // describes the drawing, it is not part of the work. No quantities.
    if (annotation.type === "RULER") return { enabled: false };

    // CUT_LINE prepares the mailles of the Maillage module: a drawing
    // helper, no quantities.
    if (annotation.type === "CUT_LINE") return { enabled: false };

    // BASE_MAP_LINK is a section mark (a navigation / posing helper): it
    // describes the drawing, no quantities.
    if (annotation.type === "BASE_MAP_LINK") return { enabled: false };

    // An offset zone is a mask of the base map image: no quantities.
    if (annotation.isOffsetZone) return { enabled: false };

    // A level plane (Features/levelPlanes) is a height reference for the
    // walls, not a part of the work: no quantities.
    if (annotation.isLevelPlane) return { enabled: false };

    // DETAIL is a callout bubble: counted (1 u), no length/surface.
    if (annotation.type === "DETAIL")
      return { enabled: true, length: 0, surface: 0 };

    // FREE_TEXT is a pure text box: it describes the drawing, no quantities.
    if (annotation.type === "FREE_TEXT") return { enabled: false };
    // TABLE: a table of texts, no quantities either.
    if (annotation.type === "TABLE") return { enabled: false };

    // RECTANGLE (rigid bbox + rotation, no points): surface = Lx × Ly,
    // length = its perimeter. The bbox is resolved in base map pixels.
    if (annotation.type === "RECTANGLE") {
      const lx = (Number(annotation.bbox?.width) || 0) * meterByPx;
      const ly = (Number(annotation.bbox?.height) || 0) * meterByPx;
      return { enabled: true, length: 2 * (lx + ly), surface: lx * ly };
    }

    // DISC: surface of its 3D shape — the plane disc / sector area, or the
    // developed area of the « Coupole » (Pappus on the dome profile); length
    // = the arc of the rim.
    if (annotation.type === "DISC") {
      const r = Number(annotation.radiusM) || 0;
      if (!(r > 0)) return { enabled: true, length: 0, surface: 0 };
      const { span } = getDiscSector(annotation);
      const heightM = Number(annotation.height) || 0;
      const isDome = isDiscDome(annotation);
      let surface = getDiscSurfaceM2({ radiusM: r, span, heightM, isDome });
      // Openings: plane area of each hole (a dome hole is stretched by the
      // local slope at its centroid).
      for (const cut of annotation.cuts ?? []) {
        const ring = expandArcsInPath(cut?.points ?? [], 12, true);
        if (ring.length < 3) continue;
        let areaPx2 = 0;
        let sx = 0;
        let sy = 0;
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i];
          const b = ring[(i + 1) % ring.length];
          areaPx2 += a.x * b.y - b.x * a.y;
          sx += a.x;
          sy += a.y;
        }
        let holeM2 = (Math.abs(areaPx2) / 2) * meterByPx * meterByPx;
        if (isDome && annotation.point) {
          const rM =
            Math.hypot(
              sx / ring.length - annotation.point.x,
              sy / ring.length - annotation.point.y
            ) * meterByPx;
          holeM2 *= getDomeStretchAt(r, heightM, rM);
        }
        surface -= holeM2;
      }
      return { enabled: true, length: r * span, surface: Math.max(0, surface) };
    }

    if (annotation.type === "POINT") {
      // REVOLUTION: the point sweeps a circle around the referenced axis
      // (radius = its horizontal distance to it, resolved by useAnnotationsV2).
      // Length = FULL-TURN perimeter 2πr and no surface — a circle is a line,
      // it encloses no material. The 180° half-view is display-only, same rule
      // as the POLYLINE revolution surface, so the figure stays stable whatever
      // the camera side or the "Révolution partielle" switch.
      const revolutionLength = getRevolutionCirclePerimeter(
        annotation,
        meterByPx
      );
      if (revolutionLength != null) {
        return { enabled: true, length: revolutionLength, surface: 0 };
      }
      const h = parseFloat(annotation.height);
      return {
        enabled: true,
        length: h && Number.isFinite(h) ? h : 0,
        surface: 0,
      };
    }

    if (annotation.type === "STRIP") {
      // Length: from the neutral/director line (original points as a POLYLINE)
      const neutralLineQty = getAnnotationQties({
        annotation: { ...annotation, type: "POLYLINE" },
        meterByPx,
      });
      const length = neutralLineQty?.length || 0;

      // Strip with a height (extruded band, e.g. plinth / acrotère): the
      // surface is the VERTICAL face developed along the neutral line, not the
      // ribbon footprint drawn on the plan.
      const heightM = parseFloat(annotation.height);
      if (Number.isFinite(heightM) && heightM > 0) {
        // « U inversé »: both side faces + the top face.
        const sectionM = isInvertedUWall(annotation)
          ? getInvertedUSectionLength(annotation, heightM)
          : heightM;
        return {
          enabled: true,
          length,
          surface: sectionM * length,
        };
      }

      // Sloped single-surface strip (per-point offsetTop): report the DEVELOPED
      // (3D) length and surface, computed from the same rails as the rendered
      // nappe so quantities and the 3D mesh stay consistent.
      if (hasPerVertexZOffsets(annotation)) {
        const dev = computeSlopedStripQty({ annotation, meterByPx });
        if (dev) {
          return {
            enabled: true,
            length: dev.length,
            surface: dev.surface,
          };
        }
      }

      // Default surface: from the offset polygons (the ribbon)
      const polygons = getStripePolygons(annotation, meterByPx);
      const surface = polygons.reduce((acc, polygon) => {
        const qty = getAnnotationQties({
          annotation: { ...polygon, type: "POLYGON" },
          meterByPx,
        });
        return acc + (qty?.surface || 0);
      }, 0);

      return {
        enabled: true,
        length,
        surface,
      };
    }

    // LINEAR_LAYOUT (calepinage linéaire): the main quantity is the cumulated
    // length of all the bars = barCount × band width (meters). The bar count
    // comes from the shared distribution util so it always matches the ticks
    // rendered by NodeLinearLayoutStatic. Surface = band footprint (bonus).
    if (annotation.type === "LINEAR_LAYOUT") {
      const guideQty = getAnnotationQties({
        annotation: { ...annotation, type: "POLYLINE" },
        meterByPx,
      });
      const guideLengthM = guideQty?.length || 0;
      const widthM = parseFloat(annotation.width);
      const hasWidth = Number.isFinite(widthM) && widthM > 0;
      const spacingM = getLinearLayoutSpacing(annotation);
      const barCount = getLinearLayoutTickOffsets({
        length: guideLengthM,
        spacing: spacingM,
        align: annotation.layoutAlign,
      }).length;
      return {
        enabled: true,
        length: hasWidth ? barCount * widthM : 0,
        surface: hasWidth ? guideLengthM * widthM : 0,
        count: barCount,
      };
    }

    const points = (annotation.points || []).filter(
      (p) => p && typeof p.x === "number"
    );
    if (points.length < 2) return null;

    const closeLine =
      annotation.type === "POLYGON" || annotation.closeLine || false;

    const calculatePathMetrics = (pts, isClosed, hiddenSegments = []) => {
      try {
        let lengthPx = 0;
        let areaPx = 0;
        const n = pts.length;
        const limit = isClosed ? n : n - 1;

        let i = 0;
        // Sécurité contre boucle infinie : max d'itérations
        let iterations = 0;
        const MAX_ITER = n * 2;

        while (i < limit && iterations < MAX_ITER) {
          iterations++;
          const i0 = i % n;
          const i1 = (i + 1) % n;
          const i2 = (i + 2) % n;

          const p0 = pts[i0];
          const p1 = pts[i1];
          const p2 = pts[i2];

          if (!p0 || !p1) {
            i++;
            continue;
          }

          // Vérification SCS avec sécurité sur l'existence de p2
          const isArc =
            p0.type !== "circle" &&
            p1.type === "circle" &&
            (isClosed || i + 2 < n) &&
            p2 &&
            p2.type !== "circle";

          if (isArc) {
            const metrics = getArcMetrics(p0, p1, p2);
            if (metrics.isFlat) {
              if (!hiddenSegments.includes(i0)) lengthPx += getDistance(p0, p1);
              if (!hiddenSegments.includes(i1)) lengthPx += getDistance(p1, p2);
              if (isClosed) {
                areaPx += p0.x * p1.y - p1.x * p0.y;
                areaPx += p1.x * p2.y - p2.x * p1.y;
              }
            } else {
              if (
                !hiddenSegments.includes(i0) &&
                !hiddenSegments.includes(i1)
              ) {
                lengthPx += metrics.length;
              }
              if (isClosed) {
                areaPx += p0.x * p2.y - p2.x * p0.y;
                areaPx += metrics.chordArea * 2;
              }
            }
            i += 2;
          } else {
            if (!hiddenSegments.includes(i0)) {
              lengthPx += getDistance(p0, p1);
            }
            if (isClosed) {
              areaPx += p0.x * p1.y - p1.x * p0.y;
            }
            i += 1;
          }
        }
        return { lengthPx, areaPx: Math.abs(areaPx) / 2 };
      } catch (e) {
        console.log("error", e);
      }
    };

    const mainMetrics = calculatePathMetrics(
      points,
      closeLine,
      annotation.hiddenSegmentsIdx || []
    );
    let totalSurfacePx = mainMetrics.areaPx;
    let totalLengthPx = mainMetrics.lengthPx;

    if (closeLine && Array.isArray(annotation.cuts)) {
      annotation.cuts.forEach((cut) => {
        const cutPoints = (cut.points || []).filter(
          (p) => p && typeof p.x === "number"
        );
        if (cutPoints.length >= 3) {
          const cutMetrics = calculatePathMetrics(
            cutPoints,
            true,
            cut.hiddenSegmentsIdx || []
          );
          totalSurfacePx -= cutMetrics.areaPx;
          totalLengthPx += cutMetrics.lengthPx;
        }
      });
    }

    if (annotation.type === "POLYLINE") {
      if (annotation.shape3D?.key === "REVOLUTION") {
        const revSurfaceM2 = computeRevolutionSurface(
          points,
          meterByPx,
          annotation.hiddenSegmentsIdx || [],
          annotation.revolutionAxisPoints || null,
          annotation.revolutionAxisOnPlan
            ? annotation.revolutionAxisCenter || null
            : null
        );
        if (revSurfaceM2 != null) {
          return {
            enabled: true,
            length: totalLengthPx * meterByPx,
            surface: revSurfaceM2,
          };
        }
        // Axis not resolved yet — fall through to default behavior.
      }
      // Inline "Extrusion" (profileLines drawn on the polyline): surface =
      // ONE-SIDED area of the actual swept mesh (computeInlineExtrusionSurface
      // rebuilds the 3D triangles). The flat cross-section × guide-length rule
      // is wrong on curved guides — the swept path shortens/lengthens with the
      // profile's transverse offset (a closed dome came out ~2× too big) — and
      // is kept only as a degenerate-sweep fallback.
      {
        const inlineProfile = (annotation.profileLines || []).find(
          (l) => (l?.points?.length ?? 0) >= 2
        );
        if (inlineProfile) {
          const pts = inlineProfile.points.filter(
            (p) => typeof p?.x === "number" && typeof p?.y === "number"
          );
          // Climbing guide: the vertical runs count in the length.
          const guideLengthM = hasVerticalGuideOffsets(points)
            ? computeClimbingGuideLength(annotation, points, meterByPx)
            : totalLengthPx * meterByPx;
          const sweptM2 = computeInlineExtrusionSurface(
            annotation,
            points,
            pts,
            meterByPx,
            Boolean(annotation.sweepSources) &&
              !inlineProfile.sourceAnnotationId
          );
          if (sweptM2 != null && guideLengthM > 0) {
            return {
              enabled: true,
              length: guideLengthM,
              surface: sweptM2,
            };
          }
          let profLenM = 0;
          for (let i = 0; i < pts.length - 1; i += 1) {
            profLenM += Math.hypot(
              Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) *
                meterByPx,
              (Number(pts[i + 1].height) || 0) - (Number(pts[i].height) || 0)
            );
          }
          if (profLenM > 0 && guideLengthM > 0) {
            return {
              enabled: true,
              length: guideLengthM,
              surface: profLenM * guideLengthM,
            };
          }
        }
      }
      // Vertical wall (paroi): per-vertex offsets define a vertical band.
      // Length = the bottom junction line with the ramp (3D); surface = the
      // wall's lateral area. Takes precedence over the height-based surface.
      if (hasPerVertexZOffsets(annotation)) {
        // Expand S-C-S arcs (interpolating offsets along the arc) so the wall
        // surface / length follow the true curve and a moved arc-endpoint
        // offset ramps across the whole arc — matching the 3D mesh
        // (extrudePolylineWall on expandRingWithOffsetsAndHiddenMap).
        const { points: wallPts, hiddenSegmentsIdx: wallHidden } =
          expandRingWithOffsetsAndHiddenMap(
            points,
            getWallArcSamples(),
            annotation.hiddenSegmentsIdx || [],
            !!closeLine
          );
        const wall = computeWallQty(
          wallPts,
          meterByPx,
          wallHidden,
          parseFloat(annotation.height) || 0
        );
        // « U inversé »: both side faces (each ≈ the centerline wall) + the
        // top face (width × length).
        const wallSurface = isInvertedUWall(annotation)
          ? 2 * wall.surface +
            getInvertedUSectionLength(annotation, 0) * wall.length
          : wall.surface;
        return {
          enabled: true,
          length: wall.length,
          surface: wallSurface,
          lengthDeveloped: wall.length,
          surfaceDeveloped: wallSurface,
        };
      }

      if (annotation.height) {
        // « U inversé »: both side faces + the top face.
        const sectionM = isInvertedUWall(annotation)
          ? getInvertedUSectionLength(annotation, parseFloat(annotation.height))
          : parseFloat(annotation.height);
        totalSurfacePx = mainMetrics.lengthPx * (sectionM / meterByPx);
      }
    }

    const result = {
      enabled: true,
      length: totalLengthPx * meterByPx,
      surface: Math.max(0, totalSurfacePx) * (meterByPx * meterByPx),
    };

    // Stairs guideLine: developed surface = treads (planar footprint, cuts
    // already subtracted) + risers (Σ nosing length × riser height), and
    // developed length = Σ nosing lengths (nez de marches). The stairs path
    // writes no per-vertex offsets, so the ramp block below stays off.
    const stairsGuideLine =
      annotation.type === "POLYGON"
        ? findStairsGuideLine(annotation.guideLines)
        : null;
    if (stairsGuideLine) {
      const layout = getGuideLineStairsLayout({
        guideLine: stairsGuideLine,
        polygonPts: points,
        cuts: (annotation.cuts || []).map((c) => c?.points || []),
        meterByPx,
      });
      if (layout) {
        let nosingsLengthM = 0;
        let risersSurface = 0;
        layout.nosings.forEach((nosing) => {
          nosingsLengthM += nosing.lengthM;
          risersSurface += nosing.lengthM * layout.riserH;
        });
        result.surfaceDeveloped = result.surface + risersSurface;
        result.lengthDeveloped = nosingsLengthM;
      }
    }

    // When per-vertex offsets are present (sloped top face), expose the
    // developed top-face surface as a separate field. The planar `surface`
    // above is left untouched so existing readers see no behavior change for
    // offset-free annotations and the planar footprint metric remains
    // available for offset-bearing annotations too.
    // isoHeightLines slope the top face through the partition even when every
    // ring offset is 0, so they force the developed-surface path too.
    // profileLines (3D shell) COEXIST with iso lines: when both are present
    // the triangulation merges the iso chords into the shell constraint set —
    // same rule as the 3D build and useAnnotationsV2.
    const hasProfileLines = annotation?.profileLines?.some(
      (l) => l?.points?.length >= 2
    );
    const hasIsoHeightLines = annotation?.isoHeightLines?.some(
      (l) => l?.points?.length >= 2
    );
    // Prism (POLYGON with a height, the solid of extrudeClosedShape): its
    // developed surface is the area of ALL its faces — top + bottom + the
    // side faces, those of hidden segments left out (they are not built).
    // The planar `surface` stays the footprint. A stairs polygon ignores its
    // height (surface only, like the 3D build).
    const prismHeight =
      annotation.type === "POLYGON" && !stairsGuideLine
        ? Math.max(0, Number(annotation.height) || 0)
        : 0;
    // « Fosse »: the prism without its top face — the top is not counted.
    const openTop = prismHeight > 0 && isOpenTopPrism(annotation);
    // Inner zones moved as blocks (innerLines/utils/computeInnerLineZones):
    // the risers of their steps count in the developed surface, even on a
    // polygon with no other height.
    const hasInnerZoneSteps =
      annotation.type === "POLYGON" &&
      Boolean(annotation.innerLineZones?.some((zone) => zone.delta !== 0));
    if (
      closeLine &&
      (hasPerVertexZOffsets(annotation) ||
        hasIsoHeightLines ||
        hasProfileLines ||
        hasInnerZoneSteps)
    ) {
      const cutEntries = (annotation.cuts || [])
        .map((c) => ({
          ring: (c?.points || []).filter((p) => p && typeof p.x === "number"),
          hiddenSegmentsIdx: c?.hiddenSegmentsIdx || [],
        }))
        .filter((entry) => entry.ring.length >= 3);
      const cutsRings = cutEntries.map((entry) => entry.ring);
      // Side faces of the prism, indexed on the expanded rings triangulated
      // below (same expansion, x / y scaled only).
      const sideSegments =
        prismHeight > 0
          ? {
              contour: getPrismSideSegments(
                points,
                annotation.hiddenSegmentsIdx || []
              ),
              holes: cutEntries.map((entry) =>
                getPrismSideSegments(entry.ring, entry.hiddenSegmentsIdx)
              ),
            }
          : null;
      const innerPts = (annotation.innerPoints || []).filter(
        (p) => p && typeof p.x === "number"
      );
      const scaleRing = (ring) =>
        (ring || []).map((p) => ({ x: p.x * meterByPx, y: p.y * meterByPx }));
      // x/y are in pixels while offsetTop is already in meters. Scale the
      // contour to meters and pass unitScale=1 so all three axes share units —
      // otherwise the slope's vertical component is under-scaled by meterByPx
      // and the developed surface collapses to the flat footprint.
      const toMeters = (ring) =>
        (ring || []).map((p) => ({
          ...p,
          x: p.x * meterByPx,
          y: p.y * meterByPx,
        }));
      // Expand S-C-S arcs into sampled segments (with offsetTop / offsetBottom
      // interpolated along the arc) BEFORE triangulating — exactly as the 3D
      // mesh builder does. Otherwise rounded corners collapse onto their chord
      // polygon here while the planar `surface` above counts their full curved
      // footprint, breaking the invariant developed >= projected.
      const tri = triangulateAnnotationGeometry({
        contour: toMeters(expandRingWithOffsets(points, ARC_SAMPLES, true)),
        holes: cutsRings.map((r) =>
          toMeters(expandRingWithOffsets(r, ARC_SAMPLES, true))
        ),
        innerPoints: toMeters(innerPts),
        height: prismHeight,
        sideSegments,
        openTop,
        verticalLift: 0,
        unitScale: 1,
        // Match the banded 3D ramp mesh so the developed surface is consistent.
        isoBandLevels: annotation?.guideLines?.some(
          (g) => g?.points?.length >= 2
        )
          ? ISO_BAND_LEVELS
          : 0,
        // Match the iso-chord partitioned 3D mesh (isoHeightLines). Chords
        // are scaled to meters like the rings; heights are already meters.
        isoPartition: hasIsoHeightLines
          ? {
              isoChords: annotation.isoHeightLines
                .filter((l) => l?.points?.length >= 2)
                .map((l) => ({
                  polyline: (l.points || [])
                    .filter((p) => typeof p?.x === "number")
                    .map((p) => ({ x: p.x * meterByPx, y: p.y * meterByPx })),
                  height: Number(l?.height) || 0,
                })),
            }
          : null,
        // Match the 3D faces folding on the inner lines (ids only: the rings
        // and the inner points carry them).
        innerGraph: annotation.innerLines?.length
          ? {
              edges: getInnerLineEdges(annotation),
              // Zones scaled to meters like the rings; deltas are meters.
              zones: hasInnerZoneSteps
                ? annotation.innerLineZones.map((zone) => ({
                    points: scaleRing(zone.points),
                    holes: (zone.holes || []).map(scaleRing),
                    delta: zone.delta,
                    side: zone.side,
                  }))
                : null,
            }
          : null,
        // Match the 3D shell (profileLines). Profiles scaled to meters like
        // the rings; per-vertex heights are already meters.
        shell: hasProfileLines
          ? {
              mode: getEffectiveShellMode(annotation),
              profiles: annotation.profileLines
                .filter((l) => l?.points?.length >= 2)
                .map((l) => ({
                  polyline: (l.points || [])
                    .filter((p) => typeof p?.x === "number")
                    .map((p) => ({
                      x: p.x * meterByPx,
                      y: p.y * meterByPx,
                      height: Number(p?.height) || 0,
                      // vertical-arc control flag (expanded in the shell
                      // triangulation)
                      ...(p?.type === "circle" ? { type: "circle" } : {}),
                    })),
                })),
            }
          : null,
      });
      result.surfaceDeveloped =
        (prismHeight > 0
          ? tri.areaTop + tri.areaBottom + tri.areaSides
          : tri.areaTop) + (tri.areaRisers || 0);

      // Developed perimeter: main contour (closed) + each cut ring (closed),
      // matching the planar `length` aggregation but in 3D.
      let lengthDeveloped = computeDevelopedPerimeter(
        points,
        meterByPx,
        true,
        annotation.hiddenSegmentsIdx || []
      );
      (annotation.cuts || []).forEach((cut) => {
        const cutPoints = (cut.points || []).filter(
          (p) => p && typeof p.x === "number"
        );
        if (cutPoints.length >= 3) {
          lengthDeveloped += computeDevelopedPerimeter(
            cutPoints,
            meterByPx,
            true,
            cut.hiddenSegmentsIdx || []
          );
        }
      });
      result.lengthDeveloped = lengthDeveloped;
    } else if (prismHeight > 0) {
      // Flat prism: two faces of the footprint (cuts subtracted) — the
      // bottom one only for a « Fosse » — + the visible perimeter (contour +
      // cuts, hidden segments left out) × height.
      result.surfaceDeveloped =
        (openTop ? 1 : 2) * result.surface + result.length * prismHeight;
    }

    // Height cuts (faces of a FLAT polygon at their own level — a podium, a
    // pit): the developed surface gains the risers of the steps, on the same
    // stepped build as the 3D mesh. The planar `surface` is unchanged (the
    // faces partition the footprint). Ignored where the 3D build ignores
    // them (slopes, iso lines, shells, stairs).
    if (
      closeLine &&
      annotation.type === "POLYGON" &&
      !stairsGuideLine &&
      !hasIsoHeightLines &&
      !hasProfileLines &&
      !hasPerVertexZOffsets(annotation) &&
      annotation.heightFaces?.some((f) => f.delta !== 0)
    ) {
      const scale = (ring) =>
        (ring || []).map((p) => ({ x: p.x * meterByPx, y: p.y * meterByPx }));
      const cutEntries = (annotation.cuts || [])
        .map((c) => ({
          ring: (c?.points || []).filter((p) => p && typeof p.x === "number"),
          hiddenSegmentsIdx: c?.hiddenSegmentsIdx || [],
        }))
        .filter((entry) => entry.ring.length >= 3);
      const tri = triangulateAnnotationGeometry({
        contour: scale(expandRingWithOffsets(points, ARC_SAMPLES, true)),
        holes: cutEntries.map((entry) =>
          scale(expandRingWithOffsets(entry.ring, ARC_SAMPLES, true))
        ),
        height: prismHeight,
        sideSegments:
          prismHeight > 0
            ? {
                contour: getPrismSideSegments(
                  points,
                  annotation.hiddenSegmentsIdx || []
                ),
                holes: cutEntries.map((entry) =>
                  getPrismSideSegments(entry.ring, entry.hiddenSegmentsIdx)
                ),
              }
            : null,
        openTop,
        verticalLift: 0,
        unitScale: 1,
        heightFaces: annotation.heightFaces.map((f) => ({
          points: scale(f.points),
          holes: (f.holes || []).map(scale),
          delta: f.delta,
          side: f.side,
        })),
      });
      if (tri.heightFacesApplied) {
        result.surfaceDeveloped =
          prismHeight > 0
            ? tri.areaTop + tri.areaBottom + tri.areaSides + tri.areaRisers
            : tri.areaTop + tri.areaRisers;
      }
    }

    // Layout lines (lignes de calepinage): Σ of the bars' lengths, in
    // meters — a POLYGON-only quantity ("C" main quantity key), kept apart
    // from the perimeter `length`.
    if (
      annotation.type === "POLYGON" &&
      Array.isArray(annotation.layoutLines) &&
      annotation.layoutLines.length > 0
    ) {
      const { outerRing, cutRings } = getLayoutLineRingsPx(annotation);
      result.layoutLength = annotation.layoutLines.reduce((acc, raw) => {
        const l = { ...LAYOUT_LINE_DEFAULTS, ...raw };
        if ((l.points?.length ?? 0) < 2) return acc;
        const layout = computeLayoutLineBars({
          linePoints: l.points,
          outerRing,
          cutRings,
          meterByPx,
          densityMode: l.densityMode,
          densityValue: l.densityValue,
          layoutAlign: l.layoutAlign,
          coverWholeSurface: l.coverWholeSurface,
        });
        return acc + (layout?.totalLengthM || 0);
      }, 0);
    }

    return result;
  } catch (globalError) {
    console.error("Critical error in getAnnotationQties:", globalError);
    return { enabled: false, error: true };
  }
}
