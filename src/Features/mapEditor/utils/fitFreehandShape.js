import simplifyPolylineRdp from "../../geometry/utils/simplifyPolylineRdp.js";

// Turns a freehand trace (« Dessin libre » tools, InteractionLayer) into the
// points of a clean shape. Pure, node-testable.
//
//   points: the trace, {x, y} in any unit
//   shape: "SQUARE" | "CIRCLE" | "RECTANGLE" | "POLYLINE" | null (as drawn)
//   unit: length of one SCREEN px in the unit of the points — every
//     tolerance below is a screen distance
//   frameAngleDeg: ortho frame of the editor (orthoSnapAngleOffset, same
//     convention as getPolylinePointsFromRectangle): a rectangle / square
//     nearly aligned on it is put back on it
//
// Returns { points, closed } or null (trace too small to mean anything).
//   - SQUARE / RECTANGLE: the 4 corners of the smallest rectangle around the
//     trace (a square takes the mean of its two sides, same centre).
//   - CIRCLE: least-squares circle, as 4 points square / circle / square /
//     circle (arc convention of the POLYLINE / POLYGON annotations, see
//     getPolylinePointsFromCircle).
//   - POLYLINE: a vertex at each bend (Ramer-Douglas-Peucker).
//   - null: the trace itself, thinned to about one vertex per wobble.
// A POLYLINE / as-drawn trace whose end comes back on its start is closed.

const AS_DRAWN_TOLERANCE_PX = 1.5;
const POLYLINE_TOLERANCE_PX = 6;
const CLOSE_DISTANCE_PX = 16;
const MIN_SIZE_PX = 4;
const FRAME_SNAP_DEG = 10;

const xy = ({ x, y }) => ({ x, y });

export default function fitFreehandShape({
  points,
  shape = null,
  unit = 1,
  frameAngleDeg = 0,
} = {}) {
  const trace = dropDuplicates((points ?? []).map(xy));
  if (trace.length < 2) return null;
  const box = getBox(trace);
  if (Math.max(box.width, box.height) < MIN_SIZE_PX * unit) return null;

  if (shape === "CIRCLE") return fitCircle(trace);
  if (shape === "RECTANGLE" || shape === "SQUARE") {
    return fitRectangle(trace, {
      square: shape === "SQUARE",
      frameAngleDeg,
      minSize: MIN_SIZE_PX * unit,
    });
  }

  const tolerance =
    (shape === "POLYLINE" ? POLYLINE_TOLERANCE_PX : AS_DRAWN_TOLERANCE_PX) *
    unit;
  const closeDistance = CLOSE_DISTANCE_PX * unit;
  const first = trace[0];
  const last = trace[trace.length - 1];
  const closed =
    trace.length > 3 &&
    Math.hypot(last.x - first.x, last.y - first.y) < closeDistance &&
    getLength(trace) > 4 * closeDistance;
  if (!closed) {
    return { points: simplifyPolylineRdp(trace, tolerance), closed: false };
  }
  // A loop: simplified from its start back to its start, which is listed
  // once.
  const loop = simplifyPolylineRdp([...trace.slice(0, -1), first], tolerance);
  const loopPoints = loop.slice(0, -1);
  if (loopPoints.length < 3) {
    return { points: simplifyPolylineRdp(trace, tolerance), closed: false };
  }
  return { points: loopPoints, closed: true };
}

// --- circle ---

// Least-squares circle (Kåsa); the centroid and the mean distance to it when
// the trace is too straight for the fit.
function fitCircle(trace) {
  const n = trace.length;
  const mx = trace.reduce((sum, p) => sum + p.x, 0) / n;
  const my = trace.reduce((sum, p) => sum + p.y, 0) / n;
  let suu = 0;
  let svv = 0;
  let suv = 0;
  let suuu = 0;
  let svvv = 0;
  let suvv = 0;
  let svuu = 0;
  for (const p of trace) {
    const u = p.x - mx;
    const v = p.y - my;
    suu += u * u;
    svv += v * v;
    suv += u * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  let cx = mx;
  let cy = my;
  let r = trace.reduce((sum, p) => sum + Math.hypot(p.x - mx, p.y - my), 0) / n;
  if (Math.abs(det) > 1e-9 * (suu + svv) ** 2) {
    const a = (suuu + suvv) / 2;
    const b = (svvv + svuu) / 2;
    const uc = (a * svv - b * suv) / det;
    const vc = (b * suu - a * suv) / det;
    const fitted = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
    // An open arc fits a far larger circle than the one sketched: keep the
    // fit only while it stays about the size of the trace.
    const box = getBox(trace);
    if (fitted <= Math.max(box.width, box.height)) {
      cx = mx + uc;
      cy = my + vc;
      r = fitted;
    }
  }
  if (!(r > 0)) return null;
  return {
    points: [
      { x: cx + r, y: cy, type: "square" },
      { x: cx, y: cy + r, type: "circle" },
      { x: cx - r, y: cy, type: "square" },
      { x: cx, y: cy - r, type: "circle" },
    ],
    closed: true,
  };
}

// --- rectangle / square ---

function fitRectangle(trace, { square, frameAngleDeg, minSize }) {
  const hull = getConvexHull(trace);
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    if (a.x === b.x && a.y === b.y) continue;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const extent = getExtent(hull, angle);
    const area = extent.width * extent.height;
    if (!best || area < best.area) best = { angle, area };
  }
  if (!best) return null;

  // Sides nearly along the ortho frame: exactly along it.
  const quarter = Math.PI / 2;
  const frame = (-frameAngleDeg * Math.PI) / 180;
  let delta = (best.angle - frame) % quarter;
  if (delta > quarter / 2) delta -= quarter;
  if (delta < -quarter / 2) delta += quarter;
  const angle =
    Math.abs(delta) <= (FRAME_SNAP_DEG * Math.PI) / 180
      ? best.angle - delta
      : best.angle;

  const extent = getExtent(hull, angle);
  let halfWidth = extent.width / 2;
  let halfHeight = extent.height / 2;
  if (square) {
    halfWidth = (halfWidth + halfHeight) / 2;
    halfHeight = halfWidth;
  }
  if (2 * halfWidth < minSize || 2 * halfHeight < minSize) return null;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corner = (u, v) => ({
    x: (extent.cu + u) * cos - (extent.cv + v) * sin,
    y: (extent.cu + u) * sin + (extent.cv + v) * cos,
  });
  return {
    points: [
      corner(-halfWidth, -halfHeight),
      corner(halfWidth, -halfHeight),
      corner(halfWidth, halfHeight),
      corner(-halfWidth, halfHeight),
    ],
    closed: true,
  };
}

// Bounding box of the points in the frame turned by `angle`: sizes and
// centre (cu, cv) in that frame.
function getExtent(points, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of points) {
    const u = p.x * cos + p.y * sin;
    const v = -p.x * sin + p.y * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return {
    width: maxU - minU,
    height: maxV - minV,
    cu: (minU + maxU) / 2,
    cv: (minV + maxV) / 2,
  };
}

// Andrew's monotone chain.
function getConvexHull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const cross = (o, a, b) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const build = (list) => {
    const chain = [];
    for (const p of list) {
      while (
        chain.length >= 2 &&
        cross(chain[chain.length - 2], chain[chain.length - 1], p) <= 0
      ) {
        chain.pop();
      }
      chain.push(p);
    }
    chain.pop();
    return chain;
  };
  return [...build(sorted), ...build(sorted.reverse())];
}

// --- helpers ---

function dropDuplicates(points) {
  return points.filter(
    (p, i) =>
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      (i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y)
  );
}

function getBox(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

function getLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(
      points[i].x - points[i - 1].x,
      points[i].y - points[i - 1].y
    );
  }
  return length;
}
