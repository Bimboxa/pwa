import baseMapNormalizedToWorld from "Features/baseMaps/js/baseMapNormalizedToWorld";

// World position {x, y, z} of a pixel of `baseMap` (pixel frame of its
// annotations): the point lies IN the plane of the base map. Inverse of
// getReferencePointPxOnBaseMap for a point with a zero offset. Null when the
// base map has no size or no scale.
export default function getReferencePointWorldFromBaseMapPx(px, baseMap) {
  if (!px || !baseMap) return null;
  const imageSize =
    typeof baseMap.getImageSize === "function"
      ? baseMap.getImageSize()
      : baseMap.image?.imageSize;
  if (!imageSize?.width || !imageSize?.height) return null;
  const world = baseMapNormalizedToWorld(
    { x: px.x / imageSize.width, y: px.y / imageSize.height },
    baseMap
  );
  if (!world) return null;
  return { x: world.x, y: world.y, z: world.z };
}
