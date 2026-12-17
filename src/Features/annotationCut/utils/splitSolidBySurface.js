import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Ray,
  Vector3,
} from "three";
import {
  Brush,
  Evaluator,
  HOLLOW_INTERSECTION,
  HOLLOW_SUBTRACTION,
} from "three-bvh-csg";
import { MeshBVH } from "three-mesh-bvh";

import { sanitizeGeometry, weldSoupPositions } from "./splitSolidByBrush.js";

// « Couper » with an OPEN surface as the cutter (a curved or multi-segment
// sheet wall, a swept sheet, an open mesh). An open surface has no inside, so
// no boolean applies as such:
//
//   1. the SKIN of the host is split along the surface (the two hollow
//      booleans of three-bvh-csg together give back every triangle of the
//      host, split along the surface — their inside / outside sorting, wrong
//      for an open brush, is ignored);
//   2. the CAP is the part of the surface inside the host (the host is closed:
//      that sorting is reliable);
//   3. the split skin falls into connected components — two triangles are
//      linked when they share a vertex that is NOT on the surface;
//   4. each component lies on the + or the - side of the surface (the side
//      its triangles leave the cut curve on);
//   5. "inside" = the + components and the cap flipped, "outside" = the -
//      components and the cap.
//
// Where the surface lies flush ON a face of the host (the riser of a
// staircase against the side of a wall), that part of the skin belongs to the
// piece the host is behind it — told by the two normals — and the surface
// there is no cap: the skin already closes the piece.
//
// The surface is made to reach `overshoot` (m) past its boundary for the
// computation only: a boundary lying flush in a face of the host (the foot of
// a wall on the underside of the host) would not split that face reliably.
// That margin lies outside the host whenever the surface goes through it, so
// the cut itself stays on the surface.
//
// Only three + three-bvh-csg + three-mesh-bvh: runs in node tests.

const WELD_M = 1e-4;
// A skin vertex this close to the surface (m) is ON the cut curve.
const ON_SURFACE_M = 5e-4;
// How far from the cut curve (m) the side of a skin triangle is probed.
const PROBE_M = 2e-3;
// A component whose minority side weighs more than this is on BOTH sides:
// the surface stops inside the host.
const MIXED_RATIO = 0.05;
// A skin triangle whose three vertices are on the surface, and whose centre
// is this close to it (m), lies IN the surface; farther, it is a sliver along
// the cut curve, on the side its centre is.
const IN_SURFACE_M = 2e-5;
// A cap triangle whose centre is this close to the skin of the host (m) and
// that is parallel to it lies ON it: no cap there.
const CAP_ON_SKIN_M = 1e-4;
const CAP_ON_SKIN_MIN_DOT = 0.9;

// Skewed directions: a parity ray along an axis would graze the faces and
// edges of an axis-aligned host.
const PARITY_DIRECTIONS = [
  new Vector3(0.3713, 0.5571, 0.7428).normalize(),
  new Vector3(-0.6247, 0.3123, 0.7156).normalize(),
  new Vector3(0.2182, -0.8729, 0.4364).normalize(),
];

function countCrossings(bvh, origin, direction) {
  const hits = bvh
    .raycast(new Ray(origin, direction), DoubleSide)
    .map((hit) => hit.distance)
    .sort((a, b) => a - b);
  // A ray through an edge shared by two triangles hits both.
  let count = 0;
  let last = -Infinity;
  for (const distance of hits) {
    if (distance - last > 1e-6) count += 1;
    last = distance;
  }
  return count;
}

/**
 * Whether a point lies inside a closed soup (parity of the skin crossings,
 * majority of three skewed rays). Meaningless ON the skin.
 *
 * @param {MeshBVH} bvh BVH of the closed soup.
 * @param {Vector3} point
 */
export function isInsideClosedSoup(bvh, point) {
  let inside = 0;
  for (const direction of PARITY_DIRECTIONS) {
    if (countCrossings(bvh, point, direction) % 2 === 1) inside += 1;
  }
  return inside >= 2;
}

const keyOf = (x, y, z) =>
  `${Math.round(x / WELD_M)},${Math.round(y / WELD_M)},${Math.round(z / WELD_M)}`;

function toSoupGeometry(positions) {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3)
  );
  geometry.computeVertexNormals();
  return geometry;
}

function triangleArea(array, o) {
  const ux = array[o + 3] - array[o];
  const uy = array[o + 4] - array[o + 1];
  const uz = array[o + 5] - array[o + 2];
  const vx = array[o + 6] - array[o];
  const vy = array[o + 7] - array[o + 1];
  const vz = array[o + 8] - array[o + 2];
  return (
    Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
  );
}

/**
 * Reads an open surface soup as a welded, consistently oriented mesh.
 *
 * @param {ArrayLike<number>} positions flat [x, y, z, ...], 9 per triangle.
 * @returns {{vertices: Array<Vector3>, triangles: Array<Array<number>>,
 *   boundaryEdges: Array<{a: number, b: number, c: number}>} | null}
 *   boundaryEdges: a → b as its triangle winds it, c the third vertex. null
 *   when the soup is not an orientable 2-manifold with a boundary.
 */
export function readOpenSurface(positions) {
  const vertices = [];
  const idByKey = new Map();
  const idOf = (o) => {
    const key = keyOf(positions[o], positions[o + 1], positions[o + 2]);
    let id = idByKey.get(key);
    if (id === undefined) {
      id = vertices.length;
      idByKey.set(key, id);
      vertices.push(
        new Vector3(positions[o], positions[o + 1], positions[o + 2])
      );
    }
    return id;
  };

  // Welded triangles; the two faces of a double-sided sheet count once.
  const triangles = [];
  const seen = new Set();
  for (let o = 0; o + 8 < (positions?.length ?? 0); o += 9) {
    const tri = [idOf(o), idOf(o + 3), idOf(o + 6)];
    if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue;
    const key = [...tri].sort((p, q) => p - q).join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    triangles.push(tri);
  }
  if (!triangles.length) return null;

  const edgeKey = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  const byEdge = new Map();
  triangles.forEach((tri, t) => {
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(tri[k], tri[(k + 1) % 3]);
      if (!byEdge.has(key)) byEdge.set(key, []);
      byEdge.get(key).push(t);
    }
  });
  for (const users of byEdge.values()) {
    if (users.length > 2) return null;
  }

  // Same winding across every shared edge, by propagation.
  const windsEdge = (tri, a, b) =>
    (tri[0] === a && tri[1] === b) ||
    (tri[1] === a && tri[2] === b) ||
    (tri[2] === a && tri[0] === b);
  const visited = new Array(triangles.length).fill(false);
  for (let seed = 0; seed < triangles.length; seed++) {
    if (visited[seed]) continue;
    visited[seed] = true;
    const stack = [seed];
    while (stack.length) {
      const t = stack.pop();
      const tri = triangles[t];
      for (let k = 0; k < 3; k++) {
        const a = tri[k];
        const b = tri[(k + 1) % 3];
        for (const other of byEdge.get(edgeKey(a, b))) {
          if (other === t) continue;
          const sameWay = windsEdge(triangles[other], a, b);
          if (visited[other]) {
            // Already wound the other way round: not orientable.
            if (sameWay) return null;
            continue;
          }
          if (sameWay) triangles[other].reverse();
          visited[other] = true;
          stack.push(other);
        }
      }
    }
  }

  const boundaryEdges = [];
  triangles.forEach((tri) => {
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      if (byEdge.get(edgeKey(a, b)).length === 1) {
        boundaryEdges.push({ a, b, c: tri[(k + 2) % 3] });
      }
    }
  });
  // No boundary: a closed volume, not an open surface.
  if (!boundaryEdges.length) return null;
  return { vertices, triangles, boundaryEdges };
}

// The surface reaching `reach` past its boundary, as flat positions (9 per
// triangle). A boundary vertex is MOVED outward when that keeps every
// triangle around it in its plane (the top, foot and ends of a wall: the
// triangles only get larger) — no vertex is then left in a face of the host
// the boundary lies flush in, which the booleans split with a visible noise.
// Otherwise the vertex stays and skirt triangles are added past the edge.
function buildSkirtedPositions({ vertices, triangles, boundaryEdges }, reach) {
  const positions = [];
  const push = (a, b, c) => {
    const area = new Vector3()
      .subVectors(b, a)
      .cross(new Vector3().subVectors(c, a))
      .length();
    if (area < 1e-12) return;
    for (const p of [a, b, c]) positions.push(p.x, p.y, p.z);
  };
  if (!(reach > 0)) {
    for (const [a, b, c] of triangles) {
      push(vertices[a], vertices[b], vertices[c]);
    }
    return positions;
  }

  // Outward direction of each boundary edge, in the plane of its triangle.
  const outwardByVertex = new Map();
  const edge = new Vector3();
  const outward = new Vector3();
  for (const { a, b, c } of boundaryEdges) {
    edge.subVectors(vertices[b], vertices[a]).normalize();
    outward.subVectors(vertices[a], vertices[c]);
    outward.addScaledVector(edge, -outward.dot(edge));
    if (outward.lengthSq() < 1e-18) continue;
    outward.normalize();
    for (const id of [a, b]) {
      if (!outwardByVertex.has(id)) outwardByVertex.set(id, []);
      outwardByVertex.get(id).push(outward.clone());
    }
  }
  const normalsByVertex = new Map();
  for (const [a, b, c] of triangles) {
    const normal = new Vector3()
      .subVectors(vertices[b], vertices[a])
      .cross(new Vector3().subVectors(vertices[c], vertices[a]))
      .normalize();
    for (const id of [a, b, c]) {
      if (!outwardByVertex.has(id)) continue;
      if (!normalsByVertex.has(id)) normalsByVertex.set(id, []);
      normalsByVertex.get(id).push(normal);
    }
  }
  // Where each boundary vertex reaches (miter of its two boundary edges),
  // and whether the vertex itself goes there.
  const reached = new Map();
  const moved = new Map();
  for (const [id, directions] of outwardByVertex) {
    const sum = new Vector3();
    for (const direction of directions) sum.add(direction);
    if (directions.length === 2) {
      sum.divideScalar(Math.max(0.25, 1 + directions[0].dot(directions[1])));
    }
    const target = vertices[id].clone().addScaledVector(sum, reach);
    reached.set(id, target);
    const inPlane = (normalsByVertex.get(id) ?? []).every(
      (normal) => Math.abs(normal.dot(sum)) <= 1e-6 * Math.max(1, sum.length())
    );
    if (inPlane) moved.set(id, target);
  }

  const at = (id) => moved.get(id) ?? vertices[id];
  for (const [a, b, c] of triangles) push(at(a), at(b), at(c));
  for (const { a, b } of boundaryEdges) {
    if (moved.has(a) && moved.has(b)) continue;
    const a2 = reached.get(a) ?? vertices[a];
    const b2 = reached.get(b) ?? vertices[b];
    // The triangle winds a → b: the skirt winds b → a.
    push(at(b), at(a), a2);
    push(at(b), a2, b2);
  }
  return positions;
}

function concatPositions(geometries) {
  const arrays = geometries.map((geometry) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const array = flat.getAttribute("position").array;
    if (flat !== geometry) flat.dispose();
    return array;
  });
  const total = arrays.reduce((sum, array) => sum + array.length, 0);
  const result = new Float32Array(total);
  let offset = 0;
  for (const array of arrays) {
    result.set(array, offset);
    offset += array.length;
  }
  return result;
}

/**
 * @param {import("three").BufferGeometry} hostGeometry WORLD-space soup of
 *   the host (position + normal), left untouched.
 * @param {import("three").BufferGeometry} surfaceGeometry WORLD-space soup of
 *   the open cutting surface, left untouched.
 * @param {Object} [options]
 * @param {boolean} [options.hollow] the host is an open sheet: no cap faces.
 * @param {number} [options.overshoot] reach of the computation margin (m).
 * @returns {{inside: import("three").BufferGeometry, outside: import("three").BufferGeometry}
 *   | {notCrossed: true, entered: boolean} | null}
 *   WORLD-space pieces (the caller disposes them): "inside" on the + side of
 *   the surface, "outside" on its - side. notCrossed: the surface does not
 *   cut the host in two (entered: it stops inside it). null: the surface
 *   cannot be read, or the booleans could not be evaluated.
 */
export default function splitSolidBySurface(
  hostGeometry,
  surfaceGeometry,
  { hollow = false, overshoot = 0.01 } = {}
) {
  const surfaceSource = surfaceGeometry?.index
    ? surfaceGeometry.toNonIndexed()
    : surfaceGeometry;
  const surfacePositions = surfaceSource?.getAttribute?.("position")?.array;
  if (!hostGeometry || !surfacePositions?.length) return null;
  const surface = readOpenSurface(surfacePositions);
  if (surfaceSource !== surfaceGeometry) surfaceSource.dispose();
  if (!surface) return null;

  const skirted = sanitizeGeometry(
    toSoupGeometry(buildSkirtedPositions(surface, overshoot))
  );

  const evaluator = new Evaluator();
  evaluator.attributes = ["position", "normal"];
  evaluator.useGroups = false;
  const hostBrush = new Brush(hostGeometry);
  hostBrush.updateMatrixWorld();
  const surfaceBrush = new Brush(skirted);
  surfaceBrush.updateMatrixWorld();

  // 1. The skin of the host, split along the surface.
  const skinFront = evaluator.evaluate(
    hostBrush,
    surfaceBrush,
    HOLLOW_SUBTRACTION
  );
  const skinBack = evaluator.evaluate(
    hostBrush,
    surfaceBrush,
    HOLLOW_INTERSECTION
  );
  // 2. The cap: the surface inside the host.
  const capBrush = hollow
    ? null
    : evaluator.evaluate(surfaceBrush, hostBrush, HOLLOW_INTERSECTION);
  if (!skinFront?.geometry || !skinBack?.geometry) {
    skirted.dispose();
    return null;
  }

  const skinPositions = concatPositions([
    skinFront.geometry,
    skinBack.geometry,
  ]);
  const capPositions = capBrush?.geometry
    ? concatPositions([capBrush.geometry])
    : new Float32Array(0);
  skinFront.geometry.dispose();
  skinBack.geometry.dispose();
  capBrush?.geometry?.dispose();

  // One position per vertex of the cut, skin and cap together. Splitting the
  // skin leaves vertices a few 1e-5 m short of the true ones along the cut
  // curve; the cap holds the true ones (the surface cut by the planes of the
  // host), so it is welded FIRST: a skin twin then slides along the curve
  // onto the cap vertex, and stays in its plane. The other way round, a tiny
  // skin triangle would be tilted out of the face it belongs to.
  const capFirst = new Float32Array(capPositions.length + skinPositions.length);
  capFirst.set(capPositions, 0);
  capFirst.set(skinPositions, capPositions.length);
  const capFirstGeometry = toSoupGeometry(capFirst);
  weldSoupPositions(capFirstGeometry, { tolerance: WELD_M });
  const weldedArray = capFirstGeometry.getAttribute("position").array;
  const all = new Float32Array(weldedArray.length);
  all.set(weldedArray.subarray(capPositions.length), 0);
  all.set(weldedArray.subarray(0, capPositions.length), skinPositions.length);
  capFirstGeometry.dispose();
  const welded = toSoupGeometry(all);
  const array = welded.getAttribute("position").array;
  const skinTriCount = skinPositions.length / 9;
  const capTriCount = capPositions.length / 9;

  const bvh = new MeshBVH(skirted);
  const skirtedPosition = skirted.getAttribute("position");
  const skirtedIndex = skirted.index;
  const faceNormal = (faceIndex, target) => {
    const corner = (k) =>
      skirtedIndex ? skirtedIndex.getX(3 * faceIndex + k) : 3 * faceIndex + k;
    const a = new Vector3().fromBufferAttribute(skirtedPosition, corner(0));
    const b = new Vector3().fromBufferAttribute(skirtedPosition, corner(1));
    const c = new Vector3().fromBufferAttribute(skirtedPosition, corner(2));
    return target.subVectors(b, a).cross(c.sub(a)).normalize();
  };

  // 3. Components of the skin, the cut curve aside.
  const vertexIds = new Int32Array(skinTriCount * 3);
  const onSurface = [];
  const idByKey = new Map();
  const point = new Vector3();
  const closest = {};
  for (let i = 0; i < skinTriCount * 3; i++) {
    const key = `${array[3 * i]},${array[3 * i + 1]},${array[3 * i + 2]}`;
    let id = idByKey.get(key);
    if (id === undefined) {
      id = onSurface.length;
      idByKey.set(key, id);
      point.set(array[3 * i], array[3 * i + 1], array[3 * i + 2]);
      const hit = bvh.closestPointToPoint(point, closest);
      onSurface.push(Boolean(hit) && hit.distance <= ON_SURFACE_M);
    }
    vertexIds[i] = id;
  }

  const parent = new Int32Array(skinTriCount).map((_, t) => t);
  const find = (t) => {
    while (parent[t] !== t) {
      parent[t] = parent[parent[t]];
      t = parent[t];
    }
    return t;
  };
  // Signed distance to the surface (+ on the side of its normals) of the
  // middle of two or three vertices of a skin triangle.
  const normal = new Vector3();
  const signedDistance = (o, corners) => {
    point.set(0, 0, 0);
    for (const k of corners) {
      point.x += array[o + 3 * k] / corners.length;
      point.y += array[o + 3 * k + 1] / corners.length;
      point.z += array[o + 3 * k + 2] / corners.length;
    }
    const hit = bvh.closestPointToPoint(point, closest);
    if (!hit) return Infinity;
    const side = point.sub(hit.point).dot(faceNormal(hit.faceIndex, normal));
    return side < 0 ? -hit.distance : hit.distance;
  };
  const firstTriByLink = new Map();
  const link = (key, t) => {
    const first = firstTriByLink.get(key);
    if (first === undefined) firstTriByLink.set(key, t);
    else parent[find(t)] = find(first);
  };
  const dropped = new Uint8Array(skinTriCount);
  // Side of the slivers along the cut curve and of the skin lying in the
  // surface, known without any vote.
  const sliverSide = new Int8Array(skinTriCount);
  const skinNormal = new Vector3();
  const edgeU = new Vector3();
  const edgeV = new Vector3();
  for (let t = 0; t < skinTriCount; t++) {
    const o = 9 * t;
    const area = triangleArea(array, o);
    if (area < 1e-12) {
      dropped[t] = 1;
      continue;
    }
    const ids = [vertexIds[3 * t], vertexIds[3 * t + 1], vertexIds[3 * t + 2]];
    // The three vertices on the surface: a face lying in it (a contact), a
    // sliver along the cut curve, or a triangle spanning a hollow of it.
    if (ids.every((id) => onSurface[id])) {
      const distance = signedDistance(o, [0, 1, 2]);
      if (Math.abs(distance) <= IN_SURFACE_M) {
        // Flush in the surface: the host is BEHIND its skin, on the side
        // the surface looks away from when the two normals agree.
        // (`normal` holds the surface normal at the closest point.)
        edgeU.set(
          array[o + 3] - array[o],
          array[o + 4] - array[o + 1],
          array[o + 5] - array[o + 2]
        );
        edgeV.set(
          array[o + 6] - array[o],
          array[o + 7] - array[o + 1],
          array[o + 8] - array[o + 2]
        );
        const facing = skinNormal.crossVectors(edgeU, edgeV).dot(normal);
        if (hollow || facing === 0) dropped[t] = 1;
        else sliverSide[t] = facing > 0 ? -1 : 1;
        continue;
      }
      if (Math.abs(distance) <= ON_SURFACE_M) {
        sliverSide[t] = distance > 0 ? 1 : -1;
        continue;
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = ids[k];
      const b = ids[(k + 1) % 3];
      if (!onSurface[a]) link(`v${a}`, t);
      // An edge between two points of the cut curve, off the surface in
      // between, links its two triangles as well.
      if (
        onSurface[a] &&
        onSurface[b] &&
        Math.abs(signedDistance(o, [k, (k + 1) % 3])) > ON_SURFACE_M
      ) {
        link(a < b ? `e${a},${b}` : `e${b},${a}`, t);
      }
    }
  }
  const dispose = () => {
    skirted.dispose();
    welded.dispose();
  };
  // 4. The side of each component: where its triangles leave the cut curve.
  const votes = new Map(); // root → { plus, minus, area }
  const votesOf = (root) => {
    if (!votes.has(root)) votes.set(root, { plus: 0, minus: 0, area: 0 });
    return votes.get(root);
  };
  const centroid = new Vector3();
  const corner = new Vector3();
  const probe = new Vector3();
  for (let t = 0; t < skinTriCount; t++) {
    if (dropped[t] || sliverSide[t]) continue;
    const o = 9 * t;
    const entry = votesOf(find(t));
    const area = triangleArea(array, o);
    entry.area += area;
    centroid.set(
      (array[o] + array[o + 3] + array[o + 6]) / 3,
      (array[o + 1] + array[o + 4] + array[o + 7]) / 3,
      (array[o + 2] + array[o + 5] + array[o + 8]) / 3
    );
    for (let k = 0; k < 3; k++) {
      if (!onSurface[vertexIds[3 * t + k]]) continue;
      corner.set(array[o + 3 * k], array[o + 3 * k + 1], array[o + 3 * k + 2]);
      probe.subVectors(centroid, corner);
      const length = probe.length();
      if (length < 1e-9) continue;
      probe.multiplyScalar(Math.min(PROBE_M, length) / length).add(corner);
      const hit = bvh.closestPointToPoint(probe, closest);
      if (!hit) continue;
      const side = probe.sub(hit.point).dot(faceNormal(hit.faceIndex, normal));
      if (Math.abs(side) < PROBE_M / 20) continue;
      if (side > 0) entry.plus += area;
      else entry.minus += area;
    }
  }

  let entered = false;
  const sideByRoot = new Map();
  const areaBySide = { 1: 0, [-1]: 0 };
  for (const [root, { plus, minus, area }] of votes) {
    const total = plus + minus;
    if (total === 0) continue;
    if (Math.min(plus, minus) > MIXED_RATIO * total) {
      entered = true;
      continue;
    }
    const side = plus > minus ? 1 : -1;
    sideByRoot.set(root, side);
    areaBySide[side] += area;
  }
  if (entered || !(areaBySide[1] > 0) || !(areaBySide[-1] > 0)) {
    dispose();
    return { notCrossed: true, entered };
  }
  // A lump of the host the surface does not touch follows the larger piece.
  const largerSide = areaBySide[1] >= areaBySide[-1] ? 1 : -1;

  // 5. The two pieces.
  const pieces = { 1: [], [-1]: [] };
  for (let t = 0; t < skinTriCount; t++) {
    if (dropped[t]) continue;
    const side = sliverSide[t] || (sideByRoot.get(find(t)) ?? largerSide);
    const o = 9 * t;
    for (let i = 0; i < 9; i++) pieces[side].push(array[o + i]);
  }
  // The booleans sort the part of the surface lying IN a face of the host at
  // random, and the margin of the surface past its boundary with it: the cap
  // is what lies strictly inside the host.
  const hostBvh = capTriCount ? new MeshBVH(hostGeometry.clone()) : null;
  const hostPosition = hostBvh?.geometry.getAttribute("position");
  const hostIndex = hostBvh?.geometry.index;
  const hostCorner = (faceIndex, k, target) =>
    target.fromBufferAttribute(
      hostPosition,
      hostIndex ? hostIndex.getX(3 * faceIndex + k) : 3 * faceIndex + k
    );
  const isCapInsideHost = (o) => {
    point.set(
      (array[o] + array[o + 3] + array[o + 6]) / 3,
      (array[o + 1] + array[o + 4] + array[o + 7]) / 3,
      (array[o + 2] + array[o + 5] + array[o + 8]) / 3
    );
    const hit = hostBvh.closestPointToPoint(point, closest);
    if (!hit) return false;
    if (hit.distance > CAP_ON_SKIN_M) return isInsideClosedSoup(hostBvh, point);
    // On the skin: flush in it (no cap), or a sliver going through it.
    hostCorner(hit.faceIndex, 0, corner);
    hostCorner(hit.faceIndex, 1, edgeU).sub(corner);
    hostCorner(hit.faceIndex, 2, edgeV).sub(corner);
    normal.crossVectors(edgeU, edgeV).normalize();
    edgeU.set(
      array[o + 3] - array[o],
      array[o + 4] - array[o + 1],
      array[o + 5] - array[o + 2]
    );
    edgeV.set(
      array[o + 6] - array[o],
      array[o + 7] - array[o + 1],
      array[o + 8] - array[o + 2]
    );
    skinNormal.crossVectors(edgeU, edgeV).normalize();
    return Math.abs(skinNormal.dot(normal)) < CAP_ON_SKIN_MIN_DOT;
  };
  for (let t = 0; t < capTriCount; t++) {
    const o = 9 * (skinTriCount + t);
    if (triangleArea(array, o) < 1e-12) continue;
    // The surface flush on the skin of the host: that skin is the wall of
    // the piece already.
    if (!isCapInsideHost(o)) continue;
    // The cap winds like the surface: outward for the - piece.
    for (let i = 0; i < 9; i++) pieces[-1].push(array[o + i]);
    for (const k of [0, 2, 1]) {
      pieces[1].push(
        array[o + 3 * k],
        array[o + 3 * k + 1],
        array[o + 3 * k + 2]
      );
    }
  }
  hostBvh?.geometry.dispose();
  dispose();
  return {
    inside: toSoupGeometry(pieces[1]),
    outside: toSoupGeometry(pieces[-1]),
  };
}
