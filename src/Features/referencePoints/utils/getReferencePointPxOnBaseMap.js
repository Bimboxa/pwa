import worldToBaseMapNormalized from "../../baseMaps/js/worldToBaseMapNormalized.js";

function getImageSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.image?.imageSize;
}

// Orthogonal projection of a reference point (world coordinates) on the plane
// of `baseMap`, in the pixel frame of its annotations (reference frame of the
// base map, see BaseMap.getImageSize):
//   { x, y, offset } — `offset` = signed distance of the point to the plane,
//   in metres (0 when the point lies on the base map).
// Works for horizontal and vertical base maps. Null when the base map has no
// size or no scale.
export default function getReferencePointPxOnBaseMap(point, baseMap) {
  if (!point || !baseMap) return null;
  const { x, y, z } = point;
  if (![x, y, z].every(Number.isFinite)) return null;
  const rel = worldToBaseMapNormalized({ x, y, z }, baseMap);
  const imageSize = getImageSize(baseMap);
  if (!rel || !imageSize) return null;
  return {
    x: rel.x * imageSize.width,
    y: rel.y * imageSize.height,
    offset: rel.offset,
  };
}
