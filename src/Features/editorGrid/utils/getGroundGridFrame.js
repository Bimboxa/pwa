import { Vector3 } from "three";

const WORLD_UP = new Vector3(0, 1, 0);

// Frame of the 3D ground grid (« Grille » command in the 3D editor): the
// horizontal plane through the origin of the user frame, its lines along the
// two horizontal user axes (threedEditor.axesSettings — same convention as
// getUserAxesWorldDirections: user X = world +X and user Y = world +Z,
// turned by yawDeg around world Y).
//
// Grid lines: u = i × cell and v = j × cell, with
//   u = (p − origin) · axisU, v = (p − origin) · axisV.
//
// @param origin {x, y, z} | [x, y, z] — world
// @returns { origin: Vector3, axisU: Vector3, axisV: Vector3 }
export default function getGroundGridFrame({ origin, yawDeg = 0 } = {}) {
  const yawRad = ((Number(yawDeg) || 0) * Math.PI) / 180;
  const o = Array.isArray(origin)
    ? new Vector3(origin[0] || 0, origin[1] || 0, origin[2] || 0)
    : new Vector3(origin?.x || 0, origin?.y || 0, origin?.z || 0);
  return {
    origin: o,
    axisU: new Vector3(1, 0, 0).applyAxisAngle(WORLD_UP, yawRad),
    axisV: new Vector3(0, 0, 1).applyAxisAngle(WORLD_UP, yawRad),
  };
}
