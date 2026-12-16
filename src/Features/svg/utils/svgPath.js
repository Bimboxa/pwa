// SVG path data → sampled subpaths [{ points, closed, curved }], in the
// path's own user units. Parsing stops at the first malformed command, as
// SVG renderers do.
const TAU = Math.PI * 2;
const NUMBER = /[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/iy;
const BEZIER_STEPS = 16;
const ARC_STEP = TAU / 128;

function arcPoints(from, rx, ry, rotation, largeArc, sweep, to) {
  // Endpoint → center parameterization (SVG implementation notes F.6.5).
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  if (!rx || !ry) return [to];
  const phi = (rotation * Math.PI) / 180;
  const c = Math.cos(phi),
    s = Math.sin(phi);
  const dx = (from.x - to.x) / 2,
    dy = (from.y - to.y) / 2;
  const x1 = c * dx + s * dy,
    y1 = -s * dx + c * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const numerator = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const denominator = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  const factor =
    (largeArc === sweep ? -1 : 1) *
    Math.sqrt(Math.max(0, denominator ? numerator / denominator : 0));
  const cx1 = (factor * rx * y1) / ry,
    cy1 = (-factor * ry * x1) / rx;
  const cx = c * cx1 - s * cy1 + (from.x + to.x) / 2,
    cy = s * cx1 + c * cy1 + (from.y + to.y) / 2;
  const start = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx);
  let delta = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx) - start;
  if (sweep && delta < 0) delta += TAU;
  if (!sweep && delta > 0) delta -= TAU;
  const count = Math.max(2, Math.ceil(Math.abs(delta) / ARC_STEP));
  const points = [];
  for (let i = 1; i < count; i++) {
    const t = start + (delta * i) / count;
    const px = rx * Math.cos(t),
      py = ry * Math.sin(t);
    points.push({ x: cx + c * px - s * py, y: cy + s * px + c * py });
  }
  points.push(to);
  return points;
}

function cubicPoints(p0, p1, p2, p3) {
  const points = [];
  for (let i = 1; i <= BEZIER_STEPS; i++) {
    const t = i / BEZIER_STEPS,
      u = 1 - t;
    points.push({
      x:
        u * u * u * p0.x +
        3 * u * u * t * p1.x +
        3 * u * t * t * p2.x +
        t * t * t * p3.x,
      y:
        u * u * u * p0.y +
        3 * u * u * t * p1.y +
        3 * u * t * t * p2.y +
        t * t * t * p3.y,
    });
  }
  return points;
}

const PARAM_COUNT = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7 };

export function parseSvgPath(d = "") {
  const subpaths = [];
  let current = null;
  let i = 0;
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0;
  let command = "";
  let lastControl = null; // { type: "c" | "q", x, y }
  const skipSeparators = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++;
  };
  const readNumber = () => {
    skipSeparators();
    NUMBER.lastIndex = i;
    const match = NUMBER.exec(d);
    if (!match) return NaN;
    i = NUMBER.lastIndex;
    return Number(match[0]);
  };
  const readFlag = () => {
    skipSeparators();
    if (d[i] !== "0" && d[i] !== "1") return NaN;
    return d[i++] === "1" ? 1 : 0;
  };
  // A drawing command after Z continues from the subpath start point.
  const ensureSubpath = () => {
    if (!current) {
      current = { points: [{ x, y }], closed: false, curved: false };
      subpaths.push(current);
    }
    return current;
  };
  const lineTo = (nx, ny) => {
    ensureSubpath().points.push({ x: nx, y: ny });
    x = nx;
    y = ny;
  };

  while (i < d.length) {
    skipSeparators();
    if (i >= d.length) break;
    if (/[a-z]/i.test(d[i])) command = d[i++];
    else if (!command) break;
    const lower = command.toLowerCase();
    const relative = command === lower;
    if (lower === "z") {
      if (current) {
        current.closed = true;
        current = null;
      }
      x = startX;
      y = startY;
      lastControl = null;
      continue;
    }
    const count = PARAM_COUNT[lower];
    if (!count) break;
    const n = [];
    for (let k = 0; k < count; k++)
      n.push(lower === "a" && (k === 3 || k === 4) ? readFlag() : readNumber());
    if (n.some(Number.isNaN)) break;
    const ox = relative ? x : 0,
      oy = relative ? y : 0;
    let control = null;
    if (lower === "m") {
      x = startX = ox + n[0];
      y = startY = oy + n[1];
      current = { points: [{ x, y }], closed: false, curved: false };
      subpaths.push(current);
      // Extra coordinate pairs after a moveto are implicit linetos.
      command = relative ? "l" : "L";
    } else if (lower === "l") lineTo(ox + n[0], oy + n[1]);
    else if (lower === "h") lineTo(ox + n[0], y);
    else if (lower === "v") lineTo(x, oy + n[0]);
    else if (lower === "c" || lower === "s") {
      const from = { x, y };
      const first =
        lower === "c"
          ? { x: ox + n[0], y: oy + n[1] }
          : lastControl?.type === "c"
            ? { x: 2 * x - lastControl.x, y: 2 * y - lastControl.y }
            : from;
      const o = lower === "c" ? 2 : 0;
      const second = { x: ox + n[o], y: oy + n[o + 1] };
      const to = { x: ox + n[o + 2], y: oy + n[o + 3] };
      const path = ensureSubpath();
      path.points.push(...cubicPoints(from, first, second, to));
      path.curved = true;
      x = to.x;
      y = to.y;
      control = { type: "c", ...second };
    } else if (lower === "q" || lower === "t") {
      const from = { x, y };
      const quad =
        lower === "q"
          ? { x: ox + n[0], y: oy + n[1] }
          : lastControl?.type === "q"
            ? { x: 2 * x - lastControl.x, y: 2 * y - lastControl.y }
            : from;
      const o = lower === "q" ? 2 : 0;
      const to = { x: ox + n[o], y: oy + n[o + 1] };
      // Exact degree elevation of the quadratic to a cubic.
      const first = {
        x: from.x + (2 / 3) * (quad.x - from.x),
        y: from.y + (2 / 3) * (quad.y - from.y),
      };
      const second = {
        x: to.x + (2 / 3) * (quad.x - to.x),
        y: to.y + (2 / 3) * (quad.y - to.y),
      };
      const path = ensureSubpath();
      path.points.push(...cubicPoints(from, first, second, to));
      path.curved = true;
      x = to.x;
      y = to.y;
      control = { type: "q", ...quad };
    } else if (lower === "a") {
      const to = { x: ox + n[5], y: oy + n[6] };
      const path = ensureSubpath();
      path.points.push(
        ...arcPoints({ x, y }, n[0], n[1], n[2], n[3], n[4], to)
      );
      path.curved = true;
      x = to.x;
      y = to.y;
    }
    lastControl = control;
  }
  // A closed ring does not repeat its first vertex.
  for (const path of subpaths) {
    const first = path.points[0],
      last = path.points[path.points.length - 1];
    if (
      path.closed &&
      path.points.length > 1 &&
      Math.abs(first.x - last.x) < 1e-9 &&
      Math.abs(first.y - last.y) < 1e-9
    )
      path.points.pop();
  }
  return subpaths;
}
