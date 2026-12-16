// node src/Features/annotationMesh3d/utils/getMesh3dSmoothSurfaces.test.mjs
import assert from "node:assert/strict";

import { getMesh3dFacesEdges } from "./getMesh3dComponentParts.js";
import getMesh3dEdgeFolds from "./getMesh3dEdgeFolds.js";
import getMesh3dSmoothSurfaces, {
  getSmoothSeamKeys,
  isSmoothSeam,
} from "./getMesh3dSmoothSurfaces.js";

// Closed prism on a regular N-gon: N side quads (faces 0 … N-1), bottom (N),
// top (N + 1). Two neighbor sides fold by 360 / N degrees.
function buildPrism(n) {
  const vertices = [];
  for (const z of [0, 1]) {
    for (let i = 0; i < n; i++) {
      const angle = (2 * Math.PI * i) / n;
      vertices.push({ x: Math.cos(angle), y: Math.sin(angle), z });
    }
  }
  const faces = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push({ loop: [i, j, n + j, n + i], holes: [] });
  }
  faces.push({ loop: [...Array(n).keys()].reverse(), holes: [] });
  faces.push({ loop: [...Array(n).keys()].map((i) => n + i), holes: [] });
  return { vertices, faces };
}

function getSurfaces(mesh, angleDeg) {
  const folds = getMesh3dEdgeFolds(mesh);
  const seamKeys = getSmoothSeamKeys(
    folds.map(({ a, b }) => [a, b]),
    folds.map(({ foldDeg }) => foldDeg),
    angleDeg
  );
  return getMesh3dSmoothSurfaces(getMesh3dFacesEdges(mesh), seamKeys);
}

// seam rule

assert.equal(isSmoothSeam(null, 25), false, "border edge");
assert.equal(isSmoothSeam(0, 25), false, "coplanar split");
assert.equal(isSmoothSeam(15, 25), true);
assert.equal(isSmoothSeam(25, 25), true, "tie");
assert.equal(isSmoothSeam(90, 25), false);

// 24-sided cylinder (15° folds), 25°: the side is one surface, caps apart

{
  const n = 24;
  const surfaces = getSurfaces(buildPrism(n), 25);
  const side = surfaces.get(3);
  assert.equal(side.faceIndices.length, n);
  assert.equal(side.id, 0);
  assert.equal(surfaces.get(0), side, "one object per surface");
  // outline: the two rims
  assert.equal(side.borderEdges.length, 2 * n);
  assert.ok(side.borderEdges.every(([a, b]) => a < b));
  assert.deepEqual(surfaces.get(n).faceIndices, [n]);
  assert.deepEqual(surfaces.get(n + 1).faceIndices, [n + 1]);
  assert.equal(surfaces.get(n).borderEdges.length, n);
}

// same cylinder, 10°: every facet on its own

{
  const n = 24;
  const surfaces = getSurfaces(buildPrism(n), 10);
  for (let i = 0; i < n + 2; i++) {
    assert.deepEqual(surfaces.get(i).faceIndices, [i]);
  }
  assert.equal(surfaces.get(0).borderEdges.length, 4);
}

// box (90° folds), 25°: six faces

{
  const surfaces = getSurfaces(buildPrism(4), 25);
  assert.equal(new Set(surfaces.values()).size, 6);
}

// a flat quad split in two by a drawn line: the coplanar split is a border

{
  const mesh = {
    vertices: [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
      { x: 2, y: 1, z: 0 },
      { x: 1, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
    ],
    faces: [
      { loop: [0, 1, 4, 5], holes: [] },
      { loop: [1, 2, 3, 4], holes: [] },
    ],
  };
  const surfaces = getSurfaces(mesh, 25);
  assert.deepEqual(surfaces.get(0).faceIndices, [0]);
  assert.deepEqual(surfaces.get(1).faceIndices, [1]);
}

// a hidden face (left out of facesEdges) does not join its neighbors

{
  const n = 24;
  const mesh = buildPrism(n);
  const skip = new Set([0]);
  const folds = getMesh3dEdgeFolds(mesh, { skipFaceIndices: skip });
  const seamKeys = getSmoothSeamKeys(
    folds.map(({ a, b }) => [a, b]),
    folds.map(({ foldDeg }) => foldDeg),
    25
  );
  const surfaces = getMesh3dSmoothSurfaces(
    getMesh3dFacesEdges(mesh).filter(({ faceIndex }) => faceIndex !== 0),
    seamKeys
  );
  assert.equal(surfaces.has(0), false);
  assert.equal(surfaces.get(5).faceIndices.length, n - 1);
}

console.log("getMesh3dSmoothSurfaces: ok");
