import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  Path,
  Shape,
} from "three";

import getPlaneCrossing, { PLANE_CROSSING } from "./getPlaneCrossing.js";
import getPlanarSoupPlane from "./getPlanarSoupPlane.js";
import splitSolidByBrush, {
  buildHalfSpaceGeometry,
  dropZeroThicknessMembranes,
  sanitizeGeometry,
  weldSoupPositions,
} from "./splitSolidByBrush.js";
import {
  getSoupArea,
  getSoupVolume,
} from "../../threedEditor/js/utilsAnnotationsManager/getSoupMeasures.js";

const soup = (geometry) => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  return sanitizeGeometry(flat);
};
const positionsOf = (geometry) => soup(geometry).getAttribute("position").array;
const volumeOf = (geometry) => Math.abs(getSoupVolume(soup(geometry)));
const areaOf = (geometry) => getSoupArea(soup(geometry));

// Horizontal rectangle [x0, x1] × [y0, y1] at height z, as 2 triangles.
const sheet = (x0, y0, x1, y1, z) => [
  ...[x0, y0, z, x1, y0, z, x1, y1, z],
  ...[x0, y0, z, x1, y1, z, x0, y1, z],
];

// The user case: a 12.5 × 7.4 m slab, 2.96 m high, whose inner zone is dug
// down to the ground — a ring of walls.
function ringSolid() {
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(12.5, 0);
  shape.lineTo(12.5, 7.4);
  shape.lineTo(0, 7.4);
  shape.closePath();
  const hole = new Path();
  hole.moveTo(0.9, 0.9);
  hole.lineTo(0.9, 6.5);
  hole.lineTo(11.6, 6.5);
  hole.lineTo(11.6, 0.9);
  hole.closePath();
  shape.holes.push(hole);
  return soup(new ExtrudeGeometry(shape, { depth: 2.96, bevelEnabled: false }));
}

const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps;

test("getPlanarSoupPlane: flat sheet, and a non planar soup", () => {
  const plane = getPlanarSoupPlane(sheet(-2, -2, 15, 10, 2));
  assert.ok(plane);
  assert.ok(near(Math.abs(plane.normal.z), 1));
  assert.ok(near(Math.abs(plane.constant), 2));
  assert.equal(getPlanarSoupPlane(positionsOf(new BoxGeometry(1, 1, 1))), null);
  assert.equal(getPlanarSoupPlane([]), null);
});

test("getPlaneCrossing: through, partial, none", () => {
  const host = positionsOf(ringSolid());
  const through = sheet(-2, -2, 15, 10, 2);
  const plane = getPlanarSoupPlane(through);
  assert.equal(
    getPlaneCrossing({
      hostPositions: host,
      plane,
      footprintPositions: through,
    }),
    PLANE_CROSSING.THROUGH
  );
  // The footprint stops in the middle of the ring.
  assert.equal(
    getPlaneCrossing({
      hostPositions: host,
      plane,
      footprintPositions: sheet(-2, -2, 6, 10, 2),
    }),
    PLANE_CROSSING.PARTIAL
  );
  // Above the host, and lying on its top face.
  for (const z of [5, 2.96]) {
    const above = sheet(-2, -2, 15, 10, z);
    assert.equal(
      getPlaneCrossing({
        hostPositions: host,
        plane: getPlanarSoupPlane(above),
        footprintPositions: above,
      }),
      PLANE_CROSSING.NONE
    );
  }
});

test("splitSolidByBrush: a horizontal plane cuts the ring in two closed solids", () => {
  const host = ringSolid();
  const total = volumeOf(host);
  const plane = getPlanarSoupPlane(sheet(-2, -2, 15, 10, 2));
  host.computeBoundingSphere();
  const halfSpace = buildHalfSpaceGeometry(plane, host.boundingSphere);
  const result = splitSolidByBrush(host, [halfSpace]);
  assert.ok(result);
  const inside = volumeOf(result.inside);
  const outside = volumeOf(result.outside);
  assert.ok(near(inside + outside, total, total * 1e-3));
  const footprint = total / 2.96;
  const [low, high] = [inside, outside].sort((a, b) => a - b);
  assert.ok(near(low, footprint * 0.96, 1e-2));
  assert.ok(near(high, footprint * 2, 1e-2));
});

test("splitSolidByBrush: a volume splits a solid, and clips a sheet (hollow)", () => {
  const host = soup(new BoxGeometry(4, 4, 4));
  const cutter = soup(new BoxGeometry(2, 2, 10));
  const solid = splitSolidByBrush(host, [cutter]);
  assert.ok(near(volumeOf(solid.inside), 16, 1e-2));
  assert.ok(near(volumeOf(solid.outside), 48, 1e-2));

  const hostSheet = new BufferGeometry();
  hostSheet.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(sheet(-2, -2, 2, 2, 0)), 3)
  );
  sanitizeGeometry(hostSheet);
  const clipped = splitSolidByBrush(hostSheet, [cutter], { hollow: true });
  assert.ok(near(areaOf(clipped.inside), 4, 1e-2));
  assert.ok(near(areaOf(clipped.outside), 12, 1e-2));
});

test("weldSoupPositions: noisy twins of the cut get one position, on the plane", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([
        ...[0, 0, 1.999997, 1, 0, 2.000011, 0, 1, 2],
        ...[0.00001, 0, 2.00001, 1.00002, 0, 2, 0, 1, 5],
      ]),
      3
    )
  );
  weldSoupPositions(geometry, {
    plane: { normal: { x: 0, y: 0, z: 1 }, constant: 2 },
  });
  const p = geometry.getAttribute("position");
  for (const i of [0, 1, 2, 3, 4]) assert.equal(p.getZ(i), 2);
  assert.equal(p.getX(3), p.getX(0));
  assert.equal(p.getX(4), p.getX(1));
  assert.equal(p.getZ(5), 5);
});

test("dropZeroThicknessMembranes: the floor of a pit lying on the bottom cap", () => {
  // The ring, plus what the prism builder adds for an inner zone dug down to
  // the bottom: the cap under the pit and the pit floor, back to back.
  const ring = ringSolid();
  const floorUp = [
    ...[0.9, 0.9, 0, 11.6, 0.9, 0, 11.6, 6.5, 0],
    ...[0.9, 0.9, 0, 11.6, 6.5, 0, 0.9, 6.5, 0],
  ];
  const capDown = [
    ...[0.9, 0.9, 0, 11.6, 6.5, 0, 11.6, 0.9, 0],
    ...[0.9, 0.9, 0, 0.9, 6.5, 0, 11.6, 6.5, 0],
  ];
  const host = new BufferGeometry();
  host.setAttribute(
    "position",
    new BufferAttribute(
      new Float32Array([
        ...ring.getAttribute("position").array,
        ...floorUp,
        ...capDown,
      ]),
      3
    )
  );
  sanitizeGeometry(host);
  const cleaned = dropZeroThicknessMembranes(host);
  assert.equal(
    cleaned.getAttribute("position").count,
    ring.getAttribute("position").count
  );
  assert.equal(dropZeroThicknessMembranes(ring), ring);

  const total = volumeOf(cleaned);
  const plane = getPlanarSoupPlane(sheet(-2, -2, 15, 10, 1.1591));
  cleaned.computeBoundingSphere();
  const result = splitSolidByBrush(cleaned, [
    buildHalfSpaceGeometry(plane, cleaned.boundingSphere),
  ]);
  assert.ok(
    near(
      volumeOf(result.inside) + volumeOf(result.outside),
      total,
      total * 1e-3
    )
  );
});
