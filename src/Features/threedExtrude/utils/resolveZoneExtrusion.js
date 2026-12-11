// What the push/pull of ONE inner zone of a surface (« Extruder », ZONE kind)
// writes: the block delta of the zones (annotation.innerLineFaces,
// « Décaissé ») and, for a flat sheet, its height.
//
// A zone PULLED UP from a flat sheet (height 0) must rise as a solid — walls
// all around it and the sheet left as a floor, like SketchUp — not as a
// lifted piece of sheet. The sheet has no thickness to carry those walls, so
// the surface becomes a prism as high as its highest zone, and every zone is
// dug from that top by what it lacks: the raised zone keeps the top, the
// others go back down to the level of the sheet. It is the very shape one
// gets from a block by pushing its other zones down.
//
// Any other case moves the zone alone (its delta).
//
// Pure: node-testable, no import.

const round = (value) => Math.round(value * 1e4) / 1e4;

/**
 * @param {object} params
 * @param {Array<{key: string, delta?: number, side?: string}>} params.zones -
 *   resolved annotation.innerLineZones
 * @param {string} params.zoneKey - the pushed / pulled zone
 * @param {number} params.value - meters along the base map normal
 * @param {number} params.height - height of the annotation (m)
 * @param {boolean} params.canSetHeight - the height is not template-locked
 * @returns {{height: number|null, deltas: Array<{key: string, delta:
 *   number}>} | null} height: the new height of the annotation (null:
 *   unchanged); deltas: the zones whose delta changes. Null: unknown zone.
 */
export default function resolveZoneExtrusion({
  zones,
  zoneKey,
  value,
  height,
  canSetHeight,
}) {
  const list = zones ?? [];
  const target = list.find((zone) => zone.key === zoneKey);
  if (!target) return null;
  const current = (zone) => Number(zone.delta) || 0;
  const next = new Map(list.map((zone) => [zone.key, current(zone)]));
  next.set(zoneKey, round(current(target) + (Number(value) || 0)));

  const values = [...next.values()];
  const top = Math.max(...values);
  const isSheet = !((Number(height) || 0) > 0);
  const isRaisedSheet =
    isSheet &&
    canSetHeight &&
    top > 0 &&
    Math.min(...values) >= 0 &&
    list.every((zone) => (zone.side ?? "TOP") === "TOP");

  const deltas = [];
  for (const zone of list) {
    const delta = isRaisedSheet
      ? round(next.get(zone.key) - top)
      : next.get(zone.key);
    if (delta !== current(zone)) deltas.push({ key: zone.key, delta });
  }
  return { height: isRaisedSheet ? top : null, deltas };
}
