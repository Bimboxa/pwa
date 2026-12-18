import { parseTypedAngleDeg } from "./copyBuffer.js";

// Angle helpers of the 2D « Tourner » tool. Pixel space is y-down: a positive
// PIXEL angle turns clockwise on screen. The user-facing angle (typed buffer,
// cursor label) is counter-clockwise positive — same convention as the 3D
// tool — hence the sign flips.

export const ROTATE_SHIFT_STEP_DEG = 15;

// Signed pixel-space angle (deg, in ]-180, 180]) from the pivot→reference
// direction to the pivot→cursor direction. null when a direction is
// degenerate.
export function getRotatePixelAngleDeg({ pivot, reference, cursor, stepDeg }) {
  const rx = reference.x - pivot.x;
  const ry = reference.y - pivot.y;
  const cx = cursor.x - pivot.x;
  const cy = cursor.y - pivot.y;
  if (Math.hypot(rx, ry) < 1e-9 || Math.hypot(cx, cy) < 1e-9) return null;
  let deg = ((Math.atan2(cy, cx) - Math.atan2(ry, rx)) * 180) / Math.PI;
  if (stepDeg > 0) deg = Math.round(deg / stepDeg) * stepDeg;
  return normalizeAngleDeg(deg);
}

export function normalizeAngleDeg(deg) {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

// Mouse-driven angle, continuous across the half turn: the cursor bearing
// (`rawDeg`, in ]-180, 180]) is unwrapped to the turn nearest to the
// previous unwrapped angle (`prevDeg`, null on the first move), so the
// angle goes 179 → 181 instead of 179 → -179. The applied angle is that
// value clamped to a full turn (clampMouseAngleDeg): past ±360 the pose
// holds on the full turn instead of starting over. The unwrapped value is
// kept within two turns (dropping one turn beyond, which stays past the
// full turn), so turning back never has more than one turn to unwind before
// the angle decreases again — and the axis is back under the cursor.
export const MOUSE_ANGLE_MAX_DEG = 360;

export function unwrapMouseAngleDeg(rawDeg, prevDeg) {
  if (prevDeg == null || !Number.isFinite(prevDeg)) return rawDeg;
  let deg = rawDeg + 360 * Math.round((prevDeg - rawDeg) / 360);
  const limit = MOUSE_ANGLE_MAX_DEG + 360;
  if (deg > limit) deg -= 360;
  if (deg < -limit) deg += 360;
  return deg;
}

export function clampMouseAngleDeg(deg) {
  return Math.max(-MOUSE_ANGLE_MAX_DEG, Math.min(MOUSE_ANGLE_MAX_DEG, deg));
}

// Typed buffer `<angle>[*<copies>]` (user degrees, counter-clockwise
// positive, "," or ".") → pixel-space angle in degrees, or null when the
// angle part is not parsable (see utils/copyBuffer).
export function parseAngleBufferToPixelDeg(buffer) {
  const deg = parseTypedAngleDeg(buffer);
  return deg == null ? null : -deg;
}

// Pixel-space angle → user-facing label ("12.5°").
export function formatUserAngle(pixelDeg) {
  const user = -pixelDeg;
  const rounded = Math.round(user * 10) / 10;
  return `${Object.is(rounded, -0) ? 0 : rounded}°`;
}

// « Déplacer » with Shift: the destination is locked on the dominant axis
// through the clicked point (`angleDeg` = rotation of the ortho frame, 0 for
// the image axes).
export function getOrthoConstrainedPoint({ anchor, point, angleDeg = 0 }) {
  const rad = (angleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const along = dx * ux + dy * uy;
  const across = -dx * uy + dy * ux;
  return Math.abs(along) >= Math.abs(across)
    ? { x: anchor.x + along * ux, y: anchor.y + along * uy }
    : { x: anchor.x - across * uy, y: anchor.y + across * ux };
}
