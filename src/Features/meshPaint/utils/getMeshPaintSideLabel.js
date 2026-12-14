// 8-sector arrow of a horizontal direction in the base map plane (x right,
// y up = image top).
const SIDE_ARROWS = ["→", "↗", "↑", "↖", "←", "↙", "↓", "↘"];
// Horizontal sides of an elevation (VERTICAL base map): local x = right,
// local z = toward the elevation's viewer.
const ELEVATION_SIDES = ["droit", "avant", "gauche", "arrière"];

/**
 * Side a painted face looks at: "Dessus", "Dessous" or "Côté ←".
 *
 * `normal` is base-map-local: on a HORIZONTAL base map local z is up, on a
 * VERTICAL one (elevation) local y is up.
 *
 * @param {{x: number, y: number, z: number}|null} normal
 * @param {string} [orientation] - base map orientation.
 * @returns {string|null}
 */
export default function getMeshPaintSideLabel(normal, orientation) {
  if (!normal) return null;
  if (orientation === "VERTICAL") {
    if (normal.y > 0.7) return "Dessus";
    if (normal.y < -0.7) return "Dessous";
    const step = Math.round(Math.atan2(normal.z, normal.x) / (Math.PI / 2));
    return `Côté ${ELEVATION_SIDES[((step % 4) + 4) % 4]}`;
  }
  if (normal.z > 0.7) return "Dessus";
  if (normal.z < -0.7) return "Dessous";
  const step = Math.round(Math.atan2(normal.y, normal.x) / (Math.PI / 4));
  return `Côté ${SIDE_ARROWS[((step % 8) + 8) % 8]}`;
}

/**
 * "Face · Côté ← · 4,50 m²" / "Arête · 3,20 ml" pieces of a resolved painted
 * part (resolvePaintedParts item).
 *
 * @param {Object} part
 * @param {(value: number) => string} formatQtyValue
 * @returns {{isEdge: boolean, kindS: string, sideS: string|null, qtyS: string}}
 */
export function getMeshPaintPartDisplay(part, formatQtyValue) {
  const isEdge = part.partType === "EDGE";
  const unit = isEdge ? "ml" : "m²";
  return {
    isEdge,
    kindS: isEdge ? "Arête" : "Face",
    sideS: isEdge
      ? null
      : getMeshPaintSideLabel(part.normal, part.baseMapOrientation),
    qtyS: !part.qtiesEnabled
      ? `– ${unit}`
      : `${formatQtyValue(isEdge ? part.length : part.surface)} ${unit}`,
  };
}
