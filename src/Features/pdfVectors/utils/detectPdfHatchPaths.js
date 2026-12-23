// Finds the hatch lines among the vector paths of a PDF page
// (extractPdfPageVectors). Pure (node-tested).
//
// A CAD export without layers draws a hatch as loose two-point strokes, with
// the colour and the width of the walls: nothing but geometry tells them
// apart. A hatch is read here as a FAMILY of parallel segments of the same
// colour and width, lying side by side at a regular small spacing:
//
// 1. every two-point stroke is a segment; a spatial grid gives, for each one,
//    the parallel segments lying beside it at less than MAX_SPACING;
// 2. two neighbours are linked when their distance is close to the smallest
//    distance either of them has to a neighbour (its own spacing): the line
//    of a wall running further away from a hatch is left out;
// 3. the linked segments standing on at least MIN_LEVELS distinct parallel
//    lines are a hatch, its spacing being the median distance between two
//    consecutive lines.
//
// Returns a Float32Array, one value per path: the spacing of the hatch the
// path belongs to, in page points, or 0. The caller filters on a maximal
// spacing (stair treads are regular parallel lines too, but far apart).
//
// Limits: a line of the drawing parallel to a hatch and standing at one
// spacing of it (the edge of the hatched zone, for a hatch parallel to the
// walls) is read as a line of the hatch; hatches made of curves or of
// crossed dashes are not read.

import { POINTS_PER_MM } from "./filterPdfVectorPaths.js";

// widest spacing read as a hatch
const MAX_SPACING = 5 * POINTS_PER_MM;
// below, two segments are on the same line
const MIN_SPACING = 0.05;
const MIN_LENGTH = 0.05;
const MIN_LEVELS = 5;
// a neighbour is linked up to this many times the own spacing of a segment
const SPACING_RATIO = 1.6;
// slack on distances: CAD exports snap coordinates on a device grid
const SNAP = 0.13;
const ANGLE_TOLERANCE = (0.5 * Math.PI) / 180;
// share of the segments of a multi-segment path that must be hatch lines
const PATH_SHARE = 0.8;

function getSegments(paths) {
  const segments = [];
  paths.forEach((path, pathIndex) => {
    if (!path.strokeColor || path.fillColor) return;
    // loose segments only: one two-point subpath each
    for (let r = 0; r < path.rings.length; r++)
      if (path.rings[r].length !== 4 || path.closed[r]) return;
    const key = `${path.strokeColor}|${path.lineWidth.toFixed(2)}`;
    for (const ring of path.rings) {
      const [x1, y1, x2, y2] = ring;
      const length = Math.hypot(x2 - x1, y2 - y1);
      if (length < MIN_LENGTH) continue;
      let angle = Math.atan2(y2 - y1, x2 - x1);
      if (angle < 0) angle += Math.PI;
      if (angle >= Math.PI) angle -= Math.PI;
      segments.push({
        pathIndex,
        key,
        x1,
        y1,
        length,
        angle,
        dx: (x2 - x1) / length,
        dy: (y2 - y1) / length,
        mx: (x1 + x2) / 2,
        my: (y1 + y2) / 2,
        nearest: Infinity,
        spacing: 0,
      });
    }
  });
  return segments;
}

// Distance between two parallel segments lying side by side, else -1.
function getSideDistance(a, b) {
  if (a.key !== b.key) return -1;
  const long = a.length >= b.length ? a : b;
  const short = long === a ? b : a;
  let gap = Math.abs(a.angle - b.angle);
  if (gap > Math.PI / 2) gap = Math.PI - gap;
  // the direction of a short snapped segment is rough
  if (gap > ANGLE_TOLERANCE + Math.atan2(SNAP, short.length)) return -1;
  const ux = short.mx - long.x1;
  const uy = short.my - long.y1;
  const distance = Math.abs(ux * long.dy - uy * long.dx);
  if (distance <= MIN_SPACING || distance > MAX_SPACING) return -1;
  // side by side: the lines of a hatch cut by a skew edge shift by less
  // than their spacing
  const along = ux * long.dx + uy * long.dy;
  const overlap =
    Math.min(along + short.length / 2, long.length) -
    Math.max(along - short.length / 2, 0);
  return overlap > -distance ? distance : -1;
}

// Pairs of neighbours: [i, j, distance, i, j, distance, …].
function getNeighbourPairs(segments) {
  const cellSize = MAX_SPACING;
  const cells = new Map();
  const cellsOf = segments.map((segment, index) => {
    const steps = Math.max(1, Math.ceil(segment.length / (cellSize / 2)));
    const own = [];
    let last = null;
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * segment.length;
      const cx = Math.floor((segment.x1 + segment.dx * t) / cellSize);
      const cy = Math.floor((segment.y1 + segment.dy * t) / cellSize);
      const cell = `${cx}:${cy}`;
      if (cell === last) continue;
      last = cell;
      own.push(cx, cy);
      let list = cells.get(cell);
      if (!list) cells.set(cell, (list = []));
      if (list[list.length - 1] !== index) list.push(index);
    }
    return own;
  });
  const pairs = [];
  const seenBy = new Int32Array(segments.length).fill(-1);
  segments.forEach((segment, i) => {
    const own = cellsOf[i];
    for (let c = 0; c < own.length; c += 2)
      for (let ox = -1; ox <= 1; ox++)
        for (let oy = -1; oy <= 1; oy++) {
          const list = cells.get(`${own[c] + ox}:${own[c + 1] + oy}`);
          if (!list) continue;
          for (const j of list) {
            if (j <= i || seenBy[j] === i) continue;
            seenBy[j] = i;
            const other = segments[j];
            const distance = getSideDistance(segment, other);
            if (distance < 0) continue;
            pairs.push(i, j, distance);
            if (distance < segment.nearest) segment.nearest = distance;
            if (distance < other.nearest) other.nearest = distance;
          }
        }
  });
  return pairs;
}

// Spacing of a family of linked segments, 0 when it is not a hatch.
function getFamilySpacing(segments, ids) {
  if (ids.length < MIN_LEVELS) return 0;
  let reference = segments[ids[0]];
  for (const id of ids)
    if (segments[id].length > reference.length) reference = segments[id];
  const offsets = ids
    .map((id) => {
      const segment = segments[id];
      return (
        (segment.mx - reference.x1) * reference.dy -
        (segment.my - reference.y1) * reference.dx
      );
    })
    .sort((a, b) => a - b);
  const gaps = [];
  let level = offsets[0];
  for (const offset of offsets) {
    if (offset - level <= MIN_SPACING) continue;
    gaps.push(offset - level);
    level = offset;
  }
  if (gaps.length + 1 < MIN_LEVELS) return 0;
  gaps.sort((a, b) => a - b);
  return gaps[gaps.length >> 1];
}

export default function detectPdfHatchPaths(paths) {
  const result = new Float32Array(paths?.length ?? 0);
  if (!paths?.length) return result;
  const segments = getSegments(paths);
  const pairs = getNeighbourPairs(segments);

  const parent = Int32Array.from(segments, (_segment, index) => index);
  const find = (index) => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  for (let p = 0; p < pairs.length; p += 3) {
    const i = pairs[p];
    const j = pairs[p + 1];
    const own = Math.min(segments[i].nearest, segments[j].nearest);
    if (pairs[p + 2] <= SPACING_RATIO * own + SNAP) parent[find(i)] = find(j);
  }
  const families = new Map();
  segments.forEach((_segment, index) => {
    const root = find(index);
    const ids = families.get(root);
    if (ids) ids.push(index);
    else families.set(root, [index]);
  });
  for (const ids of families.values()) {
    const spacing = getFamilySpacing(segments, ids);
    if (spacing > 0) for (const id of ids) segments[id].spacing = spacing;
  }

  // a path is a hatch when (nearly) all its segments are hatch lines
  const counts = new Uint32Array(paths.length);
  const hatchCounts = new Uint32Array(paths.length);
  for (const segment of segments) {
    counts[segment.pathIndex]++;
    if (segment.spacing > 0) {
      hatchCounts[segment.pathIndex]++;
      if (segment.spacing > result[segment.pathIndex])
        result[segment.pathIndex] = segment.spacing;
    }
  }
  for (let index = 0; index < paths.length; index++)
    if (hatchCounts[index] < PATH_SHARE * counts[index]) result[index] = 0;
  return result;
}
