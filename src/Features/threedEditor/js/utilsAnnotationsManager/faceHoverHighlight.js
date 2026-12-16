// Face-level hover highlight for the 3D viewer (SketchUp-like).
//
// Instead of recoloring the whole annotation on hover, we highlight only the
// "face" under the cursor: the raycast-hit triangle plus every adjacent
// triangle reachable across shared edges whose DIHEDRAL angle stays below the
// current threshold. The face is drawn by a transient overlay Mesh (child of
// the hit mesh) whose material renders a screen-space pattern of small blue
// dots over the original material. The same stipple, in another style, marks
// the selected faces of a mesh annotation (buildFaceStippleOverlay).
//
// The angle is checked between ADJACENT triangles (not against the seed), so a
// tessellated curved surface — a revolution lathe, a profile swept along a
// curve — is picked up as ONE coherent face while a real crease (a wall
// meeting a slab) still stops the grow. The threshold is the "Sélection de
// face" 3D view setting (threedEditor.faceSelectionAngleDeg).
//
// Lifecycle mirrors subSelectionHelpers: the caller builds/disposes the
// overlay when the hover key `(mesh.uuid, angleDeg, regionId)` changes.

import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";

import { SURFACE_LAYOUT_OVERLAY_DEPTH_OFFSET } from "Features/surfaceLayout/utils/getSurfaceLayoutLayer";
import getTriangleFaceLabels from "./getTriangleFaceLabels";

// Fallback dihedral tolerance (degrees) when the caller passes none.
export const DEFAULT_FACE_ANGLE_DEG = 25;

// Plane mode ({plane: true}) normal tolerance: triangles join while
// dot(seedNormal, triNormal) >= cos(TOLERANCE_RAD).
const TOLERANCE_RAD = 1e-2;

// Above this triangle count we skip the adjacency build entirely (revolution
// meshes can be huge) and fall back to a single-triangle region.
const MAX_TRIS_FOR_ADJACENCY = 100_000;

// Vertex-welding quantization (meters). Extrude-style geometries duplicate
// vertices per face; hashing positions at 0.1 mm is what makes edges "shared".
const WELD_PRECISION = 1e-4;

// Plane mode ({plane: true}): max distance (mesh-local meters) of a triangle
// vertex to the seed plane. Aligned with WELD_PRECISION — CSG intersection
// noise is well below this at building scale.
const PLANE_DIST_TOL = 1e-4;

// ---------------------------------------------------------------------------
// Adjacency cache
// ---------------------------------------------------------------------------

// geometry → { edgeToTris, triNormals, triCount, regionsByAngle,
// planeRegionOfTri }. WeakMap so entries are dropped when AnnotationsManager
// disposes/rebuilds geometries.
const adjacencyCache = new WeakMap();

function buildAdjacency(geometry) {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const triCount = Math.floor((index ? index.count : position.count) / 3);

  const vertIndex = index
    ? (t, c) => index.getX(3 * t + c)
    : (t, c) => 3 * t + c;

  // Weld vertices by quantized position so duplicated corners share an id.
  const vertIdByKey = new Map();
  const weldedId = (vi) => {
    const key = `${Math.round(position.getX(vi) / WELD_PRECISION)},${Math.round(
      position.getY(vi) / WELD_PRECISION
    )},${Math.round(position.getZ(vi) / WELD_PRECISION)}`;
    let id = vertIdByKey.get(key);
    if (id === undefined) {
      id = vertIdByKey.size;
      vertIdByKey.set(key, id);
    }
    return id;
  };

  const edgeToTris = new Map();
  const triNormals = new Float32Array(3 * triCount);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const va = vertIndex(t, 0);
    const vb = vertIndex(t, 1);
    const vc = vertIndex(t, 2);

    a.fromBufferAttribute(position, va);
    b.fromBufferAttribute(position, vb);
    c.fromBufferAttribute(position, vc);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    ab.cross(ac);
    // Degenerate (zero-area) triangles keep a zero normal → never join a
    // region (dot stays 0).
    if (ab.lengthSq() > 0) ab.normalize();
    triNormals[3 * t] = ab.x;
    triNormals[3 * t + 1] = ab.y;
    triNormals[3 * t + 2] = ab.z;

    const ids = [weldedId(va), weldedId(vb), weldedId(vc)];
    for (let e = 0; e < 3; e++) {
      const i0 = ids[e];
      const i1 = ids[(e + 1) % 3];
      const key = i0 < i1 ? `${i0}_${i1}` : `${i1}_${i0}`;
      let tris = edgeToTris.get(key);
      if (!tris) {
        tris = [];
        edgeToTris.set(key, tris);
      }
      tris.push(t);
    }
  }

  return {
    edgeToTris,
    triNormals,
    triCount,
    // Face labels of the break points (geometry.userData.triParts, null when
    // none): two triangles with different labels never share a region, even
    // coplanar — the same split as the Pinceau's part index.
    triLabels: getTriangleFaceLabels(geometry),
    // Dihedral partitions, keyed by angle threshold (degrees). Built lazily by
    // getAngleRegions, capped by MAX_CACHED_ANGLES.
    regionsByAngle: new Map(),
    // Separate stamp array for plane-mode regions, which is NOT a partition
    // (seed-relative) and therefore keeps its own lazy stamping.
    planeRegionOfTri: new Int32Array(triCount).fill(-1),
  };
}

// ---------------------------------------------------------------------------
// Dihedral-angle region partition
// ---------------------------------------------------------------------------

// The join predicate is carried by the EDGE (two triangles sharing an edge
// join when the angle between their normals is below the threshold), so
// "belongs to the same face" is a true equivalence relation: one union-find
// pass partitions the whole geometry exactly, and every later hover is a
// lookup. Regions are cached per angle; a couple of thresholds is all a
// slider drag needs to keep hot.
const MAX_CACHED_ANGLES = 3;

function getAngleRegions(cache, angleDeg) {
  const key = Math.round(angleDeg * 10) / 10;
  const cached = cache.regionsByAngle.get(key);
  if (cached) return cached;

  const { triCount, triNormals, edgeToTris, triLabels } = cache;
  const cosTol = Math.cos((Math.max(0, key) * Math.PI) / 180);

  const parent = new Int32Array(triCount);
  for (let t = 0; t < triCount; t++) parent[t] = t;
  const find = (t) => {
    let root = t;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root]]; // path halving
      root = parent[root];
    }
    return root;
  };
  // Always keep the SMALLER index as the root, so a region's id ends up being
  // its min triangle index (stable key for the hover overlay).
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (ra < rb) parent[rb] = ra;
    else parent[ra] = rb;
  };

  // Signed dot (no abs) so coincident opposite-facing triangles (e.g.
  // CSG-subtracted geometry) never merge. Degenerate triangles keep a zero
  // normal → dot 0 → never join.
  for (const tris of edgeToTris.values()) {
    if (tris.length < 2) continue;
    for (let i = 0; i < tris.length; i++) {
      const a = tris[i];
      for (let j = i + 1; j < tris.length; j++) {
        const b = tris[j];
        // A break point stands between them: two faces.
        if (triLabels && triLabels[a] !== triLabels[b]) continue;
        const dot =
          triNormals[3 * a] * triNormals[3 * b] +
          triNormals[3 * a + 1] * triNormals[3 * b + 1] +
          triNormals[3 * a + 2] * triNormals[3 * b + 2];
        if (dot >= cosTol) union(a, b);
      }
    }
  }

  const regionOfTri = new Int32Array(triCount);
  const trisByRegion = new Map();
  for (let t = 0; t < triCount; t++) {
    const root = find(t);
    regionOfTri[t] = root;
    let tris = trisByRegion.get(root);
    if (!tris) {
      tris = [];
      trisByRegion.set(root, tris);
    }
    tris.push(t);
  }

  const regions = { regionOfTri, trisByRegion };
  if (cache.regionsByAngle.size >= MAX_CACHED_ANGLES) {
    cache.regionsByAngle.delete(cache.regionsByAngle.keys().next().value);
  }
  cache.regionsByAngle.set(key, regions);
  return regions;
}

// Returns { regionId, tris } — the hit triangle plus every triangle of its
// face — or null when the geometry/faceIndex is unusable. `regionId` is stable
// for a given face (min tri index of the region) so callers can key the
// overlay on `${mesh.uuid}:${angleDeg}:${regionId}` and skip rebuilds while
// the cursor stays on the same face.
//
// `angleDeg` is the max dihedral angle joining two adjacent triangles: 0 keeps
// strictly coplanar facets together, 25 (the default setting) follows a
// revolution / swept surface across its facets without crossing a real crease.
//
// `plane: true` returns the UNION of two regions: every triangle lying on the
// seed triangle's plane (signed normal within TOLERANCE_RAD, all three
// vertices within PLANE_DIST_TOL of the plane) plus the seed's angle-based
// region. CSG-carved geometries (userData.hasSubtraction) need the plane
// sweep: boolean cuts leave T-junctions the vertex weld cannot bridge, so
// edge-adjacency fragments a FLAT carved surface into disconnected
// components. On a CURVED carved shell (a lathe) the plane sweep only matches
// the seed facet, but the angle walk still spans the shell (T-junctions only
// break edges bordering the cut) — hence the union covers both. Callers must
// use the same mode for hover and creation so what is highlighted is what
// gets created.
//
// Break points (geometry.userData.triParts, see getTriangleFaceLabels): in
// both modes a region never crosses a face label — the two faces a break
// point separates stay two regions, whatever the angle.
export function getFaceRegion(
  geometry,
  faceIndex,
  { plane = false, angleDeg = DEFAULT_FACE_ANGLE_DEG } = {}
) {
  if (!geometry?.isBufferGeometry) return null;
  const position = geometry.getAttribute("position");
  if (!position) return null;
  const index = geometry.getIndex();
  const triCount = Math.floor((index ? index.count : position.count) / 3);
  if (!(faceIndex >= 0 && faceIndex < triCount)) return null;

  if (triCount > MAX_TRIS_FOR_ADJACENCY) {
    return { regionId: faceIndex, tris: [faceIndex] };
  }

  let cache = adjacencyCache.get(geometry);
  if (!cache) {
    cache = buildAdjacency(geometry);
    adjacencyCache.set(geometry, cache);
  }

  if (plane) {
    const planeRegion = getPlaneRegion(geometry, faceIndex, cache);
    const { regionOfTri, trisByRegion } = getAngleRegions(cache, angleDeg);
    const angleId = regionOfTri[faceIndex];
    const angleTris = trisByRegion.get(angleId) || [faceIndex];
    const seen = new Uint8Array(cache.triCount);
    const tris = [];
    for (const t of planeRegion.tris) {
      if (!seen[t]) {
        seen[t] = 1;
        tris.push(t);
      }
    }
    for (const t of angleTris) {
      if (!seen[t]) {
        seen[t] = 1;
        tris.push(t);
      }
    }
    // Both component ids are min-tri-index roots (stable), so the combined
    // string keys the overlay cache just as deterministically.
    return { regionId: `${angleId}p${planeRegion.regionId}`, tris };
  }

  const { regionOfTri, trisByRegion } = getAngleRegions(cache, angleDeg);
  const regionId = regionOfTri[faceIndex];
  return { regionId, tris: trisByRegion.get(regionId) || [faceIndex] };
}

// Plane mode: O(triCount) sweep over the cached triangle normals, no
// adjacency walk. Signed dot against the seed normal (like the BFS) so
// coincident opposite-facing CSG triangles never join; the 3-vertex distance
// check rejects within-normal-tolerance triangles that merely cross the plane.
function getPlaneRegion(geometry, faceIndex, cache) {
  const position = geometry.getAttribute("position");
  const index = geometry.getIndex();
  const vertIndex = index
    ? (t, c) => index.getX(3 * t + c)
    : (t, c) => 3 * t + c;

  const { triNormals, planeRegionOfTri, triLabels } = cache;
  const seedLabel = triLabels ? triLabels[faceIndex] : 0;

  // Fast path: this face's plane region was already computed.
  const stamped = planeRegionOfTri[faceIndex];
  if (stamped >= 0) {
    const tris = [];
    for (let t = 0; t < planeRegionOfTri.length; t++) {
      if (planeRegionOfTri[t] === stamped) tris.push(t);
    }
    return { regionId: stamped, tris };
  }

  const seedNx = triNormals[3 * faceIndex];
  const seedNy = triNormals[3 * faceIndex + 1];
  const seedNz = triNormals[3 * faceIndex + 2];
  // Degenerate seed triangle (zero normal): single-tri region.
  if (seedNx === 0 && seedNy === 0 && seedNz === 0) {
    planeRegionOfTri[faceIndex] = faceIndex;
    return { regionId: faceIndex, tris: [faceIndex] };
  }

  const planeDist = (vi) =>
    seedNx * position.getX(vi) +
    seedNy * position.getY(vi) +
    seedNz * position.getZ(vi);
  const d = planeDist(vertIndex(faceIndex, 0));
  const cosTol = Math.cos(TOLERANCE_RAD);

  const region = [];
  for (let t = 0; t < planeRegionOfTri.length; t++) {
    // Other side of a break point: another face of the same plane.
    if (triLabels && triLabels[t] !== seedLabel) continue;
    const dot =
      seedNx * triNormals[3 * t] +
      seedNy * triNormals[3 * t + 1] +
      seedNz * triNormals[3 * t + 2];
    if (dot < cosTol) continue;
    if (
      Math.abs(planeDist(vertIndex(t, 0)) - d) > PLANE_DIST_TOL ||
      Math.abs(planeDist(vertIndex(t, 1)) - d) > PLANE_DIST_TOL ||
      Math.abs(planeDist(vertIndex(t, 2)) - d) > PLANE_DIST_TOL
    ) {
      continue;
    }
    region.push(t);
  }
  if (!region.includes(faceIndex)) region.push(faceIndex);

  const regionId = Math.min(...region);
  for (const t of region) planeRegionOfTri[t] = regionId;

  return { regionId, tris: region };
}

// ---------------------------------------------------------------------------
// Stipple material (screen-space dots)
// ---------------------------------------------------------------------------

// Active clipping planes for overlay materials — same pattern as
// applyAnnotationMaterialState.setHighlightClippingPlanes. The array is the
// shared clippingManager.planes reference, so plane drags apply live; only
// enable/disable needs the setter. The setter syncs the live HOVER overlay;
// the other stipple overlays (selected faces) live in an annotation tree and
// follow ClippingManager's own traversals — they only read the planes here
// when created.
let _clippingPlanes = null;
let _liveOverlayMaterial = null;

function syncMaterialClipping(mat) {
  if (!mat) return;
  const next =
    _clippingPlanes && _clippingPlanes.length ? _clippingPlanes : null;
  if (mat.clippingPlanes === next) return;
  // the plane COUNT is a shader #define (global plane + base map slabs)
  const prevCount = mat.clippingPlanes?.length ?? 0;
  const nextCount = next?.length ?? 0;
  mat.clippingPlanes = next;
  if (prevCount !== nextCount) mat.needsUpdate = true;
}

export function setFaceHoverClippingPlanes(planes) {
  _clippingPlanes = planes || null;
  syncMaterialClipping(_liveOverlayMaterial);
}

// Look of the hover stipple: small blue dots over a faint blue wash, on a
// 6 px screen grid. Other overlays (a selected face) pass their own style.
// gridOffsetPx shifts the grid: 3 (half a cell) puts the dots between those
// of an unshifted stipple, so two overlays on one face interleave.
export const FACE_HOVER_STIPPLE = Object.freeze({
  color: 0x2196f3,
  baseAlpha: 0.1,
  dotAlpha: 0.85,
  gridOffsetPx: 0,
  toneMapped: true,
  renderOrder: 998, // under the 999 sub-selection helpers
});

const toGlslFloat = (value) => Number(value).toFixed(3);

// Fresh material per overlay (a shared singleton could get dispose()d by the
// AnnotationsManager cleanup traverse since the overlay lives inside the
// annotation object tree). The compiled program is still shared across
// overlays of the same style via customProgramCacheKey.
function createStippleMaterial(style) {
  const { color, baseAlpha, dotAlpha, gridOffsetPx, toneMapped } = {
    ...FACE_HOVER_STIPPLE,
    ...style,
  };
  const mat = new MeshBasicMaterial({
    color,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: DoubleSide,
    toneMapped,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  syncMaterialClipping(mat);
  const base = toGlslFloat(baseAlpha);
  const dot = toGlslFloat(dotAlpha);
  const offset = toGlslFloat(gridOffsetPx);
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `#include <dithering_fragment>
       vec2 stippleCell = mod(gl_FragCoord.xy + ${offset}, 6.0);
       float stippleDist = length(stippleCell - 3.0);
       float stippleDot = 1.0 - smoothstep(0.9, 2.1, stippleDist);
       gl_FragColor.a = mix(${base}, ${dot}, stippleDot);`
    );
  };
  // three shares ONE compiled program per cache key and never compares the
  // onBeforeCompile output: the key must carry every value baked above (the
  // color is a uniform, toneMapped is part of three's own key).
  const programKey = `faceStipple:${base}:${dot}:${offset}`;
  mat.customProgramCacheKey = () => programKey;
  return mat;
}

// ---------------------------------------------------------------------------
// Overlay mesh
// ---------------------------------------------------------------------------

// Builds a stipple overlay Mesh for the given triangle subset (null: every
// triangle of `mesh`), in mesh-LOCAL coordinates. The caller adds it as a
// child of `mesh` (identity transform → inherits all parent transforms;
// AnnotationsManager rebuild/dispose traversals remove it automatically with
// the annotation).
export function buildFaceStippleOverlay(
  mesh,
  tris,
  style = FACE_HOVER_STIPPLE
) {
  const geometry = mesh?.geometry;
  const position = geometry?.getAttribute("position");
  if (!position) return null;
  const index = geometry.getIndex();
  const triCount = (index ? index.count : position.count) / 3;
  const triIndices = tris ?? Array.from({ length: triCount }, (_, t) => t);
  if (!triIndices.length) return null;
  const vertIndex = index
    ? (t, c) => index.getX(3 * t + c)
    : (t, c) => 3 * t + c;

  const positions = new Float32Array(9 * triIndices.length);
  let offset = 0;
  for (const t of triIndices) {
    for (let c = 0; c < 3; c++) {
      const vi = vertIndex(t, c);
      positions[offset++] = position.getX(vi);
      positions[offset++] = position.getY(vi);
      positions[offset++] = position.getZ(vi);
    }
  }

  const overlay = buildStippleOverlayFromPositions(positions, style);
  // A source drawn with a depth offset of its own (plates of a surface
  // layout, buildMesh3dAnnotationObject) would cover the overlay.
  if (overlay && mesh.material?.polygonOffset) {
    overlay.material.polygonOffsetFactor =
      SURFACE_LAYOUT_OVERLAY_DEPTH_OFFSET.factor;
    overlay.material.polygonOffsetUnits =
      SURFACE_LAYOUT_OVERLAY_DEPTH_OFFSET.units;
  }
  return overlay;
}

// Builds a stipple overlay Mesh from a flat triangle soup
// [ax, ay, az, bx, by, bz, cx, cy, cz, …] (9 numbers per triangle, a
// Float32Array is used as is — not copied), in the coordinates of the parent
// the caller adds it to. Used for faces that are not a triangle subset of an
// existing mesh (the brush preview of a face to paint, a painted face). Same
// tags as buildFaceStippleOverlay: invisible to raycasts, snap, export.
export function buildStippleOverlayFromPositions(
  positions,
  style = FACE_HOVER_STIPPLE
) {
  if (!positions || positions.length < 9) return null;
  const array =
    positions instanceof Float32Array
      ? positions
      : Float32Array.from(positions);

  const overlayGeometry = new BufferGeometry();
  overlayGeometry.setAttribute("position", new BufferAttribute(array, 3));

  const overlay = new Mesh(overlayGeometry, createStippleMaterial(style));
  overlay.userData.isHoverOverlay = true;
  // Invisible to raycasts — polygonOffset doesn't move geometry, so without
  // this the coplanar overlay would shadow the source mesh on the next hit.
  overlay.raycast = () => {};
  overlay.renderOrder = style?.renderOrder ?? FACE_HOVER_STIPPLE.renderOrder;
  return overlay;
}

// The hover overlay (blue dots) of the triangle subset `tris` of `mesh`.
export function buildFaceHoverOverlay(mesh, tris) {
  if (!tris?.length) return null;
  const overlay = buildFaceStippleOverlay(mesh, tris, FACE_HOVER_STIPPLE);
  if (overlay) _liveOverlayMaterial = overlay.material;
  return overlay;
}

// The hover overlay of SEVERAL whole meshes sharing one local frame (the
// face meshes of a smooth surface of a mesh annotation, siblings with no
// transform of their own — getMesh3dObjectSurfaces): one stipple over all of
// them, in that frame. The caller adds it as a child of one of the meshes.
export function buildMeshesHoverOverlay(meshes) {
  const positions = [];
  for (const mesh of meshes ?? []) {
    const position = mesh?.geometry?.getAttribute("position");
    if (!position) continue;
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i++) {
      const vi = index ? index.getX(i) : i;
      positions.push(position.getX(vi), position.getY(vi), position.getZ(vi));
    }
  }
  const overlay = buildStippleOverlayFromPositions(
    positions,
    FACE_HOVER_STIPPLE
  );
  if (!overlay) return null;
  if (meshes[0]?.material?.polygonOffset) {
    overlay.material.polygonOffsetFactor =
      SURFACE_LAYOUT_OVERLAY_DEPTH_OFFSET.factor;
    overlay.material.polygonOffsetUnits =
      SURFACE_LAYOUT_OVERLAY_DEPTH_OFFSET.units;
  }
  _liveOverlayMaterial = overlay.material;
  return overlay;
}

// Tolerates an overlay already orphaned by an AnnotationsManager rebuild
// (double-dispose is safe in three).
export function disposeFaceHoverOverlay(overlay) {
  if (!overlay) return;
  overlay.parent?.remove(overlay);
  overlay.geometry?.dispose();
  overlay.material?.dispose();
  if (_liveOverlayMaterial === overlay.material) _liveOverlayMaterial = null;
}
