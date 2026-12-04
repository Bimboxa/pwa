// Pose of the blank page of « Ajouter un fond de plan (page blanche) »,
// from the point snapped under the cursor and the plane detected there.
//
// A base map is stored flat or upright, turned around the vertical axis
// (orientation + angleDeg + position — baseMaps/js/getBaseMapTransform): a
// tilted plane cannot be stored. The page therefore goes through the snapped
// point and takes the orientation nearest to the normal:
//   - |normal · up| ≥ cos 45° → HORIZONTAL, turned like the base map it lies
//     on (`hostAngleDeg`), else like the user frame (`yawDeg`);
//   - else VERTICAL, its normal being the horizontal part of the plane
//     normal, turned towards the camera (the page is read from there).
//
// normalAxis: "AUTO" (the detected `normal`, flat without one) or the key of
// a user axis ("X" | "Y" | "Z") forced as the page normal.
// userAxes: [{ key, dir: {x,y,z} }] (getUserAxesWorldDirections).
// position is the page centre (base map convention): the snapped point, no
// offset.
//
// Returns { orientation, angleDeg, position: {x,y,z} } or null.
const HORIZONTAL_MIN_DOT = Math.SQRT1_2;
const EPS = 1e-9;

const toDeg = (rad) => (rad * 180) / Math.PI;

export default function computeBlankBaseMapPose({
  position,
  normal,
  hostAngleDeg,
  normalAxis = "AUTO",
  userAxes = [],
  yawDeg = 0,
  cameraPosition,
}) {
  if (!position) return null;
  const center = { x: position.x, y: position.y, z: position.z };

  const forced =
    normalAxis && normalAxis !== "AUTO"
      ? userAxes.find((axis) => axis.key === normalAxis)?.dir
      : null;
  const raw = forced ?? normal ?? { x: 0, y: 1, z: 0 };
  const length = Math.hypot(raw.x, raw.y, raw.z);
  const n =
    length > EPS
      ? { x: raw.x / length, y: raw.y / length, z: raw.z / length }
      : { x: 0, y: 1, z: 0 };

  if (Math.abs(n.y) >= HORIZONTAL_MIN_DOT) {
    // A forced axis follows the user frame, a detected base map its angle.
    const angleDeg =
      !forced && Number.isFinite(hostAngleDeg)
        ? hostAngleDeg
        : Number(yawDeg) || 0;
    return { orientation: "HORIZONTAL", angleDeg, position: center };
  }

  const horizontalLength = Math.hypot(n.x, n.z);
  let hx = n.x / horizontalLength;
  let hz = n.z / horizontalLength;
  if (cameraPosition) {
    const toCamera =
      (cameraPosition.x - center.x) * hx + (cameraPosition.z - center.z) * hz;
    if (toCamera < 0) {
      hx = -hx;
      hz = -hz;
    }
  }
  // Euler(0, a, 0) maps the page normal (local +Z) to (sin a, 0, cos a).
  return {
    orientation: "VERTICAL",
    angleDeg: toDeg(Math.atan2(hx, hz)),
    position: center,
  };
}
