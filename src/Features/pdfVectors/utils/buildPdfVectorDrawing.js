// Turns the kept vectors of a PDF page (filterPdfVectorPaths) into the
// neutral drawing of the vector import ({ layers, objects }, see
// vectorImport/utils/createVectorDrawingBuilder), for one cropped base map,
// in page points (Y down). What lies outside the crop is cut away: a base
// map never shows vectors beyond its image.
//
// A stroked path gives one line per subpath (several when the crop cuts
// it); a filled path gives surfaces — the subpaths lying inside another one
// are its holes.
//
// crop: { minX, minY, maxX, maxY } in page points, null = whole page.
// Returns { layers, objects, pointCount }.

const MAX_RINGS_FOR_NESTING = 60;
// A stroked path whose last point comes back on its first one (within this
// distance, page points) is a closed line: CAD exports draw the outline of
// a room or of a hatched zone that way, without a « close path ».
const CLOSING_DISTANCE = 0.05;

// [ring, closed] of a stroked subpath, the repeated last point removed.
function getStrokeRing(ring, closed) {
  const n = ring.length;
  if (
    n >= 8 &&
    Math.abs(ring[0] - ring[n - 2]) <= CLOSING_DISTANCE &&
    Math.abs(ring[1] - ring[n - 1]) <= CLOSING_DISTANCE
  )
    return [ring.subarray(0, n - 2), true];
  return [ring, closed];
}

const toPoints = (ring) => {
  const points = [];
  for (let i = 0; i < ring.length; i += 2)
    points.push({ x: ring[i], y: ring[i + 1] });
  return points;
};

function getArea(ring) {
  let area = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2)
    area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  return Math.abs(area) / 2;
}

function contains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i],
      yi = ring[i + 1],
      xj = ring[j],
      yj = ring[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

// [{ contour, holes }] from the subpaths of a filled path (even-odd reading:
// a ring nested an odd number of times is a hole of the smallest ring
// around it).
function groupFillRings(rings) {
  const usable = rings.filter((ring) => ring.length >= 6);
  if (usable.length <= 1 || usable.length > MAX_RINGS_FOR_NESTING)
    return usable.map((contour) => ({ contour, holes: [] }));
  const areas = usable.map(getArea);
  const parents = usable.map((ring, i) =>
    usable
      .map((other, j) => j)
      .filter((j) => j !== i && contains(usable[j], ring[0], ring[1]))
  );
  const shapes = new Map();
  usable.forEach((ring, i) => {
    if (parents[i].length % 2 === 0)
      shapes.set(i, { contour: ring, holes: [] });
  });
  usable.forEach((ring, i) => {
    if (parents[i].length % 2 === 0) return;
    const owner = parents[i]
      .filter((j) => shapes.has(j))
      .sort((a, b) => areas[a] - areas[b])[0];
    if (owner !== undefined) shapes.get(owner).holes.push(ring);
  });
  return [...shapes.values()];
}

// Parts of a line (flat x, y ring) inside the crop: [{ points, closed }].
// Liang–Barsky on every segment; consecutive kept segments are chained.
export function clipLineToCrop(ring, closed, crop) {
  const count = ring.length / 2;
  const segmentCount = closed ? count : count - 1;
  const runs = [];
  let run = null;
  let allInside = true;
  let firstStartsAtVertex = false;
  let lastEndsAtVertex = false;
  for (let s = 0; s < segmentCount; s++) {
    const i = s * 2,
      j = ((s + 1) % count) * 2;
    const ax = ring[i],
      ay = ring[i + 1];
    const dx = ring[j] - ax,
      dy = ring[j + 1] - ay;
    let t0 = 0,
      t1 = 1;
    let visible = true;
    const edges = [
      [-dx, ax - crop.minX],
      [dx, crop.maxX - ax],
      [-dy, ay - crop.minY],
      [dy, crop.maxY - ay],
    ];
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) visible = false;
      } else {
        const t = q / p;
        if (p < 0) {
          if (t > t1) visible = false;
          else if (t > t0) t0 = t;
        } else if (t < t0) visible = false;
        else if (t < t1) t1 = t;
      }
      if (!visible) break;
    }
    if (!visible || t1 <= t0) {
      // a zero-length segment inside the crop keeps the run going
      if (visible && dx === 0 && dy === 0) continue;
      allInside = false;
      run = null;
      continue;
    }
    if (t0 > 0 || t1 < 1) allInside = false;
    const start = { x: ax + t0 * dx, y: ay + t0 * dy };
    const end = { x: ax + t1 * dx, y: ay + t1 * dy };
    if (run && t0 === 0) run.push(end);
    else {
      run = [start, end];
      runs.push(run);
      if (runs.length === 1) firstStartsAtVertex = s === 0 && t0 === 0;
    }
    if (t1 < 1) run = null;
    lastEndsAtVertex = s === segmentCount - 1 && t1 === 1;
  }
  if (!runs.length) return [];
  if (closed && allInside)
    return [{ points: runs[0].slice(0, -1), closed: true }];
  // a cut closed line whose first vertex is inside: its last part goes on
  // into its first one
  if (closed && runs.length > 1 && firstStartsAtVertex && lastEndsAtVertex) {
    const last = runs.pop();
    runs[0] = [...last, ...runs[0].slice(1)];
  }
  return runs.map((points) => ({ points, closed: false }));
}

// A surface ring (flat x, y) cut by the crop (Sutherland–Hodgman): its
// points, or null when nothing is left.
export function clipRingToCrop(ring, crop) {
  let points = toPoints(ring);
  const sides = [
    [(p) => p.x >= crop.minX, "x", crop.minX],
    [(p) => p.x <= crop.maxX, "x", crop.maxX],
    [(p) => p.y >= crop.minY, "y", crop.minY],
    [(p) => p.y <= crop.maxY, "y", crop.maxY],
  ];
  for (const [isInside, axis, value] of sides) {
    if (points.length < 3) return null;
    const other = axis === "x" ? "y" : "x";
    const cut = (a, b) => {
      const t = (value - a[axis]) / (b[axis] - a[axis]);
      return { [axis]: value, [other]: a[other] + t * (b[other] - a[other]) };
    };
    const next = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      const aIn = isInside(a),
        bIn = isInside(b);
      if (aIn && bIn) next.push(b);
      else if (aIn && !bIn) next.push(cut(a, b));
      else if (!aIn && bIn) next.push(cut(a, b), b);
    }
    points = next;
  }
  return points.length >= 3 ? points : null;
}

// Chains the open lines that meet end to end: CAD exports draw a wall, an
// outline… as one two-point path per segment. Two lines are joined when
// they share an end point (within CLOSING_DISTANCE), have the same layer,
// colour and width, and nothing else ends there — a chain stops at a
// junction of three lines or more. A chain coming back on its start becomes
// a closed line. Other objects are kept, in their order.
export function chainLineObjects(objects) {
  const isOpenLine = (object) => object.kind === "POLYLINE" && !object.closed;
  const nodeKey = (object, point) =>
    `${object.layer}|${object.color}|${object.strokeWidth}|${Math.round(
      point.x / CLOSING_DISTANCE
    )}:${Math.round(point.y / CLOSING_DISTANCE)}`;
  // node → [object index, end (0 = first point, 1 = last point)] × n
  const nodes = new Map();
  const endKeys = new Map();
  objects.forEach((object, index) => {
    if (!isOpenLine(object)) return;
    const keys = [
      nodeKey(object, object.points[0]),
      nodeKey(object, object.points[object.points.length - 1]),
    ];
    endKeys.set(index, keys);
    keys.forEach((key, end) => {
      const list = nodes.get(key);
      if (list) list.push(index, end);
      else nodes.set(key, [index, end]);
    });
  });
  // the other line ending on the node of (index, end), when it is the only one
  const getNext = (index, end) => {
    const list = nodes.get(endKeys.get(index)[end]);
    if (list.length !== 4) return null;
    const first = list[0] === index && list[1] === end;
    const next = first ? [list[2], list[3]] : [list[0], list[1]];
    return next[0] === index ? null : next;
  };

  const used = new Set();
  const result = [];
  objects.forEach((object, seed) => {
    if (!isOpenLine(object)) {
      result.push(object);
      return;
    }
    if (used.has(seed)) return;
    used.add(seed);
    let points = object.points;
    let closed = false;
    // forward from the last point, then backward from the first one
    for (const direction of [1, 0]) {
      let current = [seed, direction];
      const added = [];
      for (;;) {
        const next = getNext(current[0], current[1]);
        if (!next) break;
        if (next[0] === seed) {
          closed = direction === 1 && next[1] === 0;
          break;
        }
        if (used.has(next[0])) break;
        used.add(next[0]);
        const line = objects[next[0]].points;
        // entered by its first point: read forward, else backward
        const ordered = next[1] === 0 ? line : [...line].reverse();
        added.push(...ordered.slice(1));
        current = [next[0], 1 - next[1]];
      }
      if (!added.length) {
        if (closed) break;
        continue;
      }
      points =
        direction === 1
          ? [...points, ...added]
          : [...added.reverse(), ...points];
      if (closed) break;
    }
    if (points === object.points && !closed) {
      result.push(object);
      return;
    }
    if (closed && points.length > 3) points = points.slice(0, -1);
    result.push({ ...object, points, closed: closed && points.length >= 3 });
  });
  return result;
}

export default function buildPdfVectorDrawing(kept, crop) {
  const layers = new Map();
  const objects = [];
  const add = (object) => {
    if (!layers.has(object.layer))
      layers.set(object.layer, { name: object.layer });
    objects.push(object);
  };
  for (const { path, stroke, fill } of kept) {
    const [minX, minY, maxX, maxY] = path.bounds;
    if (
      crop &&
      (maxX < crop.minX ||
        minX > crop.maxX ||
        maxY < crop.minY ||
        minY > crop.maxY)
    )
      continue;
    const isInside =
      !crop ||
      (minX >= crop.minX &&
        maxX <= crop.maxX &&
        minY >= crop.minY &&
        maxY <= crop.maxY);

    if (fill) {
      for (const { contour, holes } of groupFillRings(path.rings)) {
        const points = isInside
          ? toPoints(contour)
          : clipRingToCrop(contour, crop);
        if (!points) continue;
        add({
          kind: "POLYGON",
          layer: path.layer,
          color: path.fillColor,
          fillColor: path.fillColor,
          points,
          holes: holes
            .map((hole) =>
              isInside ? toPoints(hole) : clipRingToCrop(hole, crop)
            )
            .filter(Boolean),
          ...(stroke && {
            strokeColor: path.strokeColor,
            strokeWidth: path.lineWidth,
          }),
        });
      }
      continue;
    }
    path.rings.forEach((sourceRing, index) => {
      const [ring, closed] = getStrokeRing(sourceRing, path.closed[index]);
      const parts = isInside
        ? [{ points: toPoints(ring), closed }]
        : clipLineToCrop(ring, closed, crop);
      for (const part of parts)
        add({
          kind: "POLYLINE",
          layer: path.layer,
          color: path.strokeColor,
          strokeWidth: path.lineWidth,
          points: part.points,
          closed: part.closed,
        });
    });
  }
  const chained = chainLineObjects(objects);
  return {
    layers: [...layers.values()],
    objects: chained,
    pointCount: chained.reduce(
      (sum, object) =>
        sum +
        object.points.length +
        (object.holes ?? []).reduce((count, hole) => count + hole.length, 0),
      0
    ),
  };
}
