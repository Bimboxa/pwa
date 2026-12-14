import { Vector3 } from "three";

import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";
import createBaseMapFrameGroup from "Features/threedEditor/js/utilsAnnotationsManager/createBaseMapFrameGroup";
import getBaseMapForRender from "Features/threedEditor/js/utilsAnnotationsManager/getBaseMapForRender";
import { getBlockFrameMatrix } from "Features/threedEditor/js/utilsBlocksManager/blockFrame";

import { getBlockOriginRotationDeg } from "./blockLocalFrame";

// Local frame of a block ↔ the 3D world (Three.js coords), through the pose
// of its ORIGIN blocks base map. See utils/blockLocalFrame.js for the stored
// model.

// Direction under which the X axis is undefined (meters, in the base map).
const MIN_DIRECTION_M = 0.005;

const HELPER_NAME_PREFIX = "blockLocalFrame:";

// Name of the in-scene helper of a block's local frame
// (ThreedBlockLocalFrames) — how the frame placement tool finds it.
export function getBlockLocalFrameHelperName(blockId) {
  return `${HELPER_NAME_PREFIX}${blockId}`;
}

// World pose of the local frame: {position: Vector3, yawRad} — yawRad is the
// rotation around world +Y bringing world +X on the frame X axis (same
// convention as the user frame helper, computeAxesYawFromPoints).
// baseMap: the origin blocks base map (raw record or BaseMap).
export function getBlockLocalFrameWorldPose({ origin, baseMap }) {
  const metrics = getBaseMapForRender(baseMap);
  if (!origin || !metrics) return null;
  const matrix = getBlockFrameMatrix({
    frame: createBaseMapFrameGroup(getBaseMapTransform(baseMap)),
    baseMap: metrics,
    originPx: {
      x: origin.x * metrics.imageWidth,
      y: origin.y * metrics.imageHeight,
    },
    originZ: origin.z,
    originRotationDeg: getBlockOriginRotationDeg(origin),
  });
  if (!matrix) return null;
  const xAxis = new Vector3(1, 0, 0).transformDirection(matrix);
  return {
    position: new Vector3().setFromMatrixPosition(matrix),
    yawRad: Math.atan2(-xAxis.z, xAxis.x),
  };
}

// The `origin` of a block whose local frame sits at `originWorld` with its X
// axis towards `targetWorld` (world points; the direction is read in the
// plane of the base map — `fallbackRotationDeg` when it is undefined there).
// baseMap: the origin blocks base map (raw record or BaseMap).
export function getBlockOriginFromWorld({
  baseMap,
  originWorld,
  targetWorld,
  fallbackRotationDeg = 0,
}) {
  const metrics = getBaseMapForRender(baseMap);
  if (!metrics || !originWorld || !baseMap?.id) return null;
  const inverse = createBaseMapFrameGroup(getBaseMapTransform(baseMap))
    .matrixWorld.clone()
    .invert();
  const point = new Vector3(
    originWorld.x,
    originWorld.y,
    originWorld.z
  ).applyMatrix4(inverse);

  let rotation = Number(fallbackRotationDeg) || 0;
  if (targetWorld) {
    const target = new Vector3(
      targetWorld.x,
      targetWorld.y,
      targetWorld.z
    ).applyMatrix4(inverse);
    const dx = target.x - point.x;
    const dy = target.y - point.y;
    if (Math.hypot(dx, dy) >= MIN_DIRECTION_M) {
      // the base map frame is y up, the stored rotation clockwise on the image
      rotation = (Math.atan2(-dy, dx) * 180) / Math.PI;
    }
  }

  return {
    baseMapId: baseMap.id,
    x:
      (point.x / metrics.meterByPx + metrics.imageWidth / 2) /
      metrics.imageWidth,
    y:
      (-point.y / metrics.meterByPx + metrics.imageHeight / 2) /
      metrics.imageHeight,
    z: point.z,
    rotation,
  };
}
