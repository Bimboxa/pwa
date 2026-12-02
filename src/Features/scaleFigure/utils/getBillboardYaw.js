// Yaw (radians, around world +Y) that turns a vertical card whose face
// normal is +Z towards the viewer, without ever tilting it.
// `toViewer`: horizontal part of the vector from the card to the viewer
// ({ x, z } — world metres; for an orthographic camera, the opposite of the
// view direction). Returns `fallback` when the viewer is straight above or
// below (no horizontal direction to face).
const EPSILON = 1e-6;

export default function getBillboardYaw(toViewer, fallback = 0) {
  const x = toViewer?.x ?? 0;
  const z = toViewer?.z ?? 0;
  if (Math.hypot(x, z) < EPSILON) return fallback;
  return Math.atan2(x, z);
}
