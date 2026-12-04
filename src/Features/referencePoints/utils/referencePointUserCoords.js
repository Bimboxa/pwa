// Reference points are STORED in world Three.js coordinates (Y up) and SHOWN
// in user coordinates (Z up, like the frame origin of the settings panel —
// same swap as threedEditor/utils/userCoords).
export const USER_AXES = ["x", "y", "z"];

const ROUND = 1e4; // 0.1 mm

const round = (v) => Math.round(v * ROUND) / ROUND;

export function getReferencePointUserCoords(point) {
  return {
    x: round(point?.x ?? 0),
    y: round(point?.z ?? 0),
    z: round(point?.y ?? 0),
  };
}

// World-coordinates patch for ONE edited user coordinate.
export function getWorldPatchFromUserCoord(axis, value) {
  if (!Number.isFinite(value)) return null;
  if (axis === "x") return { x: value };
  if (axis === "y") return { z: value };
  if (axis === "z") return { y: value };
  return null;
}

export function formatReferencePointCoords(point) {
  const { x, y, z } = getReferencePointUserCoords(point);
  const f = (v) => v.toFixed(2).replace(".", ",");
  return `X ${f(x)} · Y ${f(y)} · Z ${f(z)}`;
}
