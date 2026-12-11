// Loop (outer contour or hole) of a flat face of ONE host that an edge lies
// on, from the host part index (buildHostPartIndex): the « continuous »
// edges of the edge scope (« Pinceau » in edge mode, « Offset » command).
//
// An edge usually borders two faces (the top of a slab and one of its
// sides): the face whose normal is the closest to `preferNormal` wins (the
// plan normal by default — the contour of a surface is the loop of its
// horizontal face), then the largest one.
//
// Pure: node-testable, relative imports only.

import { findChainIslands } from "./findReentrantChains.js";

const LOOP_TOL_M = 1e-3;

function distanceToSegment3d(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const t =
    len2 === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2
          )
        );
  return Math.hypot(
    p.x - (a.x + abx * t),
    p.y - (a.y + aby * t),
    p.z - (a.z + abz * t)
  );
}

const midpoint = (a, b) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  z: (a.z + b.z) / 2,
});

export function isPointOnLoop(point, loop, tol = LOOP_TOL_M) {
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    if (distanceToSegment3d(point, a, b) <= tol) return true;
  }
  return false;
}

// Every point of the polyline and every segment midpoint is on the loop.
export function isEdgeOnLoop(points, loop, tol = LOOP_TOL_M) {
  if (!points?.length || !loop?.length) return false;
  for (let i = 0; i < points.length; i++) {
    if (!isPointOnLoop(points[i], loop, tol)) return false;
    if (
      i > 0 &&
      !isPointOnLoop(midpoint(points[i - 1], points[i]), loop, tol)
    ) {
      return false;
    }
  }
  return true;
}

const absDot = (a, b) => Math.abs(a.x * b.x + a.y * b.y + a.z * b.z);

/**
 * @param {object} index - buildHostPartIndex result
 * @param {Array<{x, y, z}>} points - the edge (its first segment decides)
 * @param {object} [options]
 * @param {{x, y, z}} [options.preferNormal] - unit normal of the preferred
 *   face (default: the plan normal)
 * @param {number} [options.minAlignment] - faces whose normal is less
 *   aligned with preferNormal (|cos|) are ignored
 * @param {number} [options.tol]
 * @returns {{islandIndex: number, polygonIndex: number, holeIndex: number,
 *   loop: Array<{x, y, z}>, polygon: {contour, holes}, normal: {x, y, z}}
 *   | null} holeIndex: -1 for the outer contour; loop: open ring (first
 *   point not repeated)
 */
export default function findEdgeLoop(
  index,
  points,
  { preferNormal = { x: 0, y: 0, z: 1 }, minAlignment = 0, tol } = {}
) {
  const islands = index?.islands ?? [];
  if (!islands.length || !points || points.length < 2) return null;
  const tolerance = tol ?? LOOP_TOL_M;
  const chain = { points: [points[0], points[1]] };
  const mid = midpoint(points[0], points[1]);
  const candidates = findChainIslands(chain, islands, tolerance)
    .map((islandIndex) => ({
      islandIndex,
      island: islands[islandIndex],
      alignment: absDot(islands[islandIndex].normal, preferNormal),
    }))
    .filter((candidate) => candidate.alignment >= minAlignment)
    .sort(
      (a, b) =>
        b.alignment - a.alignment || (b.island.area ?? 0) - (a.island.area ?? 0)
    );
  for (const { islandIndex, island } of candidates) {
    const polygons = island.polygons || [];
    for (let polygonIndex = 0; polygonIndex < polygons.length; polygonIndex++) {
      const polygon = polygons[polygonIndex];
      const loops = [polygon.contour, ...(polygon.holes || [])];
      for (let i = 0; i < loops.length; i++) {
        if (!isPointOnLoop(mid, loops[i], tolerance)) continue;
        return {
          islandIndex,
          polygonIndex,
          holeIndex: i - 1,
          loop: loops[i],
          polygon,
          normal: island.normal,
        };
      }
    }
  }
  return null;
}
