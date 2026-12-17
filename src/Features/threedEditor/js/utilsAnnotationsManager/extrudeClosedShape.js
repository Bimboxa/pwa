import {
  Shape,
  Path,
  ShapeGeometry,
  ExtrudeGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  Group,
  LineSegments,
  LineBasicMaterial,
  DoubleSide,
  ShapeUtils,
  Vector2,
} from "three";

import triangulateAnnotationGeometry, {
  ISO_BAND_LEVELS,
} from "Features/geometry/utils/triangulateAnnotationGeometry";
import {
  expandRingWithOffsets,
  adaptiveArcSamples,
} from "Features/geometry/utils/arcSampling";
import splitTJunctions from "Features/geometry/utils/splitTJunctions";
import isDegenerateRing from "Features/geometry/utils/isDegenerateRing";
import getPrismSideSegments from "Features/geometry/utils/getPrismSideSegments";
import extractPlanarSketchEdges from "Features/threedEditor/js/postfx/extractPlanarSketchEdges";
import { buildWallEdges } from "./extrudePolylineWall";
import buildGridEdgeLines from "./buildGridEdgeLines";
import { CREASE_TIE_EPS_DEG } from "Features/threedEditor/utils/getGridEdgeThresholdDeg";
import { buildView3dRunEdges, getWallEdgeLevels } from "./buildView3dEdgeLines";

// Angle-adaptive per-arc sampling (shared with getAnnotationQties' developed
// surface so mesh and quantities agree): a full circle reads as ~24 segments,
// short fillet arcs keep a handful of samples.
const ARC_SAMPLES = adaptiveArcSamples;

function getCircleInfo(p0, p1, p2) {
  const x1 = p0.x;
  const y1 = p0.y;
  const x2 = p1.x;
  const y2 = p1.y;
  const x3 = p2.x;
  const y3 = p2.y;

  const D = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  if (Math.abs(D) < 1e-9) return null;

  const Ux =
    (1 / D) *
    ((x1 ** 2 + y1 ** 2) * (y2 - y3) +
      (x2 ** 2 + y2 ** 2) * (y3 - y1) +
      (x3 ** 2 + y3 ** 2) * (y1 - y2));
  const Uy =
    (1 / D) *
    ((x1 ** 2 + y1 ** 2) * (x3 - x2) +
      (x2 ** 2 + y2 ** 2) * (x1 - x3) +
      (x3 ** 2 + y3 ** 2) * (x2 - x1));

  const center = { x: Ux, y: Uy };
  const radius = Math.hypot(x1 - Ux, y1 - Uy);
  const cp = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
  const isClockwise = cp < 0;
  const startAngle = Math.atan2(p0.y - center.y, p0.x - center.x);
  const endAngle = Math.atan2(p2.y - center.y, p2.x - center.x);
  return { center, radius, startAngle, endAngle, isClockwise };
}

function tracePath(path, points) {
  path.moveTo(points[0].x, points[0].y);
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const i0 = i % n;
    const i1 = (i + 1) % n;
    const p0 = points[i0];
    const p1 = points[i1];
    if (p0.type !== "circle" && p1.type === "circle") {
      const i2 = (i + 2) % n;
      const p2 = points[i2];
      const arc = getCircleInfo(p0, p1, p2);
      if (arc) {
        path.absarc(
          arc.center.x,
          arc.center.y,
          arc.radius,
          arc.startAngle,
          arc.endAngle,
          arc.isClockwise
        );
        i++;
        continue;
      }
    }
    path.lineTo(p1.x, p1.y);
  }
  path.closePath();
}

function hasPerVertexZ(points, holes, innerPoints) {
  const ringHas = (ring) =>
    (ring || []).some(
      (p) => (p?.offsetBottom ?? 0) !== 0 || (p?.offsetTop ?? 0) !== 0
    );
  return ringHas(points) || (holes || []).some(ringHas) || ringHas(innerPoints);
}

// ~12 "virtual" iso-height contour lines on the top surface (transverse to
// the slope / guideLine). Pure visualization — not stored on the annotation.
// The top surface is the (arc-expanded) contour minus holes, triangulated and
// sliced at evenly-spaced height levels (same count as the mesh banding).
const ISO_LEVELS = ISO_BAND_LEVELS;

function buildIsoHeightLines(expContour, expHoles, topZOf) {
  if (!expContour || expContour.length < 3) return null;
  const contourV2 = expContour.map((p) => new Vector2(p.x, p.y));
  const holesV2 = (expHoles || [])
    .filter((h) => h && h.length >= 3)
    .map((h) => h.map((p) => new Vector2(p.x, p.y)));
  let faces;
  try {
    faces = ShapeUtils.triangulateShape(contourV2, holesV2) || [];
  } catch {
    return null;
  }
  if (faces.length === 0) return null;
  const flat = [
    expContour,
    ...(expHoles || []).filter((h) => h && h.length >= 3),
  ].flat();
  const z = flat.map(topZOf);
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const v of z) {
    if (v < zMin) zMin = v;
    if (v > zMax) zMax = v;
  }
  if (!Number.isFinite(zMin) || !Number.isFinite(zMax) || zMax - zMin < 1e-4) {
    return null;
  }
  const positions = [];
  const LIFT = 0.004; // sit just above the surface to avoid z-fighting
  for (let li = 1; li <= ISO_LEVELS; li++) {
    const level = zMin + ((zMax - zMin) * li) / (ISO_LEVELS + 1);
    // Collect every triangle-edge crossing at this height, then emit ONE
    // straight segment per level (the farthest-apart pair). On a ramp an
    // iso contour is a straight line transverse to the slope, so this keeps
    // it a clean segment instead of a triangle-by-triangle jagged polyline.
    const hits = [];
    for (const f of faces) {
      const tri = [flat[f[0]], flat[f[1]], flat[f[2]]];
      const tz = [z[f[0]], z[f[1]], z[f[2]]];
      for (let e = 0; e < 3; e++) {
        const a = tri[e];
        const b = tri[(e + 1) % 3];
        const da = tz[e] - level;
        const db = tz[(e + 1) % 3] - level;
        if ((da < 0 && db < 0) || (da > 0 && db > 0)) continue;
        if (da === 0 && db === 0) continue;
        const t = da / (da - db);
        if (!Number.isFinite(t)) continue;
        hits.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    if (hits.length < 2) continue;
    let p0 = hits[0];
    let p1 = hits[1];
    let best = -1;
    for (let i = 0; i < hits.length; i++) {
      for (let j = i + 1; j < hits.length; j++) {
        const d = (hits[i].x - hits[j].x) ** 2 + (hits[i].y - hits[j].y) ** 2;
        if (d > best) {
          best = d;
          p0 = hits[i];
          p1 = hits[j];
        }
      }
    }
    positions.push(p0.x, p0.y, level + LIFT, p1.x, p1.y, level + LIFT);
  }
  if (positions.length === 0) return null;
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return new LineSegments(
    g,
    new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
  );
}

// Black planar-outline edges for the iso-chord partition path: each iso strip
// is one planar face, so coalescing coplanar facets yields exactly the fold
// edges on the iso lines + the contour (no triangulation diagonals). Same
// approach as extrudePolylineWall's buildWallEdges. The 1° seam threshold
// removes near-coplanar construction seams (wall quads along a straight
// contour side) while keeping the gentle folds between adjacent iso strips.
const SKETCH_SEAM_DIHEDRAL_DEG = 1;

function buildSketchEdges(geometry) {
  const positions = extractPlanarSketchEdges(geometry, {
    seamDihedralDeg: SKETCH_SEAM_DIHEDRAL_DEG,
  });
  if (!positions?.length) return null;
  const deduped = [];
  const seen = new Set();
  const q = (v) => Math.round(v * 1e4);
  for (let i = 0; i + 5 < positions.length; i += 6) {
    const a = `${q(positions[i])},${q(positions[i + 1])},${q(positions[i + 2])}`;
    const b = `${q(positions[i + 3])},${q(positions[i + 4])},${q(positions[i + 5])}`;
    const key = a <= b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (let k = 0; k < 6; k++) deduped.push(positions[i + k]);
  }
  if (deduped.length === 0) return null;
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(deduped, 3));
  return new LineSegments(
    g,
    new LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5 })
  );
}

// White iso lines built from the mesh's own iso-band segments
// ([ax,ay,az, bx,by,bz, ...] in local space). Lifted slightly above the
// surface to avoid z-fighting. These are the band boundaries themselves, so
// the lines stay regular and aligned along the whole ramp.
function buildIsoLinesFromSegments(segments, color = 0xffffff) {
  if (!segments || segments.length === 0) return null;
  const LIFT = 0.004;
  const positions = [];
  for (const s of segments) {
    positions.push(s[0], s[1], s[2] + LIFT, s[3], s[4], s[5] + LIFT);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return new LineSegments(
    g,
    new LineBasicMaterial({ color, transparent: true, opacity: 0.9 })
  );
}

// Crease threshold of the black outline (DEFAULT_CREASE_THRESHOLD_DEG): a
// break point folding more than this already has its edge in the outline.
const OUTLINE_CREASE_DEG = 15;

// Vertical black edges standing on the break points of a prism
// (getPrismSideSegments.breakPoints, ring points flagged `isBreak`): a break
// in the middle of a straight side, on a gentle fold. `maxFoldDeg` leaves out
// the breaks the outline already draws (Infinity: all of them). Tagged
// isGridEdge / "VERTEX": they follow the Wireframe visibility, are never
// re-thresholded (applyWireframeSettings rebuilds "EDGES" lines only) and are
// dropped by a CSG carve.
function buildVertexEdgeLines(rings, height, verticalLift, maxFoldDeg) {
  const positions = [];
  for (const ring of rings) {
    for (const { index, foldDeg } of ring.breakPoints) {
      if (!(foldDeg < maxFoldDeg)) continue;
      const p = ring.points[index];
      const bottom = verticalLift + (p.offsetBottom ?? 0);
      positions.push(
        p.x,
        p.y,
        bottom,
        p.x,
        p.y,
        bottom + height + (p.offsetTop ?? 0)
      );
    }
  }
  if (positions.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const lines = new LineSegments(
    geometry,
    new LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5 })
  );
  lines.userData = { isGridEdge: true, gridEdgeKind: "VERTEX" };
  lines.raycast = () => {};
  return lines;
}

export default function extrudeClosedShape(
  points,
  height,
  material,
  holes,
  verticalLift = 0,
  innerPoints = [],
  options = {}
) {
  if (!points || points.length < 3) return null;

  // A hole without area (every point at the same place, aligned points)
  // carves nothing and makes earcut throw: dropped here, once, for every
  // path below (flat Shape, per-vertex Z, view3d edges, T-junction split).
  // The hidden segments of the holes follow the same filter.
  const keptHoles = (holes || []).map((ring) => !isDegenerateRing(ring));
  const holesHiddenSegmentsIdx = (options.cutsHiddenSegmentsIdx || []).filter(
    (_, i) => keptHoles[i]
  );
  holes = (holes || []).filter((_, i) => keptHoles[i]);

  const isExtruded = height && height > 0;
  const group = new Group();

  // Prism sides (options.prismSides: POLYGON with a height, footprint of a
  // thick wall): the side faces of hidden segments are not built, and a
  // break point (ring point flagged `isBreak`) gets its vertical edge and
  // keeps the side faces it separates apart (face labels →
  // geometry.userData.triParts, read by the Pinceau).
  const prismRings =
    isExtruded && options.prismSides
      ? [
          getPrismSideSegments(points, options.hiddenSegmentsIdx),
          ...holes.map((ring, i) =>
            getPrismSideSegments(ring, holesHiddenSegmentsIdx[i])
          ),
        ]
      : null;
  const sideSegments = prismRings
    ? { contour: prismRings[0], holes: prismRings.slice(1) }
    : null;
  // The side faces need their own quads: ExtrudeGeometry builds them all,
  // in an order that cannot be mapped back to the drawn segments.
  const isSegmentedPrism = Boolean(
    prismRings?.some((ring) => ring.hidden.size > 0 || ring.hasLabels)
  );

  // "Affichage 3D" of a SOLO business object link (options.view3d, see
  // businessObjects/utils/templateView3d): fat lines along the rings (outer
  // contour + holes) at the top and / or bottom level — `outline` of a
  // POLYGON (top face), `topEdge` / `bottomEdge` of a CM wall footprint
  // (options.wallEdges) — and the solid skipped when `surface` is false.
  // Same z convention as triangulateAnnotationGeometry (per-vertex path) /
  // the flat Shape path (offsets all 0 there).
  const view3d = options.view3d ?? null;
  const withSurface = view3d?.surface !== false;
  const edgeLevels = options.wallEdges
    ? getWallEdgeLevels(view3d)
    : view3d?.outline
      ? ["top"]
      : [];
  if (edgeLevels.length > 0) {
    const rings = [points, ...(holes || [])]
      .filter((ring) => ring && ring.length >= 3)
      .map((ring) => expandRingWithOffsets(ring, ARC_SAMPLES, true));
    const h = isExtruded ? height : 0;
    group.add(
      ...buildView3dRunEdges(
        rings.map((ring) => ({ points: ring, closed: true })),
        {
          levels: edgeLevels,
          zOf: {
            top: (p) =>
              verticalLift + h + (p.offsetBottom ?? 0) + (p.offsetTop ?? 0),
            bottom: (p) => verticalLift + (p.offsetBottom ?? 0),
          },
          color: material.color.getHex(),
          resolution: options.resolution,
        }
      )
    );
  }
  if (!withSurface) return group;

  // Fast path: no per-vertex offsets. Use the original Shape + ShapeGeometry /
  // ExtrudeGeometry construction (zero behavior change for existing data).
  // Per-vertex-Z path uses the shared triangulation utility — same util used by
  // getAnnotationQties, so visuals and quantities stay consistent.
  // The presence of innerPoints (Steiner points) forces the per-vertex-Z path
  // even if no offsets are set yet — otherwise the fast Shape/ExtrudeGeometry
  // path would silently drop them, which is confusing during authoring.
  const hasInnerPoints = Array.isArray(innerPoints) && innerPoints.length > 0;
  // Iso chords force the per-vertex-Z path even when every ring offset is 0:
  // the chord heights only exist in the partition (contour vertices keep
  // their own offsets), so the flat Shape path would silently ignore them.
  const hasIsoChords =
    Array.isArray(options.isoHeightChords) &&
    options.isoHeightChords.length > 0;
  // Shell profiles (profileLines) force the per-vertex-Z path too: the shell
  // heights live in the profiles, not on the ring offsets.
  const hasShell = (options.shell?.profiles?.length ?? 0) > 0;
  // Inner lines force it as well, even flat: the lines are mesh edges (faces
  // selectable one by one) and drawn on the surface.
  const hasInnerEdges = (options.innerEdges?.length ?? 0) > 0;
  const isPerVertexZPath =
    hasPerVertexZ(points, holes, innerPoints) ||
    hasInnerPoints ||
    hasIsoChords ||
    hasShell ||
    hasInnerEdges;

  // « Fosse » (options.openTop): the prism without its top face. Built by
  // the shared triangulation too — ExtrudeGeometry cannot leave a cap out.
  const isOpenTop = Boolean(isExtruded && options.openTop);
  // « U inversé » (options.openBottom): the prism without its bottom face.
  const isOpenBottom = Boolean(isExtruded && options.openBottom);

  // Height cuts (options.heightFaces): faces of a FLAT polygon at their own
  // level — stepped build of the shared triangulation (ignored on the
  // per-vertex-Z path: slopes, shells, iso lines).
  const hasHeightFaces =
    !isPerVertexZPath && (options.heightFaces?.length ?? 0) > 0;

  let geometry;
  let heightFacesApplied = false;
  if (
    !isPerVertexZPath &&
    !isSegmentedPrism &&
    !isOpenTop &&
    !isOpenBottom &&
    !hasHeightFaces
  ) {
    const shape = new Shape();
    tracePath(shape, points);
    if (holes && holes.length) {
      holes.forEach((holePoints) => {
        if (!holePoints || holePoints.length < 3) return;
        const hole = new Path();
        tracePath(hole, [...holePoints].reverse());
        shape.holes.push(hole);
      });
    }
    geometry = isExtruded
      ? new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
      : new ShapeGeometry(shape);
    geometry.translate(0, 0, verticalLift);
  } else {
    const expContour = expandRingWithOffsets(points, ARC_SAMPLES, true);
    const expHoles = (holes || []).map((h) =>
      expandRingWithOffsets(h, ARC_SAMPLES, true)
    );
    const tri = triangulateAnnotationGeometry({
      contour: expContour,
      holes: expHoles,
      innerPoints,
      height: isExtruded ? height : 0,
      verticalLift,
      isoBandLevels: options.isoLines ? ISO_LEVELS : 0,
      // isoHeightLines chords (local units): exact planar-strip partition of
      // the top face. Falls back internally to the interpolated-height earcut
      // path when the partition doesn't apply.
      isoPartition: options.isoHeightChords?.length
        ? { isoChords: options.isoHeightChords }
        : null,
      // Shell (profileLines): { mode: "DOME"|"TENT", profiles } — takes
      // precedence internally over isoPartition / banding.
      shell: hasShell ? options.shell : null,
      // Inner lines ([[idA, idB]] over the ring / innerPoints ids): faces
      // folding on the lines. Skipped internally under iso chords / a shell.
      // `innerZones`: the zones the lines delimit, moved as blocks (risers
      // between two zones).
      innerGraph: hasInnerEdges
        ? { edges: options.innerEdges, zones: options.innerZones ?? null }
        : null,
      // Prism sides: hidden side faces skipped, coplanar ones labelled.
      sideSegments,
      openTop: isOpenTop,
      openBottom: isOpenBottom,
      // The stepped build has no open bottom: not combined with it.
      heightFaces: hasHeightFaces && !isOpenBottom ? options.heightFaces : null,
      // Wall footprint: one quad per segment of the line (indices over
      // `points`, so only while the arc expansion added no point).
      capQuads: expContour.length === points.length ? options.capQuads : null,
    });
    // The stepped builds (height faces, inner zones) duplicate the vertices
    // along their steps: T-junctions are split below like for the holes.
    heightFacesApplied = Boolean(
      tri.heightFacesApplied || tri.innerStepsApplied
    );
    geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(tri.positions, 3)
    );
    geometry.setIndex(Array.from(tri.indices));
    geometry.computeVertexNormals();
    if (tri.triLabels) geometry.userData.triParts = tri.triLabels;

    if (tri.isoPartitionApplied || tri.innerPartitionApplied) {
      // Fold edges on the iso lines + contour outlines (planar strips).
      const sketchEdges = buildSketchEdges(geometry);
      if (sketchEdges) group.add(sketchEdges);
    }

    if (tri.innerLineSegments?.length) {
      // Inner lines drawn on the surface, also between coplanar faces (a
      // flat polygon has no fold for the sketch edges to pick).
      const innerLines = buildIsoLinesFromSegments(
        tri.innerLineSegments,
        0x000000
      );
      if (innerLines) group.add(innerLines);
    }

    if (tri.shellProfileSegments?.length) {
      // Shell profile ridges drawn as white surface lines (like iso lines) —
      // the DOME top is smooth, so the profiles are the surface's structure.
      const ridgeLines = buildIsoLinesFromSegments(tri.shellProfileSegments);
      if (ridgeLines) group.add(ridgeLines);
    }

    if (options.isoLines) {
      // Prefer the mesh's own iso-band segments (regular, surface-aligned).
      // Fall back to the standalone retriangulation when banding didn't apply
      // (holes, Steiner points, non-monotone rails).
      let isoLines = buildIsoLinesFromSegments(tri.isoSegments);
      if (!isoLines) {
        const h = isExtruded ? height : 0;
        isoLines = buildIsoHeightLines(
          expContour,
          expHoles,
          (p) => verticalLift + h + (p.offsetBottom ?? 0) + (p.offsetTop ?? 0)
        );
      }
      if (isoLines) group.add(isoLines);
    }
  }

  // earcut bridges the holes to the contour and merges the bridges with the
  // aligned hole edges on one side only, leaving T-junctions on the caps:
  // EdgesGeometry and the hatch band would then draw a line joining the holes.
  if (holes?.length || heightFacesApplied) geometry = splitTJunctions(geometry);

  // DoubleSide for both flat and extruded paths: pixelToWorld inverts Y which
  // flips winding, and polygons-with-holes can produce inconsistent normals
  // (especially in the per-vertex-Z path), leaving some faces invisible from
  // the user's viewpoint. DoubleSide trades a bit of depth stability during
  // rotation for predictable visibility from any angle.
  material.side = DoubleSide;
  const solidMesh = new Mesh(geometry, material);
  // Tag the fill mesh so the CSG / subtraction pipeline can locate the solid
  // geometry inside the returned Group (which also holds edges / iso lines).
  solidMesh.userData = { ...(solidMesh.userData ?? {}), role: "SOLID" };
  group.add(solidMesh);

  // Black outline only on the flat fast path, where the mesh is planar and
  // EdgesGeometry yields a clean stroke-like border. On the per-vertex-Z path
  // (ramps / sloped surfaces) EdgesGeometry would emit nearly every internal
  // triangulation diagonal (1° default threshold) — a noisy black web. There,
  // the lit shading provides the silhouette and the white iso lines structure
  // the surface, so the edges are dropped.
  //
  // `options.wallEdges` (POLYLINE / STRIP footprints extruded as walls): use
  // the same edge rule as the PX-width walls of extrudePolylineWall —
  // coplanar-face coalescing + suppression of construction seams below the
  // wall dihedral threshold (15°), so the facets of a sampled arc no longer
  // draw a vertical line each (EdgesGeometry's 1° default drew all of them).
  // Lines are tagged WALL_PLANAR: visibility-only under the "Wireframe"
  // settings (like PX walls) and rebuilt with the same rule after a CSG carve.
  if (!isPerVertexZPath && options.wallEdges && isExtruded) {
    const edges = buildWallEdges(geometry);
    // Runtime ref for the carve / Wireframe passes (tagWallEdges replaces
    // userData wholesale, so set it after the build).
    edges.userData.sourceMesh = solidMesh;
    group.add(edges);
  } else if (!isPerVertexZPath) {
    // Tagged so the carve pipeline can strip and rebuild the outline from the
    // carved geometry — see subtractAnnotationGeometries. Built at the
    // current Wireframe threshold (options.gridEdgeThresholdDeg) so the
    // sampled arcs of a circle POLYGON / DISC follow the « maillage » toggle
    // without a rebuild.
    group.add(
      buildGridEdgeLines(geometry, {
        thresholdDeg: options.gridEdgeThresholdDeg ?? 1,
        sourceMesh: solidMesh,
      })
    );
  }

  // Edges of the break points — after the outline: the carve / cut passes
  // read the kind of the FIRST grid-edge line they find. Where an outline is
  // drawn it already holds the breaks folding past the crease threshold; a
  // per-vertex-Z prism has no outline, every break gets its edge.
  const vertexEdges = prismRings
    ? buildVertexEdgeLines(
        prismRings,
        height,
        verticalLift,
        isPerVertexZPath ? Infinity : OUTLINE_CREASE_DEG + CREASE_TIE_EPS_DEG
      )
    : null;
  if (vertexEdges) group.add(vertexEdges);

  return group;
}
