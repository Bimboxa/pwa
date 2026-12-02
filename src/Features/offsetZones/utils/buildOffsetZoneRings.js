// Rings of an offset zone (outer contour + holes) from point lists already
// resolved in one 2D space, arcs expanded.
import { expandArcsInPath } from "Features/geometry/utils/arcSampling";

const ARC_SAMPLES = 12;

const hasArc = (points) => points.some((p) => p?.type === "circle");

const toRing = (points) =>
  (hasArc(points) ? expandArcsInPath(points, ARC_SAMPLES, true) : points).map(
    (p) => ({ x: p.x, y: p.y })
  );

/**
 * @param {{id: string, points: Array, cuts?: Array<{points: Array}>}} zone
 *   zone with RESOLVED points ({x, y, type?})
 * @returns {{id: string, outer: Array, holes: Array<Array>}|null}
 */
export default function buildOffsetZoneRings(zone) {
  const outer = toRing(zone?.points ?? []);
  if (outer.length < 3) return null;
  const holes = (zone?.cuts ?? [])
    .map((cut) => toRing(cut?.points ?? []))
    .filter((ring) => ring.length >= 3);
  return { id: zone.id, outer, holes };
}
