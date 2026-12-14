import { Box3, DoubleSide, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

import { PLANE_CROSSING } from "./getPlaneCrossing.js";
import { readOpenSurface } from "./splitSolidBySurface.js";

// How an OPEN cutting surface of « Couper » meets a closed host — the
// counterpart of getPlaneCrossing for a surface that is not flat:
//
//   "NONE"     the bounding boxes do not meet;
//   "PARTIAL"  the surface stops inside the host: part of its boundary runs
//              strictly inside the host;
//   "THROUGH"  the boundary of the surface never enters the host (it may lie
//              flush on its skin). Whether the surface then really parts the
//              host in two is told by splitSolidBySurface.
//
// Only three + three-mesh-bvh: runs in node tests.
//
//   hostGeometry / surfaceGeometry: WORLD-space soups (m), left untouched.
//   tolerance (m): a boundary point this close to the skin of the host is ON
//     it, not inside.

// Skewed directions: a parity ray along an axis would graze the faces and
// edges of an axis-aligned host.
const PARITY_DIRECTIONS = [
  new Vector3(0.3713, 0.5571, 0.7428).normalize(),
  new Vector3(-0.6247, 0.3123, 0.7156).normalize(),
  new Vector3(0.2182, -0.8729, 0.4364).normalize(),
];
const SAMPLES_PER_SPAN = [0.25, 0.5, 0.75];

function countCrossings(bvh, origin, direction) {
  const hits = bvh
    .raycast(new Ray(origin, direction), DoubleSide)
    .map((hit) => hit.distance)
    .sort((a, b) => a - b);
  // A ray through an edge shared by two triangles hits both.
  let count = 0;
  let last = -Infinity;
  for (const distance of hits) {
    if (distance - last > 1e-6) count += 1;
    last = distance;
  }
  return count;
}

export default function getSurfaceCrossing({
  hostGeometry,
  surfaceGeometry,
  tolerance = 1e-3,
}) {
  const source = surfaceGeometry?.index
    ? surfaceGeometry.toNonIndexed()
    : surfaceGeometry;
  const positions = source?.getAttribute?.("position")?.array;
  if (!hostGeometry?.getAttribute?.("position") || !positions?.length) {
    return PLANE_CROSSING.NONE;
  }
  const surface = readOpenSurface(positions);
  if (source !== surfaceGeometry) source.dispose();
  if (!surface) return PLANE_CROSSING.NONE;

  const hostBox = new Box3().setFromBufferAttribute(
    hostGeometry.getAttribute("position")
  );
  const surfaceBox = new Box3().setFromPoints(surface.vertices);
  if (!hostBox.expandByScalar(tolerance).intersectsBox(surfaceBox)) {
    return PLANE_CROSSING.NONE;
  }

  const bvh = new MeshBVH(hostGeometry.clone());
  const closest = {};
  const isStrictlyInside = (point) => {
    const hit = bvh.closestPointToPoint(point, closest);
    if (!hit || hit.distance <= tolerance) return false;
    let inside = 0;
    for (const direction of PARITY_DIRECTIONS) {
      if (countCrossings(bvh, point, direction) % 2 === 1) inside += 1;
    }
    return inside >= 2;
  };

  const direction = new Vector3();
  const point = new Vector3();
  let result = PLANE_CROSSING.THROUGH;
  for (const { a, b } of surface.boundaryEdges) {
    const start = surface.vertices[a];
    direction.subVectors(surface.vertices[b], start);
    const length = direction.length();
    if (length < 1e-9) continue;
    direction.divideScalar(length);
    if (
      !hostBox.intersectsBox(
        new Box3().setFromPoints([start, surface.vertices[b]])
      )
    ) {
      continue;
    }
    // The edge, cut where it goes through the skin of the host.
    const stops = [0, length];
    for (const hit of bvh.raycast(new Ray(start, direction), DoubleSide)) {
      if (hit.distance > 0 && hit.distance < length) stops.push(hit.distance);
    }
    stops.sort((p, q) => p - q);
    for (
      let i = 0;
      i + 1 < stops.length && result !== PLANE_CROSSING.PARTIAL;
      i++
    ) {
      const span = stops[i + 1] - stops[i];
      if (span < 1e-9) continue;
      for (const ratio of SAMPLES_PER_SPAN) {
        point.copy(start).addScaledVector(direction, stops[i] + ratio * span);
        if (isStrictlyInside(point)) {
          result = PLANE_CROSSING.PARTIAL;
          break;
        }
      }
    }
    if (result === PLANE_CROSSING.PARTIAL) break;
  }
  bvh.geometry.dispose();
  return result;
}
