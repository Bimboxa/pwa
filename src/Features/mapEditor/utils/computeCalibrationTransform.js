const DEFAULT_RED = { x: 0.1, y: 0.1 };
const DEFAULT_GREEN = { x: 0.9, y: 0.9 };

export { DEFAULT_RED, DEFAULT_GREEN };

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

// (-180, 180]
function normalizeDeg(deg) {
  const r = ((deg % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
}

// Version transform contract (StaticMapContent): reference px =
// T + scale · Rot(rotation) · image px, rotation in degrees, clockwise on
// screen (y down), about the image origin.
function toReference(t, q) {
  const cos = Math.cos(t.rotation * RAD);
  const sin = Math.sin(t.rotation * RAD);
  return {
    x: t.x + t.scale * (q.x * cos - q.y * sin),
    y: t.y + t.scale * (q.x * sin + q.y * cos),
  };
}

function toImageLocal(t, p) {
  const cos = Math.cos(t.rotation * RAD);
  const sin = Math.sin(t.rotation * RAD);
  const dx = (p.x - t.x) / t.scale;
  const dy = (p.y - t.y) / t.scale;
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
}

function normalizeTransform(t) {
  return {
    x: Number(t?.x) || 0,
    y: Number(t?.y) || 0,
    scale: Number.isFinite(t?.scale) && t.scale > 0 ? t.scale : 1,
    rotation: Number(t?.rotation) || 0,
  };
}

// The target of the image to register that serves as the anchor: forced
// ("RED" / "GREEN"), or the leftmost of the two ("AUTO").
export function resolveCalibrationAnchor(activeTargets, anchor = "AUTO") {
  if (anchor === "RED") return "red";
  if (anchor === "GREEN") return "green";
  return activeTargets.green.x < activeTargets.red.x ? "green" : "red";
}

/**
 * Compute the transform aligning the active version onto the reference
 * version, from two pairs of calibration targets (red and green, each placed
 * on the same feature of both images).
 *
 * The rotation is always solved (angle between the red -> green vectors).
 *
 * - default: translation + rotation + scale. The red target is the anchor,
 *   the distance between the targets gives the scale.
 * - keepScale: translation + rotation only. Both images keep their scale; the
 *   targets give an anchor point (see `anchor`) and the rotation. The other
 *   target then only matches when the two images really share their scale.
 *
 * @param {Object} params
 * @param {Object} params.activeTargets  { red: {x,y}, green: {x,y} } relative (0..1)
 * @param {Object} params.refTargets     { red: {x,y}, green: {x,y} } relative (0..1)
 * @param {Object} params.refSize        { width, height } in px (reference coord space)
 * @param {Object} params.activeTransform { x, y, scale, rotation } current transform
 * @param {boolean} [params.keepScale]   keep the current scale of the active version
 * @param {"AUTO"|"RED"|"GREEN"} [params.anchor] anchor target (keepScale only)
 * @returns {{ x, y, scale, rotation } | null}
 */
export default function computeCalibrationTransform({
  activeTargets,
  refTargets,
  refSize,
  activeTransform,
  keepScale = false,
  anchor = "AUTO",
}) {
  const { width: refW, height: refH } = refSize;
  const toPx = (p) => ({ x: p.x * refW, y: p.y * refH });

  // Target positions in reference space (where they're rendered)
  const ref = { red: toPx(refTargets.red), green: toPx(refTargets.green) };
  const act = {
    red: toPx(activeTargets.red),
    green: toPx(activeTargets.green),
  };

  // Active targets in image-LOCAL coords (undo the current transform)
  const aT = normalizeTransform(activeTransform);
  const local = {
    red: toImageLocal(aT, act.red),
    green: toImageLocal(aT, act.green),
  };

  const refVector = { x: ref.green.x - ref.red.x, y: ref.green.y - ref.red.y };
  const localVector = {
    x: local.green.x - local.red.x,
    y: local.green.y - local.red.y,
  };
  const dRef = Math.hypot(refVector.x, refVector.y);
  const dLocal = Math.hypot(localVector.x, localVector.y);

  if (dLocal === 0 || dRef === 0) return null;

  const scale = keepScale ? aT.scale : dRef / dLocal;
  const rotation = normalizeDeg(
    (Math.atan2(refVector.y, refVector.x) -
      Math.atan2(localVector.y, localVector.x)) *
      DEG
  );

  // Translation: the anchor image-local point lands on its reference target
  const anchorKey = keepScale
    ? resolveCalibrationAnchor(activeTargets, anchor)
    : "red";
  const turned = toReference({ x: 0, y: 0, scale, rotation }, local[anchorKey]);

  return {
    x: ref[anchorKey].x - turned.x,
    y: ref[anchorKey].y - turned.y,
    scale,
    rotation,
  };
}

// Where the targets of the calibrated image sit (relative 0..1) once
// `nextTransform` replaces `activeTransform`: they follow their image feature.
export function getCalibratedTargets({
  activeTargets,
  refSize,
  activeTransform,
  nextTransform,
}) {
  const { width: refW, height: refH } = refSize;
  const aT = normalizeTransform(activeTransform);
  const nT = normalizeTransform(nextTransform);
  const move = (p) => {
    const q = toImageLocal(aT, { x: p.x * refW, y: p.y * refH });
    const r = toReference(nT, q);
    return { x: r.x / refW, y: r.y / refH };
  };
  return { red: move(activeTargets.red), green: move(activeTargets.green) };
}
