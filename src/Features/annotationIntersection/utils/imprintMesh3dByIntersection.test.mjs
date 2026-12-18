import assert from "node:assert/strict";
import { test } from "node:test";

import isMesh3dClosed from "../../annotationMesh3d/utils/isMesh3dClosed.js";
import {
  getFaceArea,
  getFaceLoops,
} from "../../annotationMesh3d/utils/mesh3dTopology.js";

import imprintMesh3dByIntersection from "./imprintMesh3dByIntersection.js";

const v = (x, y, z) => ({ x, y, z });
const totalArea = (mesh) =>
  mesh.faces.reduce((sum, face) => sum + getFaceArea(mesh.vertices, face), 0);

// Closed prism of a CCW plan polygon between z0 and z1.
function prism(polygon, z0, z1) {
  const mesh = { vertices: [], faces: [] };
  const n = polygon.length;
  for (const p of polygon) mesh.vertices.push(v(p.x, p.y, z0));
  for (const p of polygon) mesh.vertices.push(v(p.x, p.y, z1));
  mesh.faces.push(
    { loop: polygon.map((_, i) => i).reverse(), holes: [] },
    { loop: polygon.map((_, i) => n + i), holes: [] }
  );
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    mesh.faces.push({ loop: [i, j, n + j, n + i], holes: [] });
  }
  return mesh;
}

const box = (x0, y0, z0, x1, y1, z1) =>
  prism([v(x0, y0), v(x1, y0), v(x1, y1), v(x0, y1)], z0, z1);

// Every face of the mesh lies on ONE side of `side` (a signed function of a
// point, 0 on the other surface): the curve is an edge everywhere.
function assertNoFaceStraddles(mesh, side, tolerance = 2e-3) {
  mesh.faces.forEach((face, faceIndex) => {
    let hasIn = false;
    let hasOut = false;
    for (const loop of getFaceLoops(face)) {
      for (const vi of loop) {
        const s = side(mesh.vertices[vi]);
        if (s > tolerance) hasOut = true;
        if (s < -tolerance) hasIn = true;
      }
    }
    assert.ok(!(hasIn && hasOut), `face ${faceIndex} straddles the surface`);
  });
}

// Signed distance-like function of a box: negative inside.
const boxSide = (x0, y0, z0, x1, y1, z1) => (p) =>
  Math.max(x0 - p.x, p.x - x1, y0 - p.y, p.y - y1, z0 - p.z, p.z - z1);

test("a sheet going through a box: a closed section on the box, a chord on the sheet", () => {
  const cube = box(0, 0, 0, 2, 2, 2);
  const sheet = {
    vertices: [v(-1, -1, 1), v(3, -1, 1), v(3, 3, 1), v(-1, 3, 1)],
    faces: [{ loop: [0, 1, 2, 3], holes: [] }],
  };

  const onCube = imprintMesh3dByIntersection(cube, [sheet]);
  assert.ok(onCube);
  assert.equal(onCube.danglingCount, 0);
  // The four side faces are cut in two, top and bottom untouched.
  assert.equal(onCube.mesh.faces.length, 10);
  assert.ok(isMesh3dClosed(onCube.mesh));
  assert.ok(Math.abs(totalArea(onCube.mesh) - 24) < 1e-9);
  assertNoFaceStraddles(onCube.mesh, (p) => p.z - 1);

  // On the sheet: the outline of the section, a loop inside the face.
  const onSheet = imprintMesh3dByIntersection(sheet, [cube]);
  assert.ok(onSheet);
  assert.equal(onSheet.mesh.faces.length, 2);
  assert.equal(onSheet.mesh.faces[0].holes.length, 1);
  assert.ok(Math.abs(totalArea(onSheet.mesh) - 16) < 1e-9);
  assert.ok(
    Math.abs(getFaceArea(onSheet.mesh.vertices, onSheet.mesh.faces[1]) - 4) <
      1e-9
  );
});

test("two overlapping boxes: each one gets the curve, faces keep their index", () => {
  const a = box(0, 0, 0, 2, 2, 2);
  const b = box(1, 1, 1, 3, 3, 3);
  const onA = imprintMesh3dByIntersection(a, [b]);
  const onB = imprintMesh3dByIntersection(b, [a]);
  assert.ok(onA && onB);
  for (const [result, source, side] of [
    [onA, a, boxSide(1, 1, 1, 3, 3, 3)],
    [onB, b, boxSide(0, 0, 0, 2, 2, 2)],
  ]) {
    assert.equal(result.danglingCount, 0);
    // Three faces carry an L-shaped curve: one more face each.
    assert.equal(result.mesh.faces.length, 9);
    assert.ok(isMesh3dClosed(result.mesh));
    assert.ok(Math.abs(totalArea(result.mesh) - 24) < 1e-9);
    assertNoFaceStraddles(result.mesh, side);
    // The source mesh is not mutated.
    assert.equal(source.faces.length, 6);
    assert.equal(source.vertices.length, 8);
  }
});

test("meshes that do not go through each other: nothing drawn", () => {
  const a = box(0, 0, 0, 1, 1, 1);
  assert.equal(imprintMesh3dByIntersection(a, [box(2, 0, 0, 3, 1, 1)]), null);
  // Face on face (a contact): no crossing curve.
  assert.equal(imprintMesh3dByIntersection(a, [box(1, 0, 0, 2, 1, 1)]), null);
});

test("a volume standing on a slab leaves the outline of its base", () => {
  const slab = box(0, 0, 0, 4, 4, 0.2);
  const column = box(1, 1, 0.2, 2, 2, 3);
  const onSlab = imprintMesh3dByIntersection(slab, [column]);
  assert.ok(onSlab);
  assert.equal(onSlab.mesh.faces.length, 7);
  assert.equal(onSlab.mesh.faces[1].holes.length, 1);
  // Nothing new on the column: the curve runs along its own edges.
  assert.equal(imprintMesh3dByIntersection(column, [slab]), null);
});

test("a sheet stopping inside a box: the dangling curve is not drawn", () => {
  const cube = box(0, 0, 0, 2, 2, 2);
  const sheet = {
    vertices: [v(-1, -1, 1), v(1, -1, 1), v(1, 3, 1), v(-1, 3, 1)],
    faces: [{ loop: [0, 1, 2, 3], holes: [] }],
  };
  const onCube = imprintMesh3dByIntersection(cube, [sheet]);
  assert.ok(onCube);
  // The x = 0 face is cut edge to edge; the y = 0 and y = 2 faces carry a
  // curve that stops in the middle.
  assert.equal(onCube.mesh.faces.length, 7);
  assert.equal(onCube.danglingCount, 2);
  assert.ok(isMesh3dClosed(onCube.mesh));
});

test("three meshes: the second curve is drawn across the pieces of the first", () => {
  const cube = box(0, 0, 0, 2, 2, 2);
  const sheet = (loop) => ({
    vertices: loop,
    faces: [{ loop: [0, 1, 2, 3], holes: [] }],
  });
  const horizontal = sheet([
    v(-1, -1, 1),
    v(3, -1, 1),
    v(3, 3, 1),
    v(-1, 3, 1),
  ]);
  const vertical = sheet([v(1, -1, -1), v(1, 3, -1), v(1, 3, 3), v(1, -1, 3)]);
  const result = imprintMesh3dByIntersection(cube, [horizontal, vertical]);
  assert.ok(result);
  assert.equal(result.danglingCount, 0);
  // y faces: 4 pieces each; x faces: 2; top and bottom: 2.
  assert.equal(result.mesh.faces.length, 16);
  assert.ok(isMesh3dClosed(result.mesh));
  assert.ok(Math.abs(totalArea(result.mesh) - 24) < 1e-9);
  assertNoFaceStraddles(result.mesh, (p) => p.z - 1);
  assertNoFaceStraddles(result.mesh, (p) => p.x - 1);
});

// The user case: a 4 m high wall block and an open revolved dome (64 chords,
// rings at the altitudes of its profile, closed by a fan at the apex) whose
// base circle is tangent to the outer face of the block.
const RINGS = [
  [3.20739, 0],
  [1.4935, 3],
  [1.26012, 3.2165],
  [1.01266, 3.4168],
  [0.75225, 3.6],
  [0.38517, 3.817],
];
const SEGMENTS = 64;
const APEX_Z = 4;

function dome() {
  const mesh = { vertices: [], faces: [] };
  for (const [radius, z] of RINGS) {
    for (let i = 0; i < SEGMENTS; i++) {
      const angle = Math.PI - (2 * Math.PI * i) / SEGMENTS;
      mesh.vertices.push(
        v(radius * Math.cos(angle), radius * Math.sin(angle), z)
      );
    }
  }
  const apex = mesh.vertices.length;
  mesh.vertices.push(v(0, 0, APEX_Z));
  for (let ring = 0; ring < RINGS.length - 1; ring++) {
    for (let i = 0; i < SEGMENTS; i++) {
      const j = (i + 1) % SEGMENTS;
      const a = ring * SEGMENTS;
      const b = (ring + 1) * SEGMENTS;
      mesh.faces.push({ loop: [a + i, b + i, b + j, a + j], holes: [] });
    }
  }
  const last = (RINGS.length - 1) * SEGMENTS;
  for (let i = 0; i < SEGMENTS; i++) {
    mesh.faces.push({
      loop: [last + i, apex, last + ((i + 1) % SEGMENTS)],
      holes: [],
    });
  }
  return mesh;
}

const BLOCK = [-3.20739, -3.00738, 0, -1.78189, 3.00738, 4];

test("user case: a wall block and a revolved dome", () => {
  const block = box(...BLOCK);
  const shell = dome();
  const blockSide = boxSide(...BLOCK);

  const onDome = imprintMesh3dByIntersection(shell, [block]);
  assert.ok(onDome);
  assert.equal(onDome.danglingCount, 0);
  assert.ok(onDome.mesh.faces.length > shell.faces.length);
  assert.ok(Math.abs(totalArea(onDome.mesh) - totalArea(shell)) < 1e-6);
  assertNoFaceStraddles(onDome.mesh, blockSide);
  // The original faces keep their index (painted parts follow).
  shell.faces.forEach((face, faceIndex) => {
    const next = new Set(onDome.mesh.faces[faceIndex].loop);
    assert.ok(face.loop.some((vi) => next.has(vi)));
  });

  // Removing the faces inside the block leaves the rest of the dome.
  const centroid = (face) => {
    const sum = v(0, 0, 0);
    for (const vi of face.loop) {
      const p = onDome.mesh.vertices[vi];
      sum.x += p.x / face.loop.length;
      sum.y += p.y / face.loop.length;
      sum.z += p.z / face.loop.length;
    }
    return sum;
  };
  const inside = onDome.mesh.faces.filter(
    (face) => blockSide(centroid(face)) < 0
  );
  assert.ok(inside.length > 10);
  const insideArea = inside.reduce(
    (sum, face) => sum + getFaceArea(onDome.mesh.vertices, face),
    0
  );
  assert.ok(insideArea > 1 && insideArea < totalArea(shell) / 2);

  const onBlock = imprintMesh3dByIntersection(block, [shell]);
  assert.ok(onBlock);
  assert.equal(onBlock.danglingCount, 0);
  assert.ok(isMesh3dClosed(onBlock.mesh));
  assert.ok(Math.abs(totalArea(onBlock.mesh) - totalArea(block)) < 1e-6);
  // The inner face (x max) is cut by the curve of the dome, the outer one
  // (tangent to the base circle) is not.
  assert.ok(onBlock.mesh.faces.length >= 8);
});
