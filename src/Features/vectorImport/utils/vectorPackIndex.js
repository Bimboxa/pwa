import { FLAG_CLOSED, FLAG_POLYGON } from "./vectorPack.js";

// Spatial index of a vector pack (vectorPack.js): a uniform grid over the
// pack frame listing, per cell, the segments crossing it. It answers the
// pointer queries of the editors without any DOM node per vector:
//   - pickPackSegment: the segment under the cursor (brush on a line);
//   - pickPackPolygon: the filled surface under the cursor (brush on a face);
//   - getNearestPackSegments: the segments around the cursor (closed zones
//     of the hover detection);
//   - getPackSegmentsInRect: the segments of a zone (« Ligne auto »);
//   - getPackVerticesNearLine: the vertices along a line (axis alignment of
//     a drawing).
//
// A segment is named by the index of its first point: it runs to the next
// point of the ring, or back to the first one for the closing segment.

const MIN_CELLS = 16;
const MAX_CELLS = 512;
const SEGMENTS_PER_CELL = 2;
const NO_SEGMENT = 0xffffffff;

export function buildVectorPackIndex(pack) {
  const { coords, ringStart, objectRing, objectFlags } = pack;
  const { pointCount, ringCount, objectCount } = pack;

  const ringObject = new Uint32Array(ringCount);
  const objectBounds = new Float32Array(objectCount * 4);
  for (let o = 0; o < objectCount; o++) {
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++) ringObject[r] = o;
    // bounds of the contour (first ring)
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    const r0 = objectRing[o];
    for (let i = ringStart[r0]; i < ringStart[r0 + 1]; i++) {
      const x = coords[2 * i],
        y = coords[2 * i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    objectBounds.set([minX, minY, maxX, maxY], o * 4);
  }

  // End point of each segment (NO_SEGMENT: the point starts none).
  const pointRing = new Uint32Array(pointCount);
  const segmentEnd = new Uint32Array(pointCount).fill(NO_SEGMENT);
  let segmentCount = 0;
  for (let r = 0; r < ringCount; r++) {
    const start = ringStart[r],
      end = ringStart[r + 1];
    const closed =
      end - start >= 3 && Boolean(objectFlags[ringObject[r]] & FLAG_CLOSED);
    for (let i = start; i < end; i++) {
      pointRing[i] = r;
      if (i + 1 < end) segmentEnd[i] = i + 1;
      else if (closed) segmentEnd[i] = start;
      if (segmentEnd[i] !== NO_SEGMENT) segmentCount++;
    }
  }

  const width = Math.max(1, pack.size.width);
  const height = Math.max(1, pack.size.height);
  const cellsOnLongSide = Math.min(
    MAX_CELLS,
    Math.max(MIN_CELLS, Math.ceil(Math.sqrt(segmentCount / SEGMENTS_PER_CELL)))
  );
  const cellSize = Math.max(width, height) / cellsOnLongSide;
  const cols = Math.max(1, Math.ceil(width / cellSize));
  const rows = Math.max(1, Math.ceil(height / cellSize));
  const clampCol = (c) => (c < 0 ? 0 : c >= cols ? cols - 1 : c);
  const clampRow = (r) => (r < 0 ? 0 : r >= rows ? rows - 1 : r);

  // Cells crossed by a segment: per column, the rows of its y-interval.
  const forEachCell = (i, visit) => {
    const j = segmentEnd[i];
    let ax = coords[2 * i],
      ay = coords[2 * i + 1],
      bx = coords[2 * j],
      by = coords[2 * j + 1];
    if (ax > bx) [ax, ay, bx, by] = [bx, by, ax, ay];
    const c0 = clampCol(Math.floor(ax / cellSize));
    const c1 = clampCol(Math.floor(bx / cellSize));
    const dx = bx - ax;
    for (let c = c0; c <= c1; c++) {
      let y0 = ay,
        y1 = by;
      if (dx > 0) {
        const x0 = Math.max(ax, c * cellSize);
        const x1 = Math.min(bx, (c + 1) * cellSize);
        y0 = ay + ((x0 - ax) / dx) * (by - ay);
        y1 = ay + ((x1 - ax) / dx) * (by - ay);
      }
      const r0 = clampRow(Math.floor(Math.min(y0, y1) / cellSize));
      const r1 = clampRow(Math.floor(Math.max(y0, y1) / cellSize));
      for (let r = r0; r <= r1; r++) visit(r * cols + c);
    }
  };

  // Compressed rows: cellStart[cell] .. cellStart[cell + 1] in cellSegments.
  const cellStart = new Uint32Array(cols * rows + 1);
  for (let i = 0; i < pointCount; i++)
    if (segmentEnd[i] !== NO_SEGMENT)
      forEachCell(i, (cell) => cellStart[cell + 1]++);
  for (let cell = 0; cell < cols * rows; cell++)
    cellStart[cell + 1] += cellStart[cell];
  const cellSegments = new Uint32Array(cellStart[cols * rows]);
  const cursor = cellStart.slice(0, cols * rows);
  for (let i = 0; i < pointCount; i++)
    if (segmentEnd[i] !== NO_SEGMENT)
      forEachCell(i, (cell) => {
        cellSegments[cursor[cell]++] = i;
      });

  return {
    pack,
    cols,
    rows,
    cellSize,
    cellStart,
    cellSegments,
    segmentEnd,
    segmentCount,
    pointRing,
    ringObject,
    objectBounds,
    // dedupe of the segments seen by a query (a segment spans several cells)
    stamps: new Uint32Array(pointCount),
    stamp: 0,
  };
}

function nextStamp(index) {
  index.stamp++;
  if (index.stamp === 0xffffffff) {
    index.stamps.fill(0);
    index.stamp = 1;
  }
  return index.stamp;
}

function getSegmentDistance(coords, i, j, x, y) {
  const ax = coords[2 * i],
    ay = coords[2 * i + 1];
  const dx = coords[2 * j] - ax,
    dy = coords[2 * j + 1] - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2
    ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2))
    : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

const isHidden = (index, objectIndex, hiddenLayers) =>
  Boolean(hiddenLayers?.size) &&
  hiddenLayers.has(index.pack.objectLayer[objectIndex]);

// Segment nearest to `point` within `radius` (pixels of the pack frame):
// { objectIndex, ringIndex, segmentIndex, distance } — ring and segment
// counted inside the object, as getVectorBrushItems reads them — or null.
export function pickPackSegment(index, point, radius, hiddenLayers = null) {
  const { pack, cols, rows, cellSize, cellStart, cellSegments } = index;
  const { coords } = pack;
  const stamp = nextStamp(index);
  const c0 = Math.max(0, Math.floor((point.x - radius) / cellSize));
  const c1 = Math.min(cols - 1, Math.floor((point.x + radius) / cellSize));
  const r0 = Math.max(0, Math.floor((point.y - radius) / cellSize));
  const r1 = Math.min(rows - 1, Math.floor((point.y + radius) / cellSize));
  let best = -1,
    bestDistance = radius;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const cell = r * cols + c;
      for (let k = cellStart[cell]; k < cellStart[cell + 1]; k++) {
        const i = cellSegments[k];
        if (index.stamps[i] === stamp) continue;
        index.stamps[i] = stamp;
        if (isHidden(index, index.ringObject[index.pointRing[i]], hiddenLayers))
          continue;
        const distance = getSegmentDistance(
          coords,
          i,
          index.segmentEnd[i],
          point.x,
          point.y
        );
        // ties: the last drawn (topmost) wins
        if (
          distance < bestDistance ||
          (distance === bestDistance && i > best)
        ) {
          best = i;
          bestDistance = distance;
        }
      }
    }
  if (best < 0) return null;
  const ring = index.pointRing[best];
  const objectIndex = index.ringObject[ring];
  return {
    objectIndex,
    ringIndex: ring - pack.objectRing[objectIndex],
    segmentIndex: best - pack.ringStart[ring],
    distance: bestDistance,
  };
}

function isPointInRing(coords, start, end, x, y) {
  let inside = false;
  for (let i = start, j = end - 1; i < end; j = i++) {
    const xi = coords[2 * i],
      yi = coords[2 * i + 1];
    const xj = coords[2 * j],
      yj = coords[2 * j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      inside = !inside;
  }
  return inside;
}

// Topmost filled surface holding `point` (even-odd over its contour and its
// holes): its object index, or -1.
export function pickPackPolygon(index, point, hiddenLayers = null) {
  const { pack, objectBounds } = index;
  const { x, y } = point;
  for (let o = pack.objectCount - 1; o >= 0; o--) {
    if (!(pack.objectFlags[o] & FLAG_POLYGON)) continue;
    if (
      x < objectBounds[4 * o] ||
      y < objectBounds[4 * o + 1] ||
      x > objectBounds[4 * o + 2] ||
      y > objectBounds[4 * o + 3]
    )
      continue;
    if (isHidden(index, o, hiddenLayers)) continue;
    let inside = false;
    for (let r = pack.objectRing[o]; r < pack.objectRing[o + 1]; r++)
      if (
        isPointInRing(
          pack.coords,
          pack.ringStart[r],
          pack.ringStart[r + 1],
          x,
          y
        )
      )
        inside = !inside;
    if (inside) return o;
  }
  return -1;
}

// Vertex nearest to `point` within `radius` (pixels of the pack frame):
// { x, y, distance } or null — what a drawing snaps onto.
export function pickPackVertex(index, point, radius, hiddenLayers = null) {
  const { pack, cols, rows, cellSize, cellStart, cellSegments } = index;
  const { coords } = pack;
  const stamp = nextStamp(index);
  const c0 = Math.max(0, Math.floor((point.x - radius) / cellSize));
  const c1 = Math.min(cols - 1, Math.floor((point.x + radius) / cellSize));
  const r0 = Math.max(0, Math.floor((point.y - radius) / cellSize));
  const r1 = Math.min(rows - 1, Math.floor((point.y + radius) / cellSize));
  let best = -1,
    bestDistance = radius;
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const cell = r * cols + c;
      for (let k = cellStart[cell]; k < cellStart[cell + 1]; k++) {
        const i = cellSegments[k];
        if (index.stamps[i] === stamp) continue;
        index.stamps[i] = stamp;
        if (isHidden(index, index.ringObject[index.pointRing[i]], hiddenLayers))
          continue;
        // both ends of the segment
        for (const p of [i, index.segmentEnd[i]]) {
          const distance = Math.hypot(
            coords[2 * p] - point.x,
            coords[2 * p + 1] - point.y
          );
          if (distance <= bestDistance) {
            best = p;
            bestDistance = distance;
          }
        }
      }
    }
  return best < 0
    ? null
    : { x: coords[2 * best], y: coords[2 * best + 1], distance: bestDistance };
}

function getRingArea(coords, start, end) {
  let area = 0;
  for (let i = start, j = end - 1; i < end; j = i++)
    area +=
      coords[2 * j] * coords[2 * i + 1] - coords[2 * i] * coords[2 * j + 1];
  return Math.abs(area) / 2;
}

// Smallest closed shape holding `point`: a filled surface (even-odd over
// its contour and its holes) or a closed line — the outline of a room, of a
// hatched zone… Its object index, or -1. The lines lying inside the shape
// (hatching) do not matter.
export function pickPackEnclosingShape(index, point, hiddenLayers = null) {
  const { pack, objectBounds } = index;
  const { coords, ringStart, objectRing, objectFlags } = pack;
  const { x, y } = point;
  let best = -1;
  let bestArea = Infinity;
  for (let o = 0; o < pack.objectCount; o++) {
    if (!(objectFlags[o] & FLAG_CLOSED)) continue;
    if (
      x < objectBounds[4 * o] ||
      y < objectBounds[4 * o + 1] ||
      x > objectBounds[4 * o + 2] ||
      y > objectBounds[4 * o + 3]
    )
      continue;
    if (isHidden(index, o, hiddenLayers)) continue;
    let inside = false;
    for (let r = objectRing[o]; r < objectRing[o + 1]; r++)
      if (isPointInRing(coords, ringStart[r], ringStart[r + 1], x, y))
        inside = !inside;
    if (!inside) continue;
    const first = objectRing[o];
    const area = getRingArea(coords, ringStart[first], ringStart[first + 1]);
    // later objects are drawn on top: they win a tie
    if (area > 0 && area <= bestArea) {
      best = o;
      bestArea = area;
    }
  }
  return best;
}

// The segments around `point`, nearest cells first: at least `count` of them
// when the pack holds that many (the search stops one ring of cells after
// reaching `count`). Flat array [ax, ay, bx, by, …] in pixels of the pack
// frame.
export function getNearestPackSegments(
  index,
  point,
  count,
  hiddenLayers = null
) {
  const { pack, cols, rows, cellSize, cellStart, cellSegments } = index;
  const { coords } = pack;
  const stamp = nextStamp(index);
  const segments = [];
  const pc = Math.min(cols - 1, Math.max(0, Math.floor(point.x / cellSize)));
  const pr = Math.min(rows - 1, Math.max(0, Math.floor(point.y / cellSize)));
  const maxRing = Math.max(pc, cols - 1 - pc, pr, rows - 1 - pr);
  const visitCell = (c, r) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    const cell = r * cols + c;
    for (let k = cellStart[cell]; k < cellStart[cell + 1]; k++) {
      const i = cellSegments[k];
      if (index.stamps[i] === stamp) continue;
      index.stamps[i] = stamp;
      if (isHidden(index, index.ringObject[index.pointRing[i]], hiddenLayers))
        continue;
      const j = index.segmentEnd[i];
      segments.push(
        coords[2 * i],
        coords[2 * i + 1],
        coords[2 * j],
        coords[2 * j + 1]
      );
    }
  };
  let lastRing = maxRing;
  for (let ring = 0; ring <= lastRing; ring++) {
    if (ring === 0) visitCell(pc, pr);
    else {
      for (let c = pc - ring; c <= pc + ring; c++) {
        visitCell(c, pr - ring);
        visitCell(c, pr + ring);
      }
      for (let r = pr - ring + 1; r <= pr + ring - 1; r++) {
        visitCell(pc - ring, r);
        visitCell(pc + ring, r);
      }
    }
    if (lastRing === maxRing && segments.length / 4 >= count)
      lastRing = Math.min(maxRing, ring + 1);
  }
  return segments;
}

// The segments of the cells crossed by `rect` ({ x, y, width, height }, pixels
// of the pack frame) — every segment of the pack without `rect`. A superset
// of the segments crossing the rectangle: the caller filters exactly. Flat
// array [ax, ay, bx, by, …] in pixels of the pack frame.
export function getPackSegmentsInRect(index, rect = null, hiddenLayers = null) {
  const { pack, cols, rows, cellSize, cellStart, cellSegments } = index;
  const { coords } = pack;
  const segments = [];
  const push = (i) => {
    if (isHidden(index, index.ringObject[index.pointRing[i]], hiddenLayers))
      return;
    const j = index.segmentEnd[i];
    segments.push(
      coords[2 * i],
      coords[2 * i + 1],
      coords[2 * j],
      coords[2 * j + 1]
    );
  };
  if (!rect) {
    for (let i = 0; i < pack.pointCount; i++)
      if (index.segmentEnd[i] !== NO_SEGMENT) push(i);
    return segments;
  }
  const clamp = (v, max) => Math.min(max, Math.max(0, v));
  const c0 = clamp(Math.floor(rect.x / cellSize), cols - 1);
  const c1 = clamp(Math.floor((rect.x + rect.width) / cellSize), cols - 1);
  const r0 = clamp(Math.floor(rect.y / cellSize), rows - 1);
  const r1 = clamp(Math.floor((rect.y + rect.height) / cellSize), rows - 1);
  const stamp = nextStamp(index);
  for (let r = r0; r <= r1; r++)
    for (let c = c0; c <= c1; c++) {
      const cell = r * cols + c;
      for (let k = cellStart[cell]; k < cellStart[cell + 1]; k++) {
        const i = cellSegments[k];
        if (index.stamps[i] === stamp) continue;
        index.stamps[i] = stamp;
        push(i);
      }
    }
  return segments;
}

// The vertices within `halfWidth` of the segment a → b (pixels of the pack
// frame), as a flat array [x, y, …] — what a drawing aligns onto along a
// branch of its crosshair. Only the cells along the line are read: it walks
// the columns (or the rows, for a steep line) and reads the cells the band
// crosses in each one.
export function getPackVerticesNearLine(
  index,
  a,
  b,
  halfWidth,
  hiddenLayers = null
) {
  const { pack, cols, rows, cellSize, cellStart, cellSegments } = index;
  const { coords } = pack;
  const vertices = [];
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (!(length > 0) || !(halfWidth >= 0)) return vertices;

  const stamp = nextStamp(index);
  const visitPoint = (p) => {
    const x = coords[2 * p],
      y = coords[2 * p + 1];
    const along = ((x - a.x) * dx + (y - a.y) * dy) / length;
    if (along < -halfWidth || along > length + halfWidth) return;
    const across = Math.abs((x - a.x) * dy - (y - a.y) * dx) / length;
    if (across <= halfWidth) vertices.push(x, y);
  };
  const visitCell = (cell) => {
    for (let k = cellStart[cell]; k < cellStart[cell + 1]; k++) {
      const i = cellSegments[k];
      if (index.stamps[i] === stamp) continue;
      index.stamps[i] = stamp;
      if (isHidden(index, index.ringObject[index.pointRing[i]], hiddenLayers))
        continue;
      // A point starting a segment is read with that segment: the end is
      // only read here when it starts none (last point of an open ring).
      visitPoint(i);
      const j = index.segmentEnd[i];
      if (index.segmentEnd[j] === NO_SEGMENT) visitPoint(j);
    }
  };

  // Main axis m (the one the line runs along), cross axis n. The slope is
  // at most 1 on the main axis, so a band of `halfWidth` spans at most
  // halfWidth * √2 on the cross axis.
  const steep = Math.abs(dy) > Math.abs(dx);
  const [am, an, bm, bn] = steep ? [a.y, a.x, b.y, b.x] : [a.x, a.y, b.x, b.y];
  const mCells = steep ? rows : cols;
  const nCells = steep ? cols : rows;
  const margin = halfWidth * Math.SQRT2;
  const m0 = Math.min(am, bm) - halfWidth,
    m1 = Math.max(am, bm) + halfWidth;
  const slope = (bn - an) / (bm - am);
  const first = Math.max(0, Math.floor(m0 / cellSize));
  const last = Math.min(mCells - 1, Math.floor(m1 / cellSize));
  for (let m = first; m <= last; m++) {
    const n0 = an + (Math.max(m0, m * cellSize) - am) * slope;
    const n1 = an + (Math.min(m1, (m + 1) * cellSize) - am) * slope;
    const nFirst = Math.max(
      0,
      Math.floor((Math.min(n0, n1) - margin) / cellSize)
    );
    const nLast = Math.min(
      nCells - 1,
      Math.floor((Math.max(n0, n1) + margin) / cellSize)
    );
    for (let n = nFirst; n <= nLast; n++)
      visitCell(steep ? n * cols + m : m * cols + n);
  }
  return vertices;
}
