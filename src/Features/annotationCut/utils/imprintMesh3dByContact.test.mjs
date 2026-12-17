import assert from "node:assert/strict";
import { test } from "node:test";

import { isMesh3dOriented } from "../../annotationMesh3d/utils/isMesh3dClosed.js";
import { getFaceArea } from "../../annotationMesh3d/utils/mesh3dTopology.js";

import imprintMesh3dByContact, {
  doMesh3dsCross,
} from "./imprintMesh3dByContact.js";

const v = (x, y, z) => ({ x, y, z });
const totalArea = (mesh) =>
  mesh.faces.reduce((sum, face) => sum + getFaceArea(mesh.vertices, face), 0);

// Closed prism of a CCW plan polygon between z0 and z1, appended to `mesh`.
function addPrism(mesh, polygon, z0, z1) {
  const base = mesh.vertices.length;
  const n = polygon.length;
  for (const p of polygon) mesh.vertices.push(v(p.x, p.y, z0));
  for (const p of polygon) mesh.vertices.push(v(p.x, p.y, z1));
  const bottom = polygon.map((_, i) => base + i).reverse();
  const top = polygon.map((_, i) => base + n + i);
  mesh.faces.push({ loop: bottom, holes: [] }, { loop: top, holes: [] });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    mesh.faces.push({
      loop: [base + i, base + j, base + n + j, base + n + i],
      holes: [],
    });
  }
  return mesh;
}

const box = (x0, y0, z0, x1, y1, z1) =>
  addPrism(
    { vertices: [], faces: [] },
    [v(x0, y0), v(x1, y0), v(x1, y1), v(x0, y1)],
    z0,
    z1
  );

// The user case: a curved sheet wall — a 4 m radius arc in 3° chords, 3 m
// high — and a staircase standing against its inner side.
const RADIUS = 4;
const WALL_HEIGHT = 3;
const STEP_DEG = 3;
const arcPoint = (deg) =>
  v(
    RADIUS * Math.cos((deg * Math.PI) / 180),
    RADIUS * Math.sin((deg * Math.PI) / 180)
  );
const ARC = [];
for (let deg = -60; deg <= 60; deg += STEP_DEG) ARC.push(arcPoint(deg));

function curvedWall() {
  const mesh = { vertices: [], faces: [] };
  for (const p of ARC) mesh.vertices.push(v(p.x, p.y, 0));
  for (const p of ARC) mesh.vertices.push(v(p.x, p.y, WALL_HEIGHT));
  const n = ARC.length;
  for (let i = 0; i < n - 1; i++) {
    mesh.faces.push({ loop: [i, i + 1, n + i + 1, n + i], holes: [] });
  }
  return mesh;
}

// Point of the wall polyline at ordinate y.
function arcAt(y) {
  for (let i = 0; i < ARC.length - 1; i++) {
    const a = ARC[i];
    const b = ARC[i + 1];
    if (y >= a.y && y <= b.y) {
      const t = (y - a.y) / (b.y - a.y);
      return v(a.x + t * (b.x - a.x), y);
    }
  }
  return null;
}

// Length of the wall polyline between two ordinates.
function arcLength(y0, y1) {
  const points = [
    arcAt(y0),
    ...ARC.filter((p) => p.y > y0 && p.y < y1),
    arcAt(y1),
  ];
  let length = 0;
  for (let i = 0; i < points.length - 1; i++) {
    length += Math.hypot(
      points[i + 1].x - points[i].x,
      points[i + 1].y - points[i].y
    );
  }
  return length;
}

const STEP_WIDTH = 0.3;
const STEP_RISE = 0.25;
const STEP_COUNT = 7;
const STAIR_Y0 = -1.05;
const STAIR_X0 = 2.5;

// Micron noise, the float32 leftovers of the earlier booleans.
const noise = (i) => (((i * 7919) % 13) - 6) * 5e-7;

// One prism per step, running to the wall: its end follows the chords of the
// wall (its vertices lie on them), a few microns off. `skipApex`: the step
// facing the wall vertex at 0° ignores it — its end is ONE facet where the
// wall has two, standing ~4 mm away from the wall at that vertex.
function staircase({ skipApex = false } = {}) {
  const mesh = { vertices: [], faces: [] };
  for (let k = 0; k < STEP_COUNT; k++) {
    const y0 = STAIR_Y0 + k * STEP_WIDTH;
    const y1 = y0 + STEP_WIDTH;
    const onArc = ARC.filter(
      (p) =>
        p.y > y0 + 1e-9 &&
        p.y < y1 - 1e-9 &&
        !(skipApex && Math.abs(p.y) < 1e-9)
    );
    const polygon = [
      v(STAIR_X0, y0),
      arcAt(y0),
      ...onArc,
      arcAt(y1),
      v(STAIR_X0, y1),
    ].map((p, i) => v(p.x + noise(i + k), p.y + noise(i + 3 * k)));
    addPrism(mesh, polygon, 0, (k + 1) * STEP_RISE);
  }
  return mesh;
}

const expectedImprintArea = () => {
  let area = 0;
  for (let k = 0; k < STEP_COUNT; k++) {
    const y0 = STAIR_Y0 + k * STEP_WIDTH;
    area += arcLength(y0, y0 + STEP_WIDTH) * (k + 1) * STEP_RISE;
  }
  return area;
};

function assertCleanImprint(wall, result) {
  assert.ok(result, "the staircase leaves an imprint");
  const { mesh, area } = result;
  assert.ok(mesh.faces.length > wall.faces.length);
  assert.ok(isMesh3dOriented(mesh), "the wall stays an oriented sheet");
  assert.ok(Math.abs(totalArea(mesh) - totalArea(wall)) < 1e-6);
  assert.ok(
    Math.abs(area - expectedImprintArea()) < 0.01 * expectedImprintArea(),
    `imprint area ${area} vs ${expectedImprintArea()}`
  );

  // Only the levels of the steps: no sliver altitude.
  const levels = [0, WALL_HEIGHT];
  for (let k = 1; k <= STEP_COUNT; k++) levels.push(k * STEP_RISE);
  for (const vertex of mesh.vertices) {
    assert.ok(
      levels.some((z) => Math.abs(vertex.z - z) < 1e-4),
      `unexpected altitude ${vertex.z}`
    );
  }
  for (const face of mesh.faces) {
    assert.ok(getFaceArea(mesh.vertices, face) > 1e-4, "no sliver face");
  }

  // The wall itself did not move.
  wall.vertices.forEach((vertex, i) =>
    assert.deepEqual(mesh.vertices[i], vertex)
  );
}

test("a staircase against a curved sheet wall leaves its imprint", () => {
  const wall = curvedWall();
  const stair = staircase();
  assert.equal(doMesh3dsCross(wall, stair), false);
  const result = imprintMesh3dByContact(wall, stair);
  assertCleanImprint(wall, result);

  // The edges are there: a second « C » has nothing to add.
  assert.equal(imprintMesh3dByContact(result.mesh, stair), null);
});

test("chords that differ (a few millimetres apart) still imprint", () => {
  const wall = curvedWall();
  const stair = staircase({ skipApex: true });
  assert.equal(doMesh3dsCross(wall, stair), false);
  assertCleanImprint(wall, imprintMesh3dByContact(wall, stair));
});

test("a cutter away from the host leaves nothing", () => {
  const wall = curvedWall();
  assert.equal(imprintMesh3dByContact(wall, box(0, 0, 0, 1, 1, 1)), null);
});

test("a volume going through the host crosses it", () => {
  const wall = curvedWall();
  assert.equal(doMesh3dsCross(wall, box(3.5, -0.5, 0.5, 4.5, 0.5, 1.5)), true);
});

test("solid host: touched from outside, not from a flush cutter inside", () => {
  const host = box(0, 0, 0, 4, 4, 1);

  // A box standing ON the host.
  const standing = box(1, 1, 1, 2, 2, 2);
  assert.equal(doMesh3dsCross(host, standing), false);
  const result = imprintMesh3dByContact(host, standing);
  assert.ok(result);
  assert.ok(Math.abs(result.area - 1) < 1e-6);
  assert.equal(result.mesh.faces.length, host.faces.length + 1);

  // A pit flush with the top of the host: the boolean's job.
  const pit = box(1, 1, 0.5, 2, 2, 1);
  assert.equal(imprintMesh3dByContact(host, pit), null);
});
