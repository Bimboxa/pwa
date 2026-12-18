// Pose of the rectangular opening of « Ouverture rectangulaire » (3D), from
// the point under the cursor and the plane detected there. Pure: plain
// { x, y, z } vectors, WORLD space (three.js frame, +Y up).
//
// position: the point held by the cursor (the anchor of the rectangle).
// normal: normal of the face under the cursor, or null (none: a flat plane).
// normalAxis: "AUTO" (the detected `normal`) or the key of a user axis
//   ("X" | "Y" | "Z") forced as the plane normal.
// userAxes: [{ key, dir }] (getUserAxesWorldDirections).
// viewDirection: the direction the camera looks along; the plane normal is
//   turned towards the viewer, the depth goes away from them.
// width / height / depth: metres. rotated: quarter turn in the plane.
// anchor: "CENTER" | "BOTTOM_LEFT" | "BOTTOM_RIGHT" | "TOP_RIGHT" |
//   "TOP_LEFT" — as seen by the viewer.
//
// In-plane frame: `v` is the vertical projected on the plane (up the wall /
// up the slope); on a flat plane it is the opposite of the user Y axis — the
// top of a plan read like its 2D view (user Y = world +Z runs down the
// image), so the user X axis is to the right. `u = v × n` points to the
// right for a viewer facing the plane.
//
// Depth: with the CENTER anchor the rectangle lies ON the plane and the box
// goes `depth` into the material. With a corner anchor the cursor holds the
// MIDDLE of the depth edge of that corner: half the depth in front of the
// point, half behind (`depthCentered`).
//
// Returns { center, u, v, n, sizeU, sizeV, depth, depthCentered, corners,
// backCorners } — `center` is the centre of the front rectangle, `corners`
// its four corners (bottom-left, bottom-right, top-right, top-left),
// `backCorners` the same ones pushed `depth` away from the viewer — or null.
const EPS = 1e-9;
const FLAT_MIN = 1e-3;

const ANCHOR_FACTORS = {
  CENTER: [0, 0],
  BOTTOM_LEFT: [-1, -1],
  BOTTOM_RIGHT: [1, -1],
  TOP_RIGHT: [1, 1],
  TOP_LEFT: [-1, 1],
};

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const normalize = (a) => {
  const length = Math.hypot(a.x, a.y, a.z);
  return length > EPS ? scale(a, 1 / length) : null;
};
// `a` without its part along the unit vector `n`.
const reject = (a, n) => add(a, scale(n, -dot(a, n)));

const UP = { x: 0, y: 1, z: 0 };

export default function computeRectOpeningBox({
  position,
  normal,
  normalAxis = "AUTO",
  userAxes = [],
  viewDirection,
  width,
  height,
  depth,
  rotated = false,
  anchor = "CENTER",
}) {
  if (!position) return null;
  if (!(width > 0) || !(height > 0) || !(depth > 0)) return null;

  const findAxis = (key) => userAxes.find((axis) => axis.key === key)?.dir;
  const forced =
    normalAxis && normalAxis !== "AUTO" ? findAxis(normalAxis) : null;
  let n = normalize(forced ?? normal ?? UP) ?? UP;
  // Towards the viewer.
  if (viewDirection && dot(n, viewDirection) > 0) n = scale(n, -1);

  let v = reject(UP, n);
  if (Math.hypot(v.x, v.y, v.z) < FLAT_MIN) {
    v = reject(scale(findAxis("Y") ?? { x: 0, y: 0, z: 1 }, -1), n);
  }
  v = normalize(v);
  if (!v) return null;
  const u = normalize(cross(v, n));
  if (!u) return null;

  const sizeU = rotated ? height : width;
  const sizeV = rotated ? width : height;
  const [fu, fv] = ANCHOR_FACTORS[anchor] ?? ANCHOR_FACTORS.CENTER;
  const point = { x: position.x, y: position.y, z: position.z };
  const depthCentered = fu !== 0 || fv !== 0;
  const center = add(
    add(point, scale(n, depthCentered ? depth / 2 : 0)),
    add(scale(u, (-fu * sizeU) / 2), scale(v, (-fv * sizeV) / 2))
  );

  const corner = (su, sv) =>
    add(center, add(scale(u, (su * sizeU) / 2), scale(v, (sv * sizeV) / 2)));
  const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const back = scale(n, -depth);
  const backCorners = corners.map((c) => add(c, back));

  return {
    center,
    u,
    v,
    n,
    sizeU,
    sizeV,
    depth,
    depthCentered,
    corners,
    backCorners,
  };
}
