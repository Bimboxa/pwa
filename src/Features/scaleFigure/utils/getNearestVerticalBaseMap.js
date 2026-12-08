import worldToBaseMapNormalized from "Features/baseMaps/js/worldToBaseMapNormalized";

// The VERTICAL base map (section / elevation) the scale figure stands the
// closest to, and the side it is looked at from.
// - position: world [x, y, z] of the feet.
// - baseMaps: the candidate VERTICAL base maps (with a scale).
// The distance is taken to the strip of the base map seen from above: the
// distance to its plane, combined with how far the figure stands beyond its
// left / right edge. The altitude is ignored.
// Returns null when no base map can be measured, else
//   { baseMap, mirrored, figureNorm: {x, y}, distanceM }
// - mirrored: the figure stands behind the plane (negative side of its
//   normal): the image must be shown mirrored about its vertical axis;
// - figureNorm: the figure projected on the image, normalized [0..1].
export default function getNearestVerticalBaseMap(position, baseMaps) {
  if (!Array.isArray(position) || position.length !== 3) return null;
  const world = { x: position[0], y: position[1], z: position[2] };

  let best = null;
  for (const baseMap of baseMaps ?? []) {
    const rel = worldToBaseMapNormalized(world, baseMap);
    if (!rel || !Number.isFinite(rel.offset)) continue;

    const size = baseMap.getImageSize?.() ?? baseMap.image?.imageSize;
    const meterByPx = baseMap.getMeterByPx?.() ?? baseMap.meterByPx;
    const widthM = size.width * meterByPx;
    const overflowM = Math.max(0, -rel.x, rel.x - 1) * widthM;
    const distanceM = Math.hypot(rel.offset, overflowM);

    if (!best || distanceM < best.distanceM) {
      best = {
        baseMap,
        mirrored: rel.offset < 0,
        figureNorm: { x: rel.x, y: rel.y },
        distanceM,
      };
    }
  }
  return best;
}
