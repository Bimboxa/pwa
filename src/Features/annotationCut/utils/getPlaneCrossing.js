import sectionTrianglesByPlane from "../../threedCutLines/utils/sectionTrianglesByPlane.js";

// How the FINITE cutting plane of « Couper » (a flat annotation: its plane +
// its footprint) meets a host:
//
//   "NONE"     the host lies on one side of the plane (or merely touches it),
//              or away from the footprint (the plane is infinite, the blade
//              is not: their bounding boxes do not meet);
//   "PARTIAL"  the plane enters the host but its footprint stops inside it —
//              part of the section falls outside the footprint;
//   "THROUGH"  the whole section of the host by the plane lies inside the
//              footprint: the plane cuts the host in two.
//
// No three.js: runs in node tests.
//
//   hostPositions / footprintPositions: flat [x, y, z, ...] arrays, 9 numbers
//     per triangle (world, m). The footprint triangles lie in the plane.
//   plane: { normal (unit), constant } — getPlanarSoupPlane.
//   tolerance (m): a section point this close to the footprint is inside it.

export const PLANE_CROSSING = {
  NONE: "NONE",
  PARTIAL: "PARTIAL",
  THROUGH: "THROUGH",
};

// The host must reach this far (m) on BOTH sides of the plane: a face of the
// host lying in the plane is a contact, not a cut.
const MIN_STRADDLE_M = 1e-4;

function getPlaneBasis(normal) {
  const ref =
    Math.abs(normal.z) < 0.9 ? { x: 0, y: 0, z: 1 } : { x: 1, y: 0, z: 0 };
  let u = {
    x: ref.y * normal.z - ref.z * normal.y,
    y: ref.z * normal.x - ref.x * normal.z,
    z: ref.x * normal.y - ref.y * normal.x,
  };
  const length = Math.hypot(u.x, u.y, u.z);
  u = { x: u.x / length, y: u.y / length, z: u.z / length };
  const v = {
    x: normal.y * u.z - normal.z * u.y,
    y: normal.z * u.x - normal.x * u.z,
    z: normal.x * u.y - normal.y * u.x,
  };
  return { u, v };
}

// Signed distance of (px, py) to the line a → b, positive on the left.
function edgeDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.hypot(dx, dy);
  if (length < 1e-12) return Infinity;
  return (dx * (py - ay) - dy * (px - ax)) / length;
}

const createBox = () => ({
  min: [Infinity, Infinity, Infinity],
  max: [-Infinity, -Infinity, -Infinity],
});

function expandBox(box, x, y, z) {
  const p = [x, y, z];
  for (let k = 0; k < 3; k++) {
    if (p[k] < box.min[k]) box.min[k] = p[k];
    if (p[k] > box.max[k]) box.max[k] = p[k];
  }
}

const doBoxesMeet = (a, b, margin) =>
  [0, 1, 2].every(
    (k) => a.min[k] <= b.max[k] + margin && b.min[k] <= a.max[k] + margin
  );

export default function getPlaneCrossing({
  hostPositions,
  plane,
  footprintPositions,
  tolerance = 1e-3,
}) {
  if (!plane?.normal || !hostPositions?.length) return PLANE_CROSSING.NONE;
  const { normal, constant } = plane;

  let min = Infinity;
  let max = -Infinity;
  const hostBox = createBox();
  const triangles = [];
  for (let o = 0; o + 8 < hostPositions.length; o += 9) {
    const corners = [0, 3, 6].map((k) => ({
      x: hostPositions[o + k],
      y: hostPositions[o + k + 1],
      z: hostPositions[o + k + 2],
    }));
    for (const p of corners) {
      const d = normal.x * p.x + normal.y * p.y + normal.z * p.z - constant;
      if (d < min) min = d;
      if (d > max) max = d;
      expandBox(hostBox, p.x, p.y, p.z);
    }
    triangles.push({ a: corners[0], b: corners[1], c: corners[2] });
  }
  if (!(max > MIN_STRADDLE_M && min < -MIN_STRADDLE_M)) {
    return PLANE_CROSSING.NONE;
  }

  // The blade is nowhere near the host: not a cut that stops short.
  const footprintBox = createBox();
  for (let i = 0; i + 2 < (footprintPositions?.length ?? 0); i += 3) {
    expandBox(
      footprintBox,
      footprintPositions[i],
      footprintPositions[i + 1],
      footprintPositions[i + 2]
    );
  }
  if (!doBoxesMeet(hostBox, footprintBox, tolerance)) {
    return PLANE_CROSSING.NONE;
  }

  const segments = sectionTrianglesByPlane(plane, triangles);
  if (segments.length === 0) return PLANE_CROSSING.NONE;

  // Footprint triangles in the 2D frame of the plane, wound counter-clockwise.
  const { u, v } = getPlaneBasis(normal);
  const to2d = (p) => [
    u.x * p.x + u.y * p.y + u.z * p.z,
    v.x * p.x + v.y * p.y + v.z * p.z,
  ];
  const footprint = [];
  for (let o = 0; o + 8 < (footprintPositions?.length ?? 0); o += 9) {
    const [a, b, c] = [0, 3, 6].map((k) =>
      to2d({
        x: footprintPositions[o + k],
        y: footprintPositions[o + k + 1],
        z: footprintPositions[o + k + 2],
      })
    );
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-12) continue;
    footprint.push(area > 0 ? [a, b, c] : [a, c, b]);
  }
  if (footprint.length === 0) return PLANE_CROSSING.PARTIAL;

  const isInFootprint = (point) => {
    const [px, py] = to2d(point);
    return footprint.some(
      ([a, b, c]) =>
        edgeDistance(px, py, a[0], a[1], b[0], b[1]) >= -tolerance &&
        edgeDistance(px, py, b[0], b[1], c[0], c[1]) >= -tolerance &&
        edgeDistance(px, py, c[0], c[1], a[0], a[1]) >= -tolerance
    );
  };

  for (const { a, b } of segments) {
    const middle = {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      z: (a.z + b.z) / 2,
    };
    if (!isInFootprint(a) || !isInFootprint(b) || !isInFootprint(middle)) {
      return PLANE_CROSSING.PARTIAL;
    }
  }
  return PLANE_CROSSING.THROUGH;
}
