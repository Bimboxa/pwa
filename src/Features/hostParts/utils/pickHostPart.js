import { pointInZone, projectOnSegment } from "./hostPartGeometry.js";

import {
  HOST_PART_KIND_SEGMENT,
  HOST_PART_KIND_ZONE,
} from "../constants/hostPartConstants.js";

// Part of a host under the cursor.
//
//   kind SEGMENT: the nearest segment within `tolerance` (same units as the
//     model) → { kind, segment, distance };
//   kind ZONE: the zone holding the point → { kind, zone }.
//
// `zones` = computePolygonZones(model), `segments` = getPolygonSegments(model).
export default function pickHostPart({
  kind,
  point,
  zones = [],
  segments = [],
  tolerance = 0,
}) {
  if (!point) return null;
  if (kind === HOST_PART_KIND_SEGMENT) {
    let best = null;
    for (const segment of segments) {
      const { distance } = projectOnSegment(point, segment.a, segment.b);
      if (distance > tolerance) continue;
      if (!best || distance < best.distance) best = { segment, distance };
    }
    return best ? { kind, ...best } : null;
  }
  if (kind === HOST_PART_KIND_ZONE) {
    const zone = zones.find((z) => pointInZone(point, z));
    return zone ? { kind, zone } : null;
  }
  return null;
}
