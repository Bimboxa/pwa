import polygonClipping from "polygon-clipping";

import { getMesh3dSignedVolume } from "../../annotationMesh3d/utils/getMesh3dQties.js";
import isMesh3dClosed from "../../annotationMesh3d/utils/isMesh3dClosed.js";
import { WELD_PRECISION_M } from "../../annotationMesh3d/utils/mesh3dConstants.js";
import {
  classifyPointOnFace,
  getFace2d,
  locateOnFaceBoundary,
} from "../../annotationMesh3d/utils/mesh3dFace2d.js";
import {
  getFaceLoops,
  getFaceNormal,
} from "../../annotationMesh3d/utils/mesh3dTopology.js";
import { splitMesh3dFaceDetailed } from "../../annotationMesh3d/utils/splitMesh3dFace.js";
import {
  liftPointTo3d,
  projectPointTo2d,
} from "../../threedMesh/utils/planeProjection.js";
import { dot, normalize, sub } from "../../threedMesh/utils/vec3Utils.js";

// « Couper » with a volume that TOUCHES a host without entering it (a
// staircase standing against a curved wall): the cutter leaves its IMPRINT
// on the faces it lies on — the outline of the contact area becomes edges of
// the host mesh, which stays one mesh (the « Crayon » split, see
// splitMesh3dFace).
//
// No 3D boolean here: two faces lying on each other are the worst case of a
// CSG (which side is the coplanar face on?). The contact is worked out face
// by face, in the 2D frame of each host face:
//
// 1. the cutter faces lying ON the host face are projected on its plane — a
//    cutter face is on it when their normals agree to CONTACT_MAX_ANGLE and
//    only for its part closer than `tolerance` to the plane. The two meshes
//    of a round shape seldom share their chords: where the chords differ the
//    faces stand a few millimetres apart and at a small angle, hence the
//    tolerance. The host itself never moves;
// 2. their union, clipped to the host face, is the imprint (the edges
//    between two cutter faces of the same plane vanish in the union);
// 3. its outline is snapped on the vertices / edges of the host face it runs
//    along, then drawn on the face.

// A cutter face this close to a host face lies on it (the distance the
// « Crayon » snaps a path onto a face from).
export const CONTACT_TOLERANCE_M = 0.01;

// ... and this parallel to it: cos(5°).
export const CONTACT_MIN_DOT = Math.cos((5 * Math.PI) / 180);

// Below this area a contact is noise (two faces meeting along an edge).
export const MIN_IMPRINT_AREA_M2 = 1e-4;

// An imprint vertex this close to the boundary of the host face is on it.
const SNAP_TOL_M = 1e-3;

// A vertex of the imprint outline this close to the line of its neighbours
// is the leftover of a seam between two cutter faces.
const COLLINEAR_TOL_M = 1e-5;

// Half-length of the strip standing for "closer than the tolerance".
const STRIP_HALF_LENGTH_M = 1e4;

const signedArea = (ring) => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
};

const toClosedRing = (points) => {
  const ring = points.map((p) => [p.x, p.y]);
  ring.push([points[0].x, points[0].y]);
  return ring;
};

function getBox(points) {
  const box = {
    min: { x: Infinity, y: Infinity, z: Infinity },
    max: { x: -Infinity, y: -Infinity, z: -Infinity },
  };
  for (const p of points) {
    for (const k of ["x", "y", "z"]) {
      if (p[k] < box.min[k]) box.min[k] = p[k];
      if (p[k] > box.max[k]) box.max[k] = p[k];
    }
  }
  return box;
}

const boxesAreApart = (a, b, margin) =>
  ["x", "y", "z"].some(
    (k) => a.min[k] > b.max[k] + margin || b.min[k] > a.max[k] + margin
  );

// Outward sign of the face normals: a closed mesh wound inside out reads a
// negative volume. An open sheet has no outside.
const getOutwardSign = (mesh) => (getMesh3dSignedVolume(mesh) < 0 ? -1 : 1);

function getFaceInfos(mesh) {
  return mesh.faces.map((face) => {
    if (!(face?.loop?.length >= 3)) return null;
    const loops = getFaceLoops(face).map((loop) =>
      loop.map((vi) => mesh.vertices[vi])
    );
    const normal = normalize(getFaceNormal(mesh.vertices, face));
    if (!Number.isFinite(normal.x) || !dot(normal, normal)) return null;
    return { face, loops, normal, box: getBox(loops[0]) };
  });
}

// The part of a cutter face lying on the host face, in the 2D frame of the
// host face (a polygon-clipping MultiPolygon), or null.
function getContactPolygon(cutterFace, basis, tolerance) {
  const rings = [];
  let minDistance = Infinity;
  let maxDistance = -Infinity;
  for (const loop of cutterFace.loops) {
    const points = loop.map((p) => {
      const distance = dot(sub(p, basis.origin), basis.n);
      if (distance < minDistance) minDistance = distance;
      if (distance > maxDistance) maxDistance = distance;
      return projectPointTo2d(p, basis);
    });
    rings.push(toClosedRing(points));
  }
  if (minDistance > tolerance || maxDistance < -tolerance) return null;
  const polygon = [rings];
  if (minDistance >= -tolerance && maxDistance <= tolerance) return polygon;

  // The face leaves the tolerance: on its plane the distance to the host
  // plane is affine in (u, v), so "closer than the tolerance" is a strip.
  const m = cutterFace.normal;
  const along = dot(m, basis.n);
  const d0 = -dot(m, sub(basis.origin, cutterFace.loops[0][0])) / along;
  const gu = -dot(m, basis.u) / along;
  const gv = -dot(m, basis.v) / along;
  const slope = Math.hypot(gu, gv);
  if (!(slope > 1e-12)) return null;
  const gx = gu / slope;
  const gy = gv / slope;
  const cx = (-d0 / slope) * gx;
  const cy = (-d0 / slope) * gy;
  const w = tolerance / slope;
  const L = STRIP_HALF_LENGTH_M;
  const corner = (sw, sl) => [
    cx + sw * w * gx - sl * L * gy,
    cy + sw * w * gy + sl * L * gx,
  ];
  const strip = [
    [
      corner(-1, -1),
      corner(1, -1),
      corner(1, 1),
      corner(-1, 1),
      corner(-1, -1),
    ],
  ];
  const clipped = polygonClipping.intersection(polygon, strip);
  return clipped.length ? clipped : null;
}

// Outline ring (2D, closed) → open ring snapped on the boundary of the host
// face, rid of its doubles and of the seam leftovers. Null when degenerate.
function cleanRing(ring, face2d, face) {
  const snapped = [];
  for (let i = 0; i < ring.length - 1; i++) {
    let p = { x: ring[i][0], y: ring[i][1] };
    let onBoundary = false;
    const where = locateOnFaceBoundary(face2d, face, p, SNAP_TOL_M);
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
    const last = snapped[snapped.length - 1];
    if (last && Math.hypot(last.x - p.x, last.y - p.y) < WELD_PRECISION_M) {
      if (onBoundary && !last.onBoundary)
        snapped[snapped.length - 1] = { ...p, onBoundary };
      continue;
    }
    snapped.push({ ...p, onBoundary });
  }
  while (
    snapped.length > 1 &&
    Math.hypot(
      snapped[0].x - snapped[snapped.length - 1].x,
      snapped[0].y - snapped[snapped.length - 1].y
    ) < WELD_PRECISION_M
  ) {
    const dropped = snapped.pop();
    if (dropped.onBoundary && !snapped[0].onBoundary) {
      snapped[0] = { ...dropped };
    }
  }

  // Seam leftovers: an inner vertex on the line of its neighbours.
  let points = snapped;
  let removed = true;
  while (removed && points.length > 3) {
    removed = false;
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      if (p.onBoundary) continue;
      const a = points[(i + n - 1) % n];
      const b = points[(i + 1) % n];
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const len = Math.hypot(ex, ey);
      if (len < WELD_PRECISION_M) continue;
      const t = ((p.x - a.x) * ex + (p.y - a.y) * ey) / (len * len);
      if (t <= 0 || t >= 1) continue;
      const distance = Math.abs((p.x - a.x) * ey - (p.y - a.y) * ex) / len;
      if (distance < COLLINEAR_TOL_M) {
        points = points.filter((_, k) => k !== i);
        removed = true;
        break;
      }
    }
  }
  return points.length >= 3 ? points : null;
}

// The imprint of the cutter on every face of the host:
// { paths: [[{x, y, z}]] (closed outlines, each on one host face), area }.
function getImprintPaths(host, cutter, { tolerance, minDot }) {
  const hostFaces = getFaceInfos(host);
  const cutterFaces = getFaceInfos(cutter).filter(Boolean);
  // A solid host is touched from OUTSIDE: the two faces look at each other.
  // A cutter face flush with a face of the host (same side) is a cutter
  // sitting IN the host — a matter for the boolean, not a contact.
  const opposedOnly = isMesh3dClosed(host);
  const sign = opposedOnly ? getOutwardSign(host) * getOutwardSign(cutter) : 1;

  const paths = [];
  let area = 0;
  for (const hostFace of hostFaces) {
    if (!hostFace) continue;
    const face2d = getFace2d(host.vertices, hostFace.face);
    const { basis } = face2d;

    const contacts = [];
    for (const cutterFace of cutterFaces) {
      const alignment = dot(cutterFace.normal, basis.n);
      if (
        opposedOnly ? sign * alignment > -minDot : Math.abs(alignment) < minDot
      ) {
        continue;
      }
      if (boxesAreApart(hostFace.box, cutterFace.box, tolerance)) continue;
      try {
        const contact = getContactPolygon(cutterFace, basis, tolerance);
        if (contact) contacts.push(contact);
      } catch {
        /* degenerate projection: this cutter face leaves no imprint */
      }
    }
    if (!contacts.length) continue;

    let region;
    try {
      const union =
        contacts.length > 1
          ? polygonClipping.union(contacts[0], ...contacts.slice(1))
          : contacts[0];
      region = polygonClipping.intersection(
        [face2d.loops.map(toClosedRing)],
        union
      );
    } catch {
      continue;
    }

    for (const polygon of region) {
      polygon.forEach((ring, ringIndex) => {
        const points = cleanRing(ring, face2d, hostFace.face);
        if (!points) return;
        const ringArea = Math.abs(signedArea(points));
        if (ringArea < MIN_IMPRINT_AREA_M2) return;
        area += ringIndex === 0 ? ringArea : -ringArea;
        paths.push(points.map((p) => liftPointTo3d(p, basis)));
      });
    }
  }
  return { paths, area };
}

// host, cutter: LOCAL meshes ({ vertices: [{x, y, z}], faces }) in the SAME
// frame. Returns { mesh, area } — the host with the outline of the contact
// drawn on its faces, and the contact area (m²) — or null when the cutter
// leaves no imprint (no contact, or a contact covering whole faces only:
// their edges are there already). The host mesh is not mutated; its faces
// keep their index, the faces split off them are appended.
//
// Pure: node-testable.
export default function imprintMesh3dByContact(
  host,
  cutter,
  { tolerance = CONTACT_TOLERANCE_M, minDot = CONTACT_MIN_DOT } = {}
) {
  if (!host?.faces?.length || !cutter?.faces?.length) return null;
  const { paths, area } = getImprintPaths(host, cutter, { tolerance, minDot });
  if (!paths.length || area < MIN_IMPRINT_AREA_M2) return null;

  let mesh = host;
  let changed = false;
  for (const points of paths) {
    const split = splitMesh3dFaceDetailed(mesh, points, { closed: true });
    if (!split) continue;
    mesh = split.mesh;
    changed = true;
  }
  return changed ? { mesh, area } : null;
}

function getEdges(mesh) {
  const seen = new Set();
  const edges = [];
  for (const face of mesh.faces) {
    for (const loop of getFaceLoops(face)) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push([mesh.vertices[a], mesh.vertices[b]]);
      }
    }
  }
  return edges;
}

function doEdgesPierceFaces(edgesMesh, facesMesh, tolerance) {
  const edges = getEdges(edgesMesh);
  for (const info of getFaceInfos(facesMesh)) {
    if (!info) continue;
    let face2d = null;
    const origin = info.loops[0][0];
    for (const [p, q] of edges) {
      const dp = dot(sub(p, origin), info.normal);
      const dq = dot(sub(q, origin), info.normal);
      if (
        !(
          (dp > tolerance && dq < -tolerance) ||
          (dp < -tolerance && dq > tolerance)
        )
      ) {
        continue;
      }
      const t = dp / (dp - dq);
      const hit = {
        x: p.x + t * (q.x - p.x),
        y: p.y + t * (q.y - p.y),
        z: p.z + t * (q.z - p.z),
      };
      face2d ??= getFace2d(facesMesh.vertices, info.face);
      const { kind } = classifyPointOnFace(
        face2d,
        info.face,
        projectPointTo2d(hit, face2d.basis)
      );
      if (kind === "INSIDE") return true;
    }
  }
  return false;
}

// True when the surfaces of the two meshes go THROUGH each other: an edge of
// one pierces a face of the other, more than `tolerance` deep on each side.
// A cutter merely standing against the host (or sunk less than the
// tolerance in it) does not cross it.
export function doMesh3dsCross(a, b, tolerance = CONTACT_TOLERANCE_M) {
  if (!a?.faces?.length || !b?.faces?.length) return false;
  return (
    doEdgesPierceFaces(a, b, tolerance) || doEdgesPierceFaces(b, a, tolerance)
  );
}
