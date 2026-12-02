// Pure validation of the offset zones an external model gives back for a base
// map (Prompt IA results, assistant relay):
//
//   "offsetZones": [
//     { "label": "Z-01", "offset": -0.4,
//       "polygon": [[x, y], …], "holes": [[[x, y], …]] }
//   ]
//
// Coordinates are NORMALIZED in [0, 1] on the image of the base map (origin
// top-left, y down); `offset` is in metres along the normal of the base map.
// A zone that cannot be used is dropped with a warning: it never fails the
// rest of the import.

export const MAX_OFFSET_ZONES = 50;
export const MAX_OFFSET_ZONE_POINTS = 500;

const TOLERANCE = 0.01;

const isObject = (v) =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function parsePoint(raw) {
  const x = Array.isArray(raw) ? raw[0] : raw?.x;
  const y = Array.isArray(raw) ? raw[1] : raw?.y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < -TOLERANCE || x > 1 + TOLERANCE) return null;
  if (y < -TOLERANCE || y > 1 + TOLERANCE) return null;
  return { x: clamp01(x), y: clamp01(y) };
}

// → [{x, y}] (closing duplicate removed), or null when the ring is unusable
function parseRing(raw) {
  if (!Array.isArray(raw) || raw.length > MAX_OFFSET_ZONE_POINTS) return null;
  const ring = [];
  for (const item of raw) {
    const point = parsePoint(item);
    if (!point) return null;
    ring.push(point);
  }
  if (ring.length > 3) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first.x === last.x && first.y === last.y) ring.pop();
  }
  return ring.length >= 3 ? ring : null;
}

/**
 * @param {*} raw - the `offsetZones` value of the result
 * @param {string} [where] - path of the value, for the warnings
 * @returns {{zones: Array<{label: string|null, offset: number,
 *   polygon: Array<{x: number, y: number}>,
 *   holes: Array<Array<{x: number, y: number}>>}>, warnings: string[]}}
 */
export default function parseOffsetZonesInput(raw, where = "offsetZones") {
  const zones = [];
  const warnings = [];
  if (raw == null) return { zones, warnings };
  if (!Array.isArray(raw)) {
    warnings.push(`\`${where}\` ignoré : un tableau est attendu.`);
    return { zones, warnings };
  }

  for (const [index, item] of raw.entries()) {
    const at = `${where}[${index}]`;
    if (zones.length >= MAX_OFFSET_ZONES) {
      warnings.push(
        `${where} : limité à ${MAX_OFFSET_ZONES} zones décalées, les suivantes sont ignorées.`
      );
      break;
    }
    if (!isObject(item)) {
      warnings.push(`${at} ignoré : un objet est attendu.`);
      continue;
    }
    const polygon = parseRing(item.polygon);
    if (!polygon) {
      warnings.push(
        `${at} ignoré : \`polygon\` doit compter au moins 3 points en coordonnées normalisées [0, 1].`
      );
      continue;
    }
    const offset = item.offset ?? 0;
    if (!Number.isFinite(offset)) {
      warnings.push(`${at} ignoré : \`offset\` doit être un nombre (mètres).`);
      continue;
    }
    const holes = [];
    for (const rawHole of Array.isArray(item.holes) ? item.holes : []) {
      const hole = parseRing(rawHole);
      if (hole) holes.push(hole);
      else warnings.push(`${at} : un trou invalide est ignoré.`);
    }
    const label = typeof item.label === "string" ? item.label.trim() : "";
    zones.push({ label: label || null, offset, polygon, holes });
  }
  return { zones, warnings };
}
