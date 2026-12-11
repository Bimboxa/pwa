// Plane of a triangle soup whose triangles all lie in ONE plane (a flat
// polygon, a sheet drawn in 3D, a single-segment sheet wall): the cutting
// plane of « Couper ». No three.js: runs in node tests.
//
//   positions: flat [x, y, z, ...] array, 9 numbers per triangle (world, m).
//
// Returns { normal: {x,y,z} (unit), constant } with dot(normal, p) === constant
// on the plane, or null when the soup is empty, degenerate, or not planar
// within `tolerance` (m).
export default function getPlanarSoupPlane(positions, tolerance = 1e-3) {
  const count = Math.floor((positions?.length ?? 0) / 9);
  if (count === 0) return null;

  // The largest triangle gives the most stable normal.
  let best = null;
  let bestLength = 0;
  for (let t = 0; t < count; t++) {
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
    const length = Math.hypot(nx, ny, nz);
    if (length > bestLength) {
      bestLength = length;
      best = { x: nx, y: ny, z: nz, o };
    }
  }
  if (!best || bestLength < 1e-10) return null;

  const normal = {
    x: best.x / bestLength,
    y: best.y / bestLength,
    z: best.z / bestLength,
  };
  const constant =
    normal.x * positions[best.o] +
    normal.y * positions[best.o + 1] +
    normal.z * positions[best.o + 2];

  for (let i = 0; i + 2 < positions.length; i += 3) {
    const d =
      normal.x * positions[i] +
      normal.y * positions[i + 1] +
      normal.z * positions[i + 2] -
      constant;
    if (Math.abs(d) > tolerance) return null;
  }
  return { normal, constant };
}
