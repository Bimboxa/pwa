import assert from "node:assert/strict";
import test from "node:test";

import buildRevolveMesh, {
  REVOLVE_MAX_FACES,
  getRevolveSegments,
} from "./buildRevolveMesh.js";

const ORIGIN = { x: 0, y: 0, z: 0 };
const Z = { x: 0, y: 0, z: 1 };

const radiusZ = (v) => Math.hypot(v.x, v.y);

test("full turn of a vertical segment is a closed cylinder", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 2, y: 0, z: 0 },
      { x: 2, y: 0, z: 3 },
    ],
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: 360,
    segments: 16,
  });
  assert.equal(mesh.vertices.length, 32);
  assert.equal(mesh.faces.length, 16);
  for (const v of mesh.vertices) assert.ok(Math.abs(radiusZ(v) - 2) < 1e-9);
  for (const face of mesh.faces) assert.equal(face.loop.length, 4);
  // seam welded: every vertex is used by two faces
  const uses = new Map();
  for (const face of mesh.faces) {
    for (const i of face.loop) uses.set(i, (uses.get(i) || 0) + 1);
  }
  for (const count of uses.values()) assert.equal(count, 2);
});

test("quarter turn keeps both end rings", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 1, y: 0, z: 0 },
      { x: 2, y: 0, z: 1 },
      { x: 2, y: 0, z: 2 },
    ],
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: 90,
    segments: 4,
  });
  assert.equal(mesh.vertices.length, 15);
  assert.equal(mesh.faces.length, 8);
  // the last ring of the first point sits at +90° around Z
  const end = mesh.vertices[4];
  assert.ok(Math.abs(end.x) < 1e-9 && Math.abs(end.y - 1) < 1e-9);
});

test("negative angle turns the other way", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 1, y: 0, z: 0 },
      { x: 1, y: 0, z: 1 },
    ],
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: -90,
    segments: 2,
  });
  const end = mesh.vertices[2];
  assert.ok(Math.abs(end.x) < 1e-9 && Math.abs(end.y + 1) < 1e-9);
});

test("a point on the axis is a single pole with triangle faces", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 0, y: 0, z: 2 },
      { x: 1, y: 0, z: 0 },
    ],
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: 360,
    segments: 8,
  });
  assert.equal(mesh.vertices.length, 9);
  assert.equal(mesh.faces.length, 8);
  for (const face of mesh.faces) assert.equal(face.loop.length, 3);
});

test("a segment lying on the axis gives no face", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 2 },
    ],
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: 360,
    segments: 8,
  });
  assert.equal(mesh, null);
});

test("oblique axis keeps the distance to the axis", () => {
  const axisOrigin = { x: 1, y: 2, z: 3 };
  const axisDir = { x: 1, y: 1, z: 1 };
  const profile = [
    { x: 3, y: 2, z: 3 },
    { x: 4, y: 2, z: 5 },
  ];
  const mesh = buildRevolveMesh({
    profile,
    axisOrigin,
    axisDir,
    angleDeg: 180,
    segments: 6,
  });
  const n = 1 / Math.sqrt(3);
  const dist = (v) => {
    const d = { x: v.x - 1, y: v.y - 2, z: v.z - 3 };
    const along = (d.x + d.y + d.z) * n;
    return Math.hypot(d.x - along * n, d.y - along * n, d.z - along * n);
  };
  const r0 = dist(profile[0]);
  for (let k = 0; k < 7; k += 1) {
    assert.ok(Math.abs(dist(mesh.vertices[k]) - r0) < 1e-9);
  }
});

test("a skew segment is split into triangles", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 1 },
    ],
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: 90,
    segments: 2,
  });
  assert.equal(mesh.faces.length, 4);
  for (const face of mesh.faces) assert.equal(face.loop.length, 3);
});

test("a closed profile revolves as a torus", () => {
  const mesh = buildRevolveMesh({
    profile: [
      { x: 2, y: 0, z: 0 },
      { x: 3, y: 0, z: 0 },
      { x: 3, y: 0, z: 1 },
    ],
    closed: true,
    axisOrigin: ORIGIN,
    axisDir: Z,
    angleDeg: 360,
    segments: 8,
  });
  assert.equal(mesh.faces.length, 24);
});

test("segments follow the swept fraction and the face cap", () => {
  assert.equal(
    getRevolveSegments({
      angleDeg: 360,
      segmentsPerCircle: 64,
      profileSegmentCount: 3,
    }),
    64
  );
  assert.equal(
    getRevolveSegments({
      angleDeg: 90,
      segmentsPerCircle: 64,
      profileSegmentCount: 3,
    }),
    16
  );
  const capped = getRevolveSegments({
    angleDeg: 360,
    segmentsPerCircle: 256,
    profileSegmentCount: 100,
  });
  assert.ok(capped * 100 <= REVOLVE_MAX_FACES);
});
