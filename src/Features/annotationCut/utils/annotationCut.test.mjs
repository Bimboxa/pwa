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
import getSurfaceCrossing from "./getSurfaceCrossing.js";
import getPlanarSoupPlane from "./getPlanarSoupPlane.js";
import splitSolidByBrush, {
  buildHalfSpaceGeometry,
  dropZeroThicknessMembranes,
  sanitizeGeometry,
  weldSoupPositions,
} from "./splitSolidByBrush.js";
import splitSolidBySurface, { readOpenSurface } from "./splitSolidBySurface.js";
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
  // The plane goes through the ring, but the footprint lies away from it:
  // nothing to report.
  assert.equal(
    getPlaneCrossing({
      hostPositions: host,
      plane,
      footprintPositions: sheet(30, 30, 40, 40, 2),
    }),
    PLANE_CROSSING.NONE
  );
  // The user case: a flat rectangle 1 m up, larger than the 3 × 2 m prism
  // (3.53 m high) it goes through.
  const prism = positionsOf(
    new BoxGeometry(3, 2, 3.5297).translate(4, -2.4, 1.76485)
  );
  const blade = sheet(1.5, -4.1, 6.9, -0.4, 1);
  assert.equal(
    getPlaneCrossing({
      hostPositions: prism,
      plane: getPlanarSoupPlane(blade),
      footprintPositions: blade,
    }),
    PLANE_CROSSING.THROUGH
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

// --- Open surface cutter ---

const soupOf = (positions) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3)
  );
  return sanitizeGeometry(geometry);
};

// Vertical sheet wall along a plan path [[x, y], ...], from z0 to z1: one
// quad per segment, as extrudePolylineWall builds it.
const wall = (path, z0, z1) => {
  const positions = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, ay] = path[i];
    const [bx, by] = path[i + 1];
    positions.push(ax, ay, z0, bx, by, z0, bx, by, z1);
    positions.push(ax, ay, z0, bx, by, z1, ax, ay, z1);
  }
  return positions;
};

const arcPath = (cx, cy, radius, from, to, segments) =>
  Array.from({ length: segments + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / segments;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });

// The user case: a 6 m wide staircase (6 steps of 0.2 × 0.2 m, then a
// landing), cut by a half cylinder of radius 3 m centred on the middle of its
// first riser — the wall starts and ends on two vertical edges of the
// staircase, its foot lies on the underside (z = 0).
function staircase() {
  const shape = new Shape();
  shape.moveTo(0, 0);
  for (let step = 0; step < 6; step++) {
    shape.lineTo(0.2 * step, 0.2 * (step + 1));
    shape.lineTo(0.2 * (step + 1), 0.2 * (step + 1));
  }
  shape.lineTo(2.975, 1.2);
  shape.lineTo(2.975, 0);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: 6,
    bevelEnabled: false,
  });
  // Profile (x, z), extruded along y.
  geometry.rotateX(Math.PI / 2);
  geometry.translate(15.5, 10.425, 0);
  return soup(geometry);
}
const halfCylinder = (segments = 12, z1 = 3) =>
  soupOf(
    wall(arcPath(15.5, 7.425, 3, -Math.PI / 2, Math.PI / 2, segments), 0, z1)
  );

// Sum of the area vectors of a soup: null for a closed surface.
const openness = (geometry) => {
  const p = soup(geometry).getAttribute("position").array;
  const sum = [0, 0, 0];
  for (let o = 0; o + 8 < p.length; o += 9) {
    const u = [p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]];
    const v = [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]];
    sum[0] += (u[1] * v[2] - u[2] * v[1]) / 2;
    sum[1] += (u[2] * v[0] - u[0] * v[2]) / 2;
    sum[2] += (u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return Math.hypot(...sum);
};

const assertSplitsSolid = (host, result) => {
  assert.ok(result?.inside && result?.outside, "the host is cut in two");
  const total = volumeOf(host);
  const inside = getSoupVolume(soup(result.inside));
  const outside = getSoupVolume(soup(result.outside));
  assert.ok(inside > 1e-3 && outside > 1e-3, "two outward wound pieces");
  assert.ok(near(inside + outside, total, total * 1e-3), "volumes add up");
  assert.ok(openness(result.inside) < 1e-3, "+ piece closed");
  assert.ok(openness(result.outside) < 1e-3, "- piece closed");
  return [inside, outside];
};

test("readOpenSurface: boundary, flipped faces, closed volume", () => {
  const flat = sheet(0, 0, 2, 1, 0);
  assert.equal(readOpenSurface(flat).boundaryEdges.length, 4);
  // Second triangle wound the other way round: put back.
  const flipped = [...flat.slice(0, 9), ...flat.slice(15, 18)];
  flipped.push(...flat.slice(12, 15), ...flat.slice(9, 12));
  const read = readOpenSurface(flipped);
  assert.equal(read.boundaryEdges.length, 4);
  assert.equal(readOpenSurface(positionsOf(new BoxGeometry(1, 1, 1))), null);
});

test("splitSolidBySurface: the staircase cut by a half cylinder", () => {
  const host = staircase();
  for (const segments of [12, 13]) {
    const cutter = halfCylinder(segments);
    assert.equal(
      getSurfaceCrossing({ hostGeometry: host, surfaceGeometry: cutter }),
      PLANE_CROSSING.THROUGH
    );
    const result = splitSolidBySurface(host, cutter);
    weldSoupPositions(result.inside);
    weldSoupPositions(result.outside);
    const [inside, outside] = assertSplitsSolid(host, result);
    // The corners of the staircase outside the cylinder are the small piece.
    assert.ok(Math.min(inside, outside) < 0.35 * Math.max(inside, outside));
  }
});

// The user case: a stepped sheet (5 steps of 1 × 1 m) going through a 3 m wide,
// 5 m high wall with a notch at its foot. Its first and last risers lie FLUSH
// on the two sides of the wall (x = 0 and x = 3), and one riser runs 4 mm from
// a side of the notch.
test("splitSolidBySurface: a stepped sheet whose risers lie flush on the host", () => {
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.lineTo(1.004, 0);
  shape.lineTo(1.004, 2.33);
  shape.lineTo(1.866, 2.33);
  shape.lineTo(1.866, 0);
  shape.lineTo(3, 0);
  shape.lineTo(3, 5);
  shape.lineTo(0, 5);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: 2,
    bevelEnabled: false,
  });
  // Profile (x, z), extruded along y (0 → -2).
  geometry.rotateX(Math.PI / 2);
  const host = soup(geometry);

  const profile = [[-1, 0]];
  for (let step = 0; step < 5; step++) {
    profile.push([step - 1, step + 1], [step, step + 1]);
  }
  const positions = [];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [ax, az] = profile[i];
    const [bx, bz] = profile[i + 1];
    positions.push(ax, -4, az, bx, -4, bz, bx, 2, bz);
    positions.push(ax, -4, az, bx, 2, bz, ax, 2, az);
  }
  const stairs = soupOf(positions);

  assert.equal(
    getSurfaceCrossing({ hostGeometry: host, surfaceGeometry: stairs }),
    PLANE_CROSSING.THROUGH
  );
  const result = splitSolidBySurface(host, stairs);
  weldSoupPositions(result.inside);
  weldSoupPositions(result.outside);
  const [inside, outside] = assertSplitsSolid(host, result);
  // Above the steps: 3 + 2 + 1 m², 2 m deep.
  assert.ok(near(Math.min(inside, outside), 12, 1e-2));

  // A sheet that only lies on a side of the wall cuts nothing.
  const flush = soupOf(
    wall(
      [
        [0, -4],
        [0, 2],
      ],
      -1,
      6
    )
  );
  assert.equal(splitSolidBySurface(host, flush)?.notCrossed, true);
});

// The user case: a stepped sheet (5 steps of 0.6 × 0.6 m) exactly as wide,
// deep and high as the 3 m cube it cuts — its whole boundary lies on the skin
// of the cube, its first riser and its last tread flush IN two faces. As the
// scene builds them: y up, and the cube a few µm larger than the sheet
// (float32 of the pixel coordinates). Nothing of the sheet may stay in the
// pieces outside the cube (the margin it reaches past its boundary for the
// computation), nor in its faces.
test("splitSolidBySurface: a stepped sheet inscribed in a cube", () => {
  const SIDE = 3.000002384185791;
  const box = new BoxGeometry(SIDE, 3, SIDE);
  box.translate(SIDE / 2, 1.5, -SIDE / 2);
  const host = soup(box);
  const profile = [[0, 0]];
  for (let step = 0; step < 5; step++) {
    profile.push([0.6 * step, 0.6 * (step + 1)]);
    profile.push([0.6 * (step + 1), 0.6 * (step + 1)]);
  }
  const positions = [];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [ax, ay] = profile[i];
    const [bx, by] = profile[i + 1];
    positions.push(bx, by, -3, ax, ay, -3, ax, ay, 0);
    positions.push(ax, ay, 0, bx, by, 0, bx, by, -3);
  }
  // The noise of a stored mesh: the flush riser a hair out of its plane.
  for (let i = 0; i < positions.length; i += 3) {
    if (positions[i] === 0 && positions[i + 2] === 0) positions[i] = -5.8e-15;
  }
  const stairs = soupOf(positions);

  const result = splitSolidBySurface(host, stairs);
  weldSoupPositions(result.inside);
  weldSoupPositions(result.outside);
  const [inside, outside] = assertSplitsSolid(host, result);
  assert.ok(near(Math.min(inside, outside), 10.8, 1e-2));
  for (const piece of [result.inside, result.outside]) {
    const array = piece.getAttribute("position").array;
    for (let i = 0; i < array.length; i += 3) {
      assert.ok(
        array[i] > -1e-3 &&
          array[i] < SIDE + 1e-3 &&
          array[i + 1] > -1e-3 &&
          array[i + 1] < 3 + 1e-3 &&
          array[i + 2] > -SIDE - 1e-3 &&
          array[i + 2] < 1e-3,
        "nothing outside the cube"
      );
    }
  }
  // No doubled skin: the faces of the cube once, and the 8 steps strictly
  // inside it (0.6 × 3 m each) once per piece.
  assert.ok(
    near(areaOf(result.inside) + areaOf(result.outside), 54 + 2 * 8 * 1.8, 0.05)
  );
});

test("splitSolidBySurface: an L wall and a tilted folded sheet cut a box", () => {
  const host = soup(new BoxGeometry(4, 4, 2));
  const corner = soupOf(
    wall(
      [
        [-3, 0.5],
        [0.5, 0.5],
        [0.5, -3],
      ],
      -2,
      2
    )
  );
  const [a, b] = assertSplitsSolid(host, splitSolidBySurface(host, corner));
  assert.ok(near(Math.min(a, b), 2.5 * 2.5 * 2, 1e-2));

  // Two non vertical planes meeting on a ridge along y.
  const roof = soupOf([
    ...[-4, -4, -1.5, 0, -4, 0.5, 0, 4, 0.5],
    ...[-4, -4, -1.5, 0, 4, 0.5, -4, 4, -1.5],
    ...[0, -4, 0.5, 4, -4, -1.5, 4, 4, -1.5],
    ...[0, -4, 0.5, 4, 4, -1.5, 0, 4, 0.5],
  ]);
  assertSplitsSolid(host, splitSolidBySurface(host, roof));
});

test("getSurfaceCrossing / splitSolidBySurface: a surface that stops inside, or aside", () => {
  const host = staircase();
  // Lower than the landing: its top edge runs inside the staircase.
  assert.equal(
    getSurfaceCrossing({
      hostGeometry: host,
      surfaceGeometry: halfCylinder(12, 0.7),
    }),
    PLANE_CROSSING.PARTIAL
  );
  // A quarter of a smaller cylinder: it ends in the middle of the staircase.
  const quarter = soupOf(
    wall(arcPath(15.5, 7.425, 2, -Math.PI / 2, 0, 6), 0, 3)
  );
  assert.equal(
    getSurfaceCrossing({ hostGeometry: host, surfaceGeometry: quarter }),
    PLANE_CROSSING.PARTIAL
  );
  assert.equal(splitSolidBySurface(host, quarter)?.notCrossed, true);
  // Away from the staircase.
  const away = soupOf(wall(arcPath(40, 7.425, 3, 0, Math.PI, 8), 0, 3));
  assert.equal(
    getSurfaceCrossing({ hostGeometry: host, surfaceGeometry: away }),
    PLANE_CROSSING.NONE
  );
});

test("splitSolidBySurface: a curved wall parts a sheet host (hollow)", () => {
  const hostSheet = soupOf(sheet(-2, -2, 2, 2, 0));
  const cutter = soupOf(
    wall(arcPath(-2, 0, 2.5, -Math.PI / 2, Math.PI / 2, 10), -1, 1)
  );
  const result = splitSolidBySurface(hostSheet, cutter, { hollow: true });
  assert.ok(result?.inside && result?.outside);
  const inside = areaOf(result.inside);
  const outside = areaOf(result.outside);
  assert.ok(near(inside + outside, 16, 1e-2));
  assert.ok(Math.min(inside, outside) > 1);
});
