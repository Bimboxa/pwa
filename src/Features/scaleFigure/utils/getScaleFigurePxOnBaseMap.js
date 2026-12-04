import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import baseMapWorldToLocal from "Features/baseMaps/js/baseMapWorldToLocal";
import baseMapLocalToWorld from "Features/baseMaps/js/baseMapLocalToWorld";
import pixelToWorld from "Features/threedEditor/js/utilsAnnotationsManager/pixelToWorld";

// Where the scale figure stands on a HORIZONTAL base map, in the stored-px
// frame of the 2D editor (the reference frame annotation points are resolved
// into). The altitude is dropped: the figure is projected vertically onto the
// plan. Inverse of `pixelToWorld` + `baseMapLocalToWorld`.
// - position: world [x, y, z] of the feet.
// Returns { x, y } in px, or null when the base map is not horizontal or
// carries no scale / size.
export default function getScaleFigurePxOnBaseMap(position, baseMap) {
  if (!baseMap || !Array.isArray(position) || position.length !== 3) {
    return null;
  }

  const transform = getBaseMapTransform(baseMap);
  if (transform.orientation !== "HORIZONTAL") return null;

  const meterByPx = baseMap.meterByPx;
  if (!Number.isFinite(meterByPx) || meterByPx <= 0) return null;

  const imageSize = baseMap.getImageSize?.() || baseMap.image?.imageSize;
  if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return null;

  const local = baseMapWorldToLocal(
    { x: position[0], y: position[1], z: position[2] },
    transform
  );
  const x = local.x / meterByPx + imageSize.width / 2;
  const y = -local.y / meterByPx + imageSize.height / 2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  return { x, y };
}

// Inverse: world [x, y, z] of the feet for a stored-px point of a HORIZONTAL
// base map (2D drag of the avatar). The figure keeps its height above the
// plan: `fromPosition` (its current world position) gives the offset along
// the plan normal. Returns null in the same cases as above.
export function getScaleFigureWorldFromBaseMapPx(px, baseMap, fromPosition) {
  if (!baseMap || !Number.isFinite(px?.x) || !Number.isFinite(px?.y)) {
    return null;
  }

  const transform = getBaseMapTransform(baseMap);
  if (transform.orientation !== "HORIZONTAL") return null;

  const meterByPx = baseMap.meterByPx;
  if (!Number.isFinite(meterByPx) || meterByPx <= 0) return null;

  const imageSize = baseMap.getImageSize?.() || baseMap.image?.imageSize;
  if (!(imageSize?.width > 0) || !(imageSize?.height > 0)) return null;

  const offset =
    Array.isArray(fromPosition) && fromPosition.length === 3
      ? baseMapWorldToLocal(
          { x: fromPosition[0], y: fromPosition[1], z: fromPosition[2] },
          transform
        ).z
      : 0;

  const local = pixelToWorld(px, {
    imageWidth: imageSize.width,
    imageHeight: imageSize.height,
    meterByPx,
  });
  const world = baseMapLocalToWorld({ ...local, z: offset }, transform);
  const position = [world.x, world.y, world.z];
  return position.every((n) => Number.isFinite(n)) ? position : null;
}
