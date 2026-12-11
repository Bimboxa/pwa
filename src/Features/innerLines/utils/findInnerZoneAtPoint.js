// Inner zone (resolved annotation.innerLineZones, pixels — see
// innerLines/utils/computeInnerLineZones) containing a point of the pixel
// frame: the zone the « Extruder » tool pushes / pulls as a block.
//
// Pure: node-testable, no import.

function isInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function isPointInInnerZone(point, zone) {
  return (zone?.polygons ?? []).some(
    (polygon) =>
      isInRing(point, polygon.points ?? []) &&
      !(polygon.holes ?? []).some((hole) => isInRing(point, hole))
  );
}

/**
 * @param {Array<object>|null} zones - annotation.innerLineZones
 * @param {{x: number, y: number}} point - pixels
 * @returns {object|null} the zone; null with fewer than two zones (nothing
 *   to choose: the surface is one face)
 */
export default function findInnerZoneAtPoint(zones, point) {
  if (!Array.isArray(zones) || zones.length < 2 || !point) return null;
  return zones.find((zone) => isPointInInnerZone(point, zone)) ?? null;
}
