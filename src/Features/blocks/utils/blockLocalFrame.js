// Local frame of a block (Features/blocks) — pure, import-free (node tests).
//
// `block.origin = {baseMapId, x, y, z, rotation?}`: the frame sits at the
// insertion point (x, y normalized on the ORIGIN blocks base map, z in
// meters along its normal) and is turned by `rotation` degrees, clockwise on
// screen (pixel frame, y down) — the same convention as the `rotation` of an
// instance. An instance lays the block frame on its own anchor: the frame
// origin lands on the anchor, the frame X axis on the instance X axis.

export const BLOCK_LOCAL_FRAME_LABEL = "Repère local";

export function getBlockOriginRotationDeg(origin) {
  const rotation = Number(origin?.rotation);
  return Number.isFinite(rotation) ? rotation : 0;
}

function rotate(point, deg) {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

// Pixels of the origin base map → block frame, meters.
export function originPxToBlockPoint({
  pointPx,
  originPx,
  originRotationDeg,
  meterByPx,
}) {
  const local = rotate(
    { x: pointPx.x - originPx.x, y: pointPx.y - originPx.y },
    -(Number(originRotationDeg) || 0)
  );
  return { x: local.x * meterByPx, y: local.y * meterByPx };
}

// Block frame, meters → pixels of the origin base map.
export function blockPointToOriginPx({
  pointM,
  originPx,
  originRotationDeg,
  meterByPx,
}) {
  const turned = rotate(
    { x: pointM.x / meterByPx, y: pointM.y / meterByPx },
    Number(originRotationDeg) || 0
  );
  return { x: originPx.x + turned.x, y: originPx.y + turned.y };
}

// The local frame of a block moves from `previous` to `next` (both
// {originPx, rotationDeg, z} on the SAME origin base map): what an existing
// instance must become so that it draws its block where it was.
//
//   instance: {anchorPx, rotation, offsetZ} — host pixels, degrees, meters
// Returns {anchorPx, rotation, offsetZ}.
export function getInstancePoseAfterFrameChange({
  instance,
  previous,
  next,
  blockMeterByPx,
  hostMeterByPx,
}) {
  // the new frame origin, in the previous block frame (meters)
  const shiftM = originPxToBlockPoint({
    pointPx: next.originPx,
    originPx: previous.originPx,
    originRotationDeg: previous.rotationDeg,
    meterByPx: blockMeterByPx,
  });
  const rotation = Number(instance.rotation) || 0;
  const shiftHostPx = rotate(
    { x: shiftM.x / hostMeterByPx, y: shiftM.y / hostMeterByPx },
    rotation
  );
  return {
    anchorPx: {
      x: instance.anchorPx.x + shiftHostPx.x,
      y: instance.anchorPx.y + shiftHostPx.y,
    },
    rotation:
      rotation +
      (Number(next.rotationDeg) || 0) -
      (Number(previous.rotationDeg) || 0),
    offsetZ:
      (Number(instance.offsetZ) || 0) +
      (Number(next.z) || 0) -
      (Number(previous.z) || 0),
  };
}
