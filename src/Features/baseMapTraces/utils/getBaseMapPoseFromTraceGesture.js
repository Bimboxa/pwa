import baseMapNormalizedToWorld from "Features/baseMaps/js/baseMapNormalizedToWorld";
import getBaseMapTransform from "Features/baseMaps/js/getBaseMapTransform";

// 3D placement patch of a VERTICAL base map (`source`) whose trace was moved
// on a HORIZONTAL base map (`host`) in the 2D editor.
//
// The gesture is expressed in HOST pixels: the trace went from `a0 -> b0` to
// `a1 -> b1` (same length: a rigid move — translation, or rotation about one
// end). Returns `{ position, angleDeg }` (same contract as the 3D move /
// rotate tools), or null when the host cannot be projected.
//
// The source turns about the world vertical axis by the change of bearing of
// the trace (bearing = atan2(-dz, dx), as in the 3D « Tourner » tool) and its
// position is carried rigidly with the end `a`; its altitude is kept.

function getSize(baseMap) {
  return typeof baseMap?.getImageSize === "function"
    ? baseMap.getImageSize()
    : baseMap?.image?.imageSize;
}

// (-180, 180]
function normalizeDeg(deg) {
  const r = ((deg % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
}

export default function getBaseMapPoseFromTraceGesture({
  source,
  host,
  a0,
  b0,
  a1,
  b1,
}) {
  const size = getSize(host);
  if (!size?.width || !size?.height) return null;
  const toWorld = (px) =>
    baseMapNormalizedToWorld(
      { x: px.x / size.width, y: px.y / size.height },
      host
    );
  const wa0 = toWorld(a0);
  const wb0 = toWorld(b0);
  const wa1 = toWorld(a1);
  const wb1 = toWorld(b1);
  if (!wa0 || !wb0 || !wa1 || !wb1) return null;

  const bearing = (from, to) => Math.atan2(-(to.z - from.z), to.x - from.x);
  const phi = bearing(wa1, wb1) - bearing(wa0, wb0);
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);

  const { angleDeg, position } = getBaseMapTransform(source);
  // Rotation about world +Y: (x, z) -> (x cos + z sin, -x sin + z cos).
  const dx = position.x - wa0.x;
  const dz = position.z - wa0.z;

  return {
    position: {
      x: wa1.x + dx * cos + dz * sin,
      y: position.y,
      z: wa1.z - dx * sin + dz * cos,
    },
    angleDeg: normalizeDeg(angleDeg + (phi * 180) / Math.PI),
  };
}
