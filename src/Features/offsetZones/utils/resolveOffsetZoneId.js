// Pure membership test of the offset zones: an annotation belongs to a zone
// when the MAJORITY (strictly more than half) of its vertices sit inside the
// zone polygon, holes excluded. With nested zones the smallest one wins.
//
// Everything here works in one consistent 2D space (pixels or normalized):
// the callers resolve the points first.

const isFinitePt = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

export function pointInRing(point, ring) {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    if (
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

export function ringArea(ring) {
  let sum = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum / 2);
}

/** @param {{outer: Array, holes?: Array<Array>}} zone */
export function isPointInZone(point, zone) {
  if (!isFinitePt(point) || !(zone?.outer?.length >= 3)) return false;
  if (!pointInRing(point, zone.outer)) return false;
  return !(zone.holes ?? []).some(
    (hole) => hole?.length >= 3 && pointInRing(point, hole)
  );
}

/**
 * @param {Array<{x: number, y: number}>} vertices vertices of the annotation
 * @param {Array<{id: string, outer: Array, holes?: Array<Array>}>} zones
 * @returns {string|null} id of the zone the annotation belongs to
 */
export default function resolveOffsetZoneId(vertices, zones) {
  const points = (vertices ?? []).filter(isFinitePt);
  if (points.length === 0 || !zones?.length) return null;

  let bestId = null;
  let bestArea = Infinity;
  for (const zone of zones) {
    if (!zone?.id || !(zone.outer?.length >= 3)) continue;
    let insideCount = 0;
    for (const point of points) {
      if (isPointInZone(point, zone)) insideCount += 1;
    }
    if (insideCount * 2 <= points.length) continue;
    const area = ringArea(zone.outer);
    if (area < bestArea) {
      bestArea = area;
      bestId = zone.id;
    }
  }
  return bestId;
}
