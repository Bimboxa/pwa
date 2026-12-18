import {
  ON_BOUNDARY_TOL_M,
  WELD_PRECISION_M,
} from "../../annotationMesh3d/utils/mesh3dConstants.js";
import {
  classifyPointOnFace,
  getFace2d,
  locateOnFaceBoundary,
} from "../../annotationMesh3d/utils/mesh3dFace2d.js";
import {
  getFaceArea,
  getFaceLoops,
} from "../../annotationMesh3d/utils/mesh3dTopology.js";
import { splitMesh3dFaceDetailed } from "../../annotationMesh3d/utils/splitMesh3dFace.js";
import {
  liftPointTo3d,
  projectPointTo2d,
} from "../../threedMesh/utils/planeProjection.js";
import { cross, dot, scale, sub } from "../../threedMesh/utils/vec3Utils.js";

// « Intersection »: the curve along which the surface of a mesh goes through
// the surface of other meshes becomes edges of that mesh, which stays ONE
// mesh (the « Crayon » split, see splitMesh3dFace) — the part of a face lying
// on each side of the other surface can then be selected and removed.
//
// No 3D boolean: the faces of a mesh are planar polygons, so the curve is
// worked out exactly, face by face. For a face F of the host and a face G of
// the other mesh, the two planes meet along a line; the part of that line
// inside both polygons is a segment of the curve. The segments one host face
// carries are welded, chained into paths and drawn on it.
//
// Rules:
// - parallel faces give no curve (two faces lying on each other are a
//   contact, not a crossing — the imprint of « Couper »);
// - a segment running along an edge the host already has is left out;
// - an edge of the other mesh lying IN a host face is drawn on it (a volume
//   standing on a slab leaves the outline of its base);
// - a path must go from the boundary of its face (or from another path) to
//   the boundary, or loop inside the face: a mesh stores no free edge, so the
//   end of a curve left inside a face (the other surface stops there) is
//   dropped back to the last boundary point, and counted in `danglingCount`.

// Two planes whose unit normals have a cross product shorter than this are
// parallel (0.06°): their intersection line is not reliable.
const MIN_PLANE_SIN = 1e-3;

// A vertex this close to the intersection line is on it.
const ON_LINE_TOL_M = 1e-6;

// Two segment ends closer than this are one point of the curve.
const NODE_WELD_TOL_M = 2 * WELD_PRECISION_M;

// A curve point this close to the line of its two neighbours is the leftover
// of a seam between two coplanar faces of the other mesh.
const COLLINEAR_TOL_M = 1e-5;

const MIN_FACE_AREA_M2 = 1e-10;

function getFaceInfos(mesh) {
  return mesh.faces.map((face) => {
    if (!(face?.loop?.length >= 3)) return null;
    if (!(Math.abs(getFaceArea(mesh.vertices, face)) > MIN_FACE_AREA_M2)) {
      return null;
    }
    const face2d = getFace2d(mesh.vertices, face);
    const { n } = face2d.basis;
    if (![n.x, n.y, n.z].every(Number.isFinite)) return null;
    const min = { x: Infinity, y: Infinity, z: Infinity };
    const max = { x: -Infinity, y: -Infinity, z: -Infinity };
    const points = [];
    for (const loop of getFaceLoops(face)) {
      for (const vi of loop) {
        const p = mesh.vertices[vi];
        points.push(p);
        for (const k of ["x", "y", "z"]) {
          if (p[k] < min[k]) min[k] = p[k];
          if (p[k] > max[k]) max[k] = p[k];
        }
      }
    }
    return { face, face2d, points, min, max };
  });
}

const boxesAreApart = (a, b, margin) =>
  a.min.x > b.max.x + margin ||
  b.min.x > a.max.x + margin ||
  a.min.y > b.max.y + margin ||
  b.min.y > a.max.y + margin ||
  a.min.z > b.max.z + margin ||
  b.min.z > a.max.z + margin;

// True when every point lies strictly on one side of the plane.
function isOnOneSide(points, origin, normal) {
  let hasAbove = false;
  let hasBelow = false;
  for (const p of points) {
    const distance = dot(sub(p, origin), normal);
    if (distance > ON_LINE_TOL_M) hasAbove = true;
    else if (distance < -ON_LINE_TOL_M) hasBelow = true;
    else return false;
    if (hasAbove && hasBelow) return false;
  }
  return true;
}

// The parts of the line p0 + t·d (d unit, in the plane of the face) lying in
// the face: sorted [t0, t1] intervals. withBoundary: a part running along the
// boundary of the face counts as well.
function clipLineToFace(info, p0, d, withBoundary) {
  const { face, face2d } = info;
  const { basis } = face2d;
  const o = projectPointTo2d(p0, basis);
  const dir = { x: dot(d, basis.u), y: dot(d, basis.v) };

  const ts = [];
  for (const loop of face2d.loops) {
    const n = loop.length;
    for (let i = 0; i < n; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % n];
      const ax = a.x - o.x;
      const ay = a.y - o.y;
      const bx = b.x - o.x;
      const by = b.y - o.y;
      const sa = dir.x * ay - dir.y * ax;
      const sb = dir.x * by - dir.y * bx;
      const ta = dir.x * ax + dir.y * ay;
      if (Math.abs(sa) <= ON_LINE_TOL_M) {
        ts.push(ta);
        continue;
      }
      if (
        (sa > ON_LINE_TOL_M && sb < -ON_LINE_TOL_M) ||
        (sa < -ON_LINE_TOL_M && sb > ON_LINE_TOL_M)
      ) {
        const tb = dir.x * bx + dir.y * by;
        ts.push(ta + ((tb - ta) * sa) / (sa - sb));
      }
    }
  }
  if (ts.length < 2) return [];
  ts.sort((x, y) => x - y);

  const intervals = [];
  for (let i = 0; i < ts.length - 1; i++) {
    const t0 = ts[i];
    const t1 = ts[i + 1];
    if (t1 - t0 < WELD_PRECISION_M) continue;
    const tm = (t0 + t1) / 2;
    const { kind } = classifyPointOnFace(face2d, face, {
      x: o.x + tm * dir.x,
      y: o.y + tm * dir.y,
    });
    const isIn =
      kind === "INSIDE" ||
      (withBoundary && (kind === "EDGE" || kind === "VERTEX"));
    if (!isIn) continue;
    const last = intervals[intervals.length - 1];
    if (last && t0 - last[1] < WELD_PRECISION_M) last[1] = t1;
    else intervals.push([t0, t1]);
  }
  return intervals;
}

function intersectIntervals(a, b) {
  const result = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const t0 = Math.max(a[i][0], b[j][0]);
    const t1 = Math.min(a[i][1], b[j][1]);
    if (t1 - t0 >= WELD_PRECISION_M) result.push([t0, t1]);
    if (a[i][1] < b[j][1]) i += 1;
    else j += 1;
  }
  return result;
}

// Segments ([[{x, y, z}, {x, y, z}]]) of the crossing curve on each face of
// the host: Map faceIndex → segments. host / other: LOCAL meshes in the same
// frame.
export function getMesh3dIntersectionSegments(host, other) {
  const hostInfos = getFaceInfos(host);
  const otherInfos = getFaceInfos(other).filter(Boolean);
  const byFace = new Map();

  hostInfos.forEach((hostInfo, faceIndex) => {
    if (!hostInfo) return;
    const nF = hostInfo.face2d.basis.n;
    const originF = hostInfo.face2d.basis.origin;
    const segments = [];
    for (const otherInfo of otherInfos) {
      if (boxesAreApart(hostInfo, otherInfo, WELD_PRECISION_M)) continue;
      const nG = otherInfo.face2d.basis.n;
      const d = cross(nF, nG);
      const sinSq = dot(d, d);
      if (sinSq < MIN_PLANE_SIN * MIN_PLANE_SIN) continue;
      const originG = otherInfo.face2d.basis.origin;
      if (isOnOneSide(otherInfo.points, originF, nF)) continue;
      if (isOnOneSide(hostInfo.points, originG, nG)) continue;

      // A point of both planes, worked out from the origin of the host face
      // (small numbers), and the unit direction of their common line.
      const hG = dot(nG, sub(originG, originF));
      const offset = scale(cross(scale(nF, -hG), d), 1 / sinSq);
      const p0 = {
        x: originF.x + offset.x,
        y: originF.y + offset.y,
        z: originF.z + offset.z,
      };
      const dirUnit = scale(d, 1 / Math.sqrt(sinSq));

      const inHost = clipLineToFace(hostInfo, p0, dirUnit, false);
      if (!inHost.length) continue;
      const inOther = clipLineToFace(otherInfo, p0, dirUnit, true);
      if (!inOther.length) continue;
      for (const [t0, t1] of intersectIntervals(inHost, inOther)) {
        segments.push([
          {
            x: p0.x + t0 * dirUnit.x,
            y: p0.y + t0 * dirUnit.y,
            z: p0.z + t0 * dirUnit.z,
          },
          {
            x: p0.x + t1 * dirUnit.x,
            y: p0.y + t1 * dirUnit.y,
            z: p0.z + t1 * dirUnit.z,
          },
        ]);
      }
    }
    if (segments.length) byFace.set(faceIndex, segments);
  });
  return byFace;
}

// The segments of one face as a graph in its 2D frame: nodes snapped on the
// boundary of the face and welded, edges rid of their doubles, of the ones
// running along the boundary and of the collinear seam leftovers.
function buildFaceGraph(segments, face2d, face) {
  const nodes = [];
  const getNode = (point) => {
    let p = projectPointTo2d(point, face2d.basis);
    let onBoundary = false;
    const where = locateOnFaceBoundary(face2d, face, p, ON_BOUNDARY_TOL_M);
    if (where) {
      const loop = face2d.loops[where.loopIndex];
      const a = loop[where.index];
      if (where.kind === "VERTEX") {
        p = { x: a.x, y: a.y };
      } else {
        const b = loop[(where.index + 1) % loop.length];
        p = { x: a.x + where.t * (b.x - a.x), y: a.y + where.t * (b.y - a.y) };
      }
      onBoundary = true;
    }
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (Math.hypot(node.x - p.x, node.y - p.y) < NODE_WELD_TOL_M) {
        if (onBoundary && !node.onBoundary) {
          nodes[i] = { ...p, onBoundary, links: node.links };
        }
        return i;
      }
    }
    nodes.push({ ...p, onBoundary, links: new Set() });
    return nodes.length - 1;
  };

  for (const [a, b] of segments) {
    const ia = getNode(a);
    const ib = getNode(b);
    if (ia === ib) continue;
    const na = nodes[ia];
    const nb = nodes[ib];
    if (na.onBoundary && nb.onBoundary) {
      // Along an edge the face already has?
      const mid = { x: (na.x + nb.x) / 2, y: (na.y + nb.y) / 2 };
      if (locateOnFaceBoundary(face2d, face, mid, ON_BOUNDARY_TOL_M)) continue;
    }
    na.links.add(ib);
    nb.links.add(ia);
  }

  // Seam leftovers: a point between two collinear segments.
  let removed = true;
  while (removed) {
    removed = false;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.onBoundary || node.links.size !== 2) continue;
      const [ia, ib] = [...node.links];
      const a = nodes[ia];
      const b = nodes[ib];
      if (a.links.has(ib)) continue;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < NODE_WELD_TOL_M) continue;
      const t = ((node.x - a.x) * ex + (node.y - a.y) * ey) / (len * len);
      if (t <= 0 || t >= 1) continue;
      const distance =
        Math.abs((node.x - a.x) * ey - (node.y - a.y) * ex) / len;
      if (distance >= COLLINEAR_TOL_M) continue;
      node.links.clear();
      a.links.delete(i);
      b.links.delete(i);
      a.links.add(ib);
      b.links.add(ia);
      removed = true;
    }
  }
  return nodes;
}

// The graph walked into paths ([{ nodeIndices, closed }]): each one starts
// on the boundary of the face or on a point an earlier path goes through
// (a boundary too, once that path is drawn), and stops on the next such
// point. What is left loops inside the face.
function chainFacePaths(nodes) {
  const used = new Set();
  const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  const covered = new Set();
  const freeLinks = (index) =>
    [...nodes[index].links].filter((next) => !used.has(edgeKey(index, next)));
  const isAnchor = (index) => nodes[index].onBoundary || covered.has(index);

  const paths = [];
  const walk = (start) => {
    const nodeIndices = [start];
    let current = start;
    let closed = false;
    for (;;) {
      const [next] = freeLinks(current);
      if (next === undefined) break;
      used.add(edgeKey(current, next));
      if (next === start && !isAnchor(start)) {
        closed = true;
        break;
      }
      nodeIndices.push(next);
      current = next;
      if (isAnchor(current)) break;
    }
    if (nodeIndices.length >= (closed ? 3 : 2)) {
      paths.push({ nodeIndices, closed });
    }
    nodeIndices.forEach((index) => covered.add(index));
  };

  const pickStart = () => {
    let odd = -1;
    let any = -1;
    for (let i = 0; i < nodes.length; i++) {
      const count = freeLinks(i).length;
      if (!count) continue;
      if (isAnchor(i)) return i;
      if (odd < 0 && count % 2 === 1) odd = i;
      if (any < 0) any = i;
    }
    return odd >= 0 ? odd : any;
  };

  for (let start = pickStart(); start >= 0; start = pickStart()) walk(start);
  return paths;
}

// host: LOCAL mesh ({ vertices: [{x, y, z}], faces }); others: LOCAL meshes
// in the SAME frame. Returns { mesh, paths, pathCount, danglingCount } — the
// host with the crossing curves drawn on its faces, and those curves
// ([{ points: [{x, y, z}], closed }], for a preview) — or null when no curve
// could be drawn (the surfaces do not go through each other). The host mesh
// is not mutated; its faces keep their index, the faces split off them are
// appended.
//
// Pure: node-testable.
export default function imprintMesh3dByIntersection(host, others) {
  if (!host?.faces?.length) return null;
  let mesh = host;
  const paths = [];
  let danglingCount = 0;

  for (const other of others ?? []) {
    if (!other?.faces?.length) continue;
    // On the mesh as the previous curves left it: each piece of a face
    // carries its own part of the next curve.
    const segmentsByFace = getMesh3dIntersectionSegments(mesh, other);
    for (const [faceIndex, segments] of segmentsByFace) {
      const face = mesh.faces[faceIndex];
      const face2d = getFace2d(mesh.vertices, face);
      const nodes = buildFaceGraph(segments, face2d, face);
      let pending = chainFacePaths(nodes).map(({ nodeIndices, closed }) => ({
        closed,
        points: nodeIndices.map((index) =>
          liftPointTo3d(nodes[index], face2d.basis)
        ),
      }));

      // A path may end on another one: the passes go on while one lands.
      const pieces = [faceIndex];
      let progressed = true;
      while (pending.length && progressed) {
        progressed = false;
        const left = [];
        for (const path of pending) {
          const split = splitMesh3dFaceDetailed(mesh, path.points, {
            closed: path.closed,
            faceIndices: pieces,
          });
          if (!split) {
            left.push(path);
            continue;
          }
          for (let i = mesh.faces.length; i < split.mesh.faces.length; i++) {
            pieces.push(i);
          }
          mesh = split.mesh;
          paths.push(path);
          progressed = true;
        }
        pending = left;
      }
      danglingCount += pending.length;
    }
  }
  return paths.length
    ? { mesh, paths, pathCount: paths.length, danglingCount }
    : null;
}
