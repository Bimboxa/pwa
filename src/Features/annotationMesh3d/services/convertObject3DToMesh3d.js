import { Matrix4, Vector3 } from "three";

import { getSolidMeshesFromObject3D } from "Features/threedEditor/js/utilsAnnotationsManager/getSolidMeshFromObject3D";
import getTriangleFaceLabels from "Features/threedEditor/js/utilsAnnotationsManager/getTriangleFaceLabels";

import buildMesh3dFromCarvedTriangles from "../utils/buildMesh3dFromCarvedTriangles";
import buildMesh3dFromTriangles from "../utils/buildMesh3dFromTriangles";
import { getMesh3dSignedVolume } from "../utils/getMesh3dQties";
import { WELD_PRECISION_M } from "../utils/mesh3dConstants";
import isMesh3dClosed, { isMesh3dOriented } from "../utils/isMesh3dClosed";
import { getLoopAreaVector, reverseFace } from "../utils/mesh3dTopology";
import orientMesh3dFaces from "../utils/orientMesh3d";

// Beyond this the source is a generated shape (sampled arcs...), not something
// to hand-edit face by face.
const MAX_FACES = 2000;

// Freezes the LIVE 3D object of a regular annotation into a face mesh, in
// base-map-local meters. Reading the scene object — not the db row — makes
// the conversion WYSIWYG: template overrides, thick-wall outlines and arc
// sampling are already applied to it. The faces a break point separates
// (geometry.userData.triParts) stay apart even when coplanar, so the face
// selection matches the face hover (getFaceRegion). So do the inner zones of
// a surface cut by its inner lines (object.userData.innerZonesLocal, written
// by createAnnotationObject3D): the ring around a loop and the loop become
// two faces, the inner lines the edges between them. An inner line that
// delimits no zone is not kept.
//
// A zone recessed by the whole thickness of the surface (« Décaissé » down
// to the bottom) has its top lying on its bottom: the two coincident caps
// would cancel out (buildMesh3dFromTriangles) and leave a hole nothing can be
// picked in. With options.allowOpen, such a zone is kept as ONE face — a
// sheet closing the hole, appended after the faces of the solid and counted
// in `sheetFaceCount` on the returned mesh (getMesh3dSolidPart reads the
// solid without them). Deleting it leaves the closed frame.
//
// Returns the LOCAL mesh with ABSOLUTE local z (the annotation's offsetZ is
// baked in the geometry; the caller re-bases it), or null when the solid is
// not convertible: CSG-carved, neither closed nor a single flat face, etc.
//
// options.allowOpen: an OPEN mesh of several faces (the zero-thickness quads
// of a PX polyline wall, a sloped band...) is returned instead of null — for
// the face selection (getDisplayedMesh3d) and, when its faces are
// consistently oriented (isMesh3dOriented), for the writes that opt in
// (getEditableMesh3d allowOpen). Such a mesh is wound away from its centroid
// (a ring of walls faces outward, like buildRibbonMesh3d) — a convention
// that is harmless for an open chain, whose faces only need to agree with
// each other. A soup whose faces disagree is returned as it is (display).
//
// options.carved: the object IS the output of a CSG subtraction (the
// « Soustraire définitivement » bake): its coplanar triangles only share
// partial edges (T-junctions), so the faces are rebuilt by a 2D union per
// plane (buildMesh3dFromCarvedTriangles) instead of by edge connectivity.
//
// options.maxFaces: face cap in place of MAX_FACES, for a caller that freezes
// a generated shape on purpose (a baked revolution: 64 quads per profile
// segment) and never hand-edits it.
export default function convertObject3DToMesh3d(
  object,
  baseMapGroup,
  { allowOpen = false, carved = false, maxFaces = MAX_FACES } = {}
) {
  if (!object || !baseMapGroup) return null;
  const solids = getSolidMeshesFromObject3D(object);
  if (!solids.length) return null;
  if (!carved && solids.some((mesh) => mesh.userData?.hasSubtraction)) {
    return null;
  }

  baseMapGroup.updateWorldMatrix(true, false);
  const worldToLocal = new Matrix4().copy(baseMapGroup.matrixWorld).invert();

  const positions = [];
  // One face label per triangle (break points), 0 for a solid without any.
  const labels = [];
  let hasLabels = false;
  const v = new Vector3();
  const toLocal = new Matrix4();
  for (const mesh of solids) {
    const position = mesh.geometry?.getAttribute("position");
    if (!position) continue;
    const index = mesh.geometry.getIndex();
    mesh.updateWorldMatrix(true, false);
    toLocal.multiplyMatrices(worldToLocal, mesh.matrixWorld);
    const count = index ? index.count : position.count;
    const triLabels = carved ? null : getTriangleFaceLabels(mesh.geometry);
    if (triLabels) hasLabels = true;
    const triCount = Math.floor(count / 3);
    for (let t = 0; t < triCount; t++) labels.push(triLabels?.[t] ?? 0);
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(
        toLocal
      );
      positions.push(v.x, v.y, v.z);
    }
  }
  if (positions.length < 9) return null;

  // Cap zone of every triangle (0: none, sign: facing up / down).
  const triZones = new Int32Array(labels.length);
  if (!carved && applyInnerZoneLabels(positions, labels, object, triZones)) {
    hasLabels = true;
  }
  const sheets = allowOpen
    ? extractZoneSheets(positions, labels, triZones)
    : null;

  let mesh = carved
    ? buildMesh3dFromCarvedTriangles({ positions })
    : buildMesh3dFromTriangles({
        positions: sheets ? sheets.solidPositions : positions,
        labels: hasLabels ? (sheets ? sheets.solidLabels : labels) : null,
      });
  if (!mesh || mesh.faces.length > (maxFaces ?? MAX_FACES)) return null;

  mesh = finalizeSolid(mesh, { allowOpen });
  return mesh && sheets ? appendSheetFaces(mesh, sheets) : mesh;
}

// Orientation of the converted solid (null when it is not convertible).
function finalizeSolid(mesh, { allowOpen }) {
  // triangulateAnnotationGeometry (sloped tops, break points...) winds its
  // side walls along the drawn outline while its caps always look up / down:
  // an outline drawn clockwise gives a watertight solid whose walls disagree
  // with its caps. Re-wound face by face, it is the closed mesh it looks like.
  if (!isMesh3dClosed(mesh)) {
    const oriented = orientMesh3dFaces(mesh);
    if (isMesh3dClosed(oriented)) mesh = oriented;
  }

  if (isMesh3dClosed(mesh)) {
    // Builders do not guarantee outward winding (the pixel → local Y flip).
    return getMesh3dSignedVolume(mesh) < 0
      ? { vertices: mesh.vertices, faces: mesh.faces.map(reverseFace) }
      : mesh;
  }
  // A flat polygon (height 0) is a one-face sheet.
  if (mesh.faces.length === 1) return mesh;
  if (!allowOpen) return null;
  return isMesh3dOriented(mesh) ? orientAwayFromCentroid(mesh) : mesh;
}

// |normal.z| (unit) above which a triangle belongs to a cap of the surface.
const ZONE_CAP_MIN_NZ = 0.5;

function isInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > y !== b.y > y &&
      x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

// Inner zones of a surface → face labels: a cap triangle gets the zone its
// centre lies in, combined with its break-point label. Returns whether any
// label was written (`labels` is edited in place).
function applyInnerZoneLabels(positions, labels, object, triZones) {
  const zones = object.userData?.innerZonesLocal;
  if (!(zones?.length >= 2)) return false;
  const base = zones.length + 1;
  let applied = false;
  for (let t = 0; t < labels.length; t++) {
    const o = 9 * t;
    const ux = positions[o + 3] - positions[o];
    const uy = positions[o + 4] - positions[o + 1];
    const uz = positions[o + 5] - positions[o + 2];
    const vx = positions[o + 6] - positions[o];
    const vy = positions[o + 7] - positions[o + 1];
    const vz = positions[o + 8] - positions[o + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const norm = Math.hypot(nx, ny, nz);
    let zoneId = 0;
    if (norm > 0 && Math.abs(nz) / norm >= ZONE_CAP_MIN_NZ) {
      const x = (positions[o] + positions[o + 3] + positions[o + 6]) / 3;
      const y = (positions[o + 1] + positions[o + 4] + positions[o + 7]) / 3;
      const index = zones.findIndex((polygons) =>
        polygons.some(
          (polygon) =>
            isInRing(x, y, polygon.points) &&
            !polygon.holes.some((hole) => isInRing(x, y, hole))
        )
      );
      zoneId = index + 1;
    }
    if (zoneId) applied = true;
    triZones[t] = nz > 0 ? zoneId : -zoneId;
    labels[t] = labels[t] * base + zoneId;
  }
  return applied;
}

// Zone caps closer than this (m) lie on each other: a zero-thickness zone.
const ZONE_SHEET_TOL_M = 1e-3;

// Zones whose top and bottom caps coincide (see the header): their cap
// triangles are taken out of the solid's soup, the ones facing up kept as
// sheets. Null when there is none.
function extractZoneSheets(positions, labels, triZones) {
  const ranges = new Map();
  for (let t = 0; t < triZones.length; t++) {
    const zoneId = Math.abs(triZones[t]);
    if (!zoneId) continue;
    let range = ranges.get(zoneId);
    if (!range) {
      range = { min: Infinity, max: -Infinity, up: false, down: false };
      ranges.set(zoneId, range);
    }
    if (triZones[t] > 0) range.up = true;
    else range.down = true;
    for (let c = 0; c < 3; c++) {
      const z = positions[9 * t + 3 * c + 2];
      if (z < range.min) range.min = z;
      if (z > range.max) range.max = z;
    }
  }
  const flat = new Set();
  for (const [zoneId, range] of ranges) {
    if (range.up && range.down && range.max - range.min <= ZONE_SHEET_TOL_M) {
      flat.add(zoneId);
    }
  }
  if (!flat.size) return null;

  const solidPositions = [];
  const solidLabels = [];
  const sheetPositions = [];
  const sheetLabels = [];
  for (let t = 0; t < triZones.length; t++) {
    const isSheetZone = flat.has(Math.abs(triZones[t]));
    if (isSheetZone && triZones[t] < 0) continue;
    const target = isSheetZone ? sheetPositions : solidPositions;
    for (let i = 9 * t; i < 9 * t + 9; i++) target.push(positions[i]);
    (isSheetZone ? sheetLabels : solidLabels).push(labels[t]);
  }
  if (solidPositions.length < 9) return null;
  return { solidPositions, solidLabels, sheetPositions, sheetLabels };
}

// The sheets as faces appended to the solid's mesh, their vertices welded on
// the solid's ones (the sheet shares the foot of the risers around it).
function appendSheetFaces(mesh, sheets) {
  const sheetMesh = buildMesh3dFromTriangles({
    positions: sheets.sheetPositions,
    labels: sheets.sheetLabels,
  });
  if (!sheetMesh?.faces.length) return mesh;
  const vertices = mesh.vertices.map((v) => ({ ...v }));
  const tolSq = WELD_PRECISION_M * WELD_PRECISION_M;
  const remap = sheetMesh.vertices.map((p) => {
    const found = vertices.findIndex(
      (v) => (v.x - p.x) ** 2 + (v.y - p.y) ** 2 + (v.z - p.z) ** 2 <= tolSq
    );
    if (found >= 0) return found;
    vertices.push({ x: p.x, y: p.y, z: p.z });
    return vertices.length - 1;
  });
  const faces = sheetMesh.faces.map((face) => ({
    loop: face.loop.map((vi) => remap[vi]),
    holes: (face.holes || []).map((hole) => hole.map((vi) => remap[vi])),
  }));
  return {
    vertices,
    faces: [...mesh.faces, ...faces],
    sheetFaceCount: faces.length,
  };
}

// Consistently oriented open mesh wound away from its centroid: the faces
// flip all together (the shared edges keep running in opposite directions)
// when their area vectors mostly point at the centroid.
function orientAwayFromCentroid(mesh) {
  const { vertices, faces } = mesh;
  const centroid = { x: 0, y: 0, z: 0 };
  for (const p of vertices) {
    centroid.x += p.x / vertices.length;
    centroid.y += p.y / vertices.length;
    centroid.z += p.z / vertices.length;
  }
  let outward = 0;
  for (const face of faces) {
    const area = getLoopAreaVector(vertices, face.loop);
    const c = { x: 0, y: 0, z: 0 };
    for (const vi of face.loop) {
      c.x += vertices[vi].x / face.loop.length;
      c.y += vertices[vi].y / face.loop.length;
      c.z += vertices[vi].z / face.loop.length;
    }
    outward +=
      area.x * (c.x - centroid.x) +
      area.y * (c.y - centroid.y) +
      area.z * (c.z - centroid.z);
  }
  return outward < 0 ? { vertices, faces: faces.map(reverseFace) } : mesh;
}
