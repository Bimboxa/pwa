import assert from "node:assert/strict";
import { test } from "node:test";

import { buildEdgeMap } from "./mesh3dTopology.js";
import splitMesh3dAlongPath from "./splitMesh3dAlongPath.js";

const v = (x, y, z) => ({ x, y, z });

// Box [0,2]×[0,1]×[0,1], faces CCW seen from outside.
function makeBox() {
  return {
    vertices: [
      v(0, 0, 0),
      v(2, 0, 0),
      v(2, 1, 0),
      v(0, 1, 0),
      v(0, 0, 1),
      v(2, 0, 1),
      v(2, 1, 1),
      v(0, 1, 1),
    ],
    faces: [
      { loop: [0, 3, 2, 1], holes: [] }, // bottom
      { loop: [4, 5, 6, 7], holes: [] }, // top
      { loop: [0, 1, 5, 4], holes: [] }, // front (y = 0)
      { loop: [1, 2, 6, 5], holes: [] }, // x = 2
      { loop: [2, 3, 7, 6], holes: [] }, // back (y = 1)
      { loop: [3, 0, 4, 7], holes: [] }, // x = 0
    ],
  };
}

// Every edge of a closed mesh is shared by exactly two faces, walked in
// opposite directions.
function assertClosed(mesh) {
  const edges = buildEdgeMap(mesh);
  for (const key of edges.keys()) {
    const [a, b] = key.split("_");
    assert.ok(edges.has(`${b}_${a}`), `edge ${key} has no partner`);
  }
}

test("a path over three faces cuts each of them", () => {
  // Back edge of the top → front edge of the top → down the front → across
  // the bottom to its back edge.
  const path = [v(1, 1, 1), v(1, 0, 1), v(1, 0, 0), v(1, 1, 0)];
  const split = splitMesh3dAlongPath(makeBox(), path);
  assert.ok(split);
  assert.equal(split.mesh.faces.length, 9);
  // One vertex per path point: junctions are shared, not duplicated.
  assert.equal(split.mesh.vertices.length, 12);
  assertClosed(split.mesh);
});

test("a path with a dangling end cuts nothing", () => {
  const path = [v(1, 0.5, 1), v(1, 0, 1), v(1, 0, 0)];
  assert.equal(splitMesh3dAlongPath(makeBox(), path), null);
  const reversed = [...path].reverse();
  assert.equal(splitMesh3dAlongPath(makeBox(), reversed), null);
});

test("a path with a segment off the mesh cuts nothing", () => {
  const path = [v(1, 1, 1), v(1, 0, 1), v(1, -1, 1)];
  assert.equal(splitMesh3dAlongPath(makeBox(), path), null);
});

test("a segment along an existing edge is skipped", () => {
  // Along the front top edge, then down the front face.
  const path = [v(0.5, 0, 1), v(1, 0, 1), v(1, 0, 0)];
  const split = splitMesh3dAlongPath(makeBox(), path);
  assert.ok(split);
  assert.equal(split.mesh.faces.length, 7);
  assertClosed(split.mesh);
});

test("a path only along existing edges cuts nothing", () => {
  const path = [v(0, 0, 1), v(2, 0, 1), v(2, 0, 0)];
  assert.equal(splitMesh3dAlongPath(makeBox(), path), null);
});

test("a closed path around the box cuts its four faces", () => {
  const path = [v(1, 0, 1), v(1, 0, 0), v(1, 1, 0), v(1, 1, 1)];
  const split = splitMesh3dAlongPath(makeBox(), path, { closed: true });
  assert.ok(split);
  assert.equal(split.mesh.faces.length, 10);
  assert.equal(split.mesh.vertices.length, 12);
  assertClosed(split.mesh);
});

test("a closed path inside one face becomes a face and a hole", () => {
  const path = [v(0.5, 0.25, 1), v(1.5, 0.25, 1), v(1, 0.75, 1)];
  const split = splitMesh3dAlongPath(makeBox(), path, { closed: true });
  assert.ok(split);
  assert.equal(split.mesh.faces.length, 7);
  assert.equal(split.mesh.faces[1].holes.length, 1);
});

test("a single-face path still cuts its face", () => {
  const path = [v(1, 0, 1), v(1.2, 0.5, 1), v(1, 1, 1)];
  const split = splitMesh3dAlongPath(makeBox(), path);
  assert.ok(split);
  assert.equal(split.mesh.faces.length, 7);
  assertClosed(split.mesh);
});

test("a path drawn on the shrunk display is moved onto the faces", () => {
  // Display shrunk by 10 mm: top at z = 0.99, front at y = 0.01.
  const path = [v(1, 0.99, 0.99), v(1, 0.01, 0.99), v(1, 0.01, 0.01)];
  assert.equal(splitMesh3dAlongPath(makeBox(), path), null);
  const split = splitMesh3dAlongPath(makeBox(), path, { snap: true });
  assert.ok(split);
  assert.equal(split.mesh.faces.length, 8);
  assert.equal(split.mesh.vertices.length, 11);
  assertClosed(split.mesh);
});
