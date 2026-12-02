import baseMapNormalizedToWorld from "../js/baseMapNormalizedToWorld.js";
import getBaseMapTransform from "../js/getBaseMapTransform.js";

import {
  IDENTITY_SIMILARITY,
  applySimilarityPx,
  normalizeDeg,
} from "./getBaseMapMergeTransform.js";

// 3D placement + scale of the base map made from a VERSION taken out of
// `baseMap`, so that it stands at the same place in space — the inverse of
// getBaseMapMergeTransform: dropping the new base map back on the one it left
// gives the version transform again.
//
// baseMap: record (or BaseMap) the version leaves; baseMapSize: its reference
// size; version: { image: { imageSize }, transform }.
//
// A VERTICAL base map cannot turn inside its plane (`angleDeg` spins it about
// the vertical axis): the in-plane rotation of the version is dropped there,
// reported as `rotationDropped`.
//
// Pure: node-testable.

const ROTATION_EPS_DEG = 0.01;

// 3D placement + scale of the base map made from `version` (pure).
export default function getExtractedBaseMapPlacement({
  baseMap,
  baseMapSize,
  version,
}) {
  const transform = { ...IDENTITY_SIMILARITY, ...(version.transform ?? {}) };
  const scale =
    Number.isFinite(transform.scale) && transform.scale > 0
      ? transform.scale
      : 1;
  const rotation = Number(transform.rotation) || 0;
  const { orientation, angleDeg, position } = getBaseMapTransform(baseMap);
  const isVertical = orientation === "VERTICAL";
  const meterByPx =
    Number.isFinite(baseMap.meterByPx) && baseMap.meterByPx > 0
      ? baseMap.meterByPx * scale
      : null;

  const imageSize = version.image?.imageSize;
  let nextPosition = position;
  if (meterByPx && imageSize?.width && baseMapSize?.width) {
    // Centre of the version image, in the reference px of the base map.
    const center = applySimilarityPx(
      { ...transform, scale, rotation },
      { x: imageSize.width / 2, y: imageSize.height / 2 }
    );
    const world = baseMapNormalizedToWorld(
      { x: center.x / baseMapSize.width, y: center.y / baseMapSize.height },
      {
        ...baseMap,
        getImageSize: () => baseMapSize,
        getMeterByPx: () => baseMap.meterByPx,
      }
    );
    if (world) nextPosition = { x: world.x, y: world.y, z: world.z };
  }

  return {
    orientation,
    // A clockwise turn on the plan is a negative rotation about world +Y.
    angleDeg: isVertical ? angleDeg : normalizeDeg(angleDeg - rotation),
    position: nextPosition,
    meterByPx,
    rotationDropped: isVertical && Math.abs(rotation) > ROTATION_EPS_DEG,
  };
}
