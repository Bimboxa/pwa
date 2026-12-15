// « Marches » — while a click-drawn path is in progress (2D and 3D editors),
// M focuses the « Marches » field of the drawing helper; with a count N
// typed, the next click places N steps between the last placed point and
// the clicked point instead of one straight segment. The count is consumed
// by that click: the following one draws a plain segment again.
//
// A step = one riser + one tread. The segment last → target is split into
// its riser part (2D: the "up" axis of the ortho frame; 3D: the vertical,
// or the user Y axis for a path drawn flat) and its tread part (the rest).
// Going up, each step starts with its riser; going down, with its tread —
// the same stair whichever end it is drawn from. A segment with no riser or
// no tread part has no steps: the click places its point alone.
//
// Plain ESM (no path aliases) so the node tests can load it.

export const MAX_STEPS = 99;

// Under this length (px in 2D, m in 3D) a riser / tread part is null.
const MIN_PART = 1e-6;

// Field value → buffer: digits only, no leading zero, capped to MAX_STEPS.
export function sanitizeStepsBuffer(value) {
  const digits = String(value ?? "")
    .replace(/[^0-9]/g, "")
    .replace(/^0+/, "");
  if (digits === "") return "";
  return Number(digits) > MAX_STEPS ? String(MAX_STEPS) : digits;
}

// Number of steps the buffer asks for (0 when none).
export function parseStepsCount(buffer) {
  const n = Number(buffer);
  if (!buffer || !Number.isInteger(n) || n < 1) return 0;
  return Math.min(n, MAX_STEPS);
}

// Corners between `from` and `from + riser + tread` for `count` steps, as
// offsets [riserFactor, treadFactor] in [0..1] — the last landing (1, 1) is
// the target itself, it is not returned.
function getStepFactors(count, riserFirst) {
  const factors = [];
  for (let i = 1; i <= count; i++) {
    factors.push(
      riserFirst ? [i / count, (i - 1) / count] : [(i - 1) / count, i / count]
    );
    if (i < count) factors.push([i / count, i / count]);
  }
  return factors;
}

// 2D (pixel points, y down): points to insert between `from` and `to` for
// `count` steps ([] when no step fits). `angleOffsetDeg` is the ortho frame
// offset (same convention as snapToAngle: the frame axes sit at -offset).
export function getStepPoints2d(from, to, count, angleOffsetDeg = 0) {
  if (!from || !to || !(count >= 1)) return [];
  const theta = (-(Number(angleOffsetDeg) || 0) * Math.PI) / 180;
  const treadAxis = { x: Math.cos(theta), y: Math.sin(theta) };
  // "Up" on screen for a null offset.
  const riserAxis = { x: Math.sin(theta), y: -Math.cos(theta) };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const tread = dx * treadAxis.x + dy * treadAxis.y;
  const riser = dx * riserAxis.x + dy * riserAxis.y;
  if (Math.abs(tread) < MIN_PART || Math.abs(riser) < MIN_PART) return [];
  return getStepFactors(count, riser > 0).map(([r, t]) => ({
    x: from.x + r * riser * riserAxis.x + t * tread * treadAxis.x,
    y: from.y + r * riser * riserAxis.y + t * tread * treadAxis.y,
  }));
}

// 3D (world vertices, Y up): positions to insert between `from` and `to`
// for `count` steps ([] when no step fits). Risers are vertical; a path
// drawn flat (no height difference) steps in plan instead, its "risers"
// along `flatRiserDir` (the user Y axis, a horizontal unit vector).
export function getStepPoints3d(
  from,
  to,
  count,
  flatRiserDir = { x: 0, y: 0, z: 1 }
) {
  if (!from || !to || !(count >= 1)) return [];
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  let riserVec;
  let riserFirst;
  if (Math.abs(d.y) >= MIN_PART) {
    riserVec = { x: 0, y: d.y, z: 0 };
    riserFirst = d.y > 0;
  } else {
    const along =
      d.x * flatRiserDir.x + d.y * flatRiserDir.y + d.z * flatRiserDir.z;
    riserVec = {
      x: along * flatRiserDir.x,
      y: along * flatRiserDir.y,
      z: along * flatRiserDir.z,
    };
    riserFirst = along > 0;
  }
  const treadVec = {
    x: d.x - riserVec.x,
    y: d.y - riserVec.y,
    z: d.z - riserVec.z,
  };
  const length = (v) => Math.hypot(v.x, v.y, v.z);
  if (length(riserVec) < MIN_PART || length(treadVec) < MIN_PART) return [];
  return getStepFactors(count, riserFirst).map(([r, t]) => ({
    x: from.x + r * riserVec.x + t * treadVec.x,
    y: from.y + r * riserVec.y + t * treadVec.y,
    z: from.z + r * riserVec.z + t * treadVec.z,
  }));
}
