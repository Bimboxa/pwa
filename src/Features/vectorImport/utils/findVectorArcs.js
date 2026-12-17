// First pass of « Ligne auto » (utils/detectAutoLines.js) — pure geometry.
//
// A vector file draws a curve as a run of short straight segments. This pass
// chains the segments that follow each other and reads the circular arcs out
// of each chain with the code of the « Détecter les arcs » command
// (geometry/utils/fitArcSplineThroughPolyline.js). The segments of an arc
// leave the straight segments: they would otherwise be read, chord by chord,
// as short straight walls. Only finely and evenly chorded runs are arcs
// (isChordedCurve): a few wall lines with small turns stay straight lines.
//
// `flat`: [ax, ay, bx, by, …] in pixels. With `rect` ({ x, y, width,
// height }), only the segments crossing it are read.
//
// Returns { arcs, segments }:
//   - arcs: [{ cx, cy, r, a0, span }] — the arc runs counter-clockwise (in
//     the atan2 sense) from angle a0 over `span` radians;
//   - segments: the flat array of the segments that belong to no arc.
//
// No alias imports: unit tested with `node --test`.

import fitArcSplineThroughPolyline from "../../geometry/utils/fitArcSplineThroughPolyline.js";
import fitCircleArcThroughPoints from "../../geometry/utils/fitCircleArcThroughPoints.js";
import {
  makeInRect,
  makeSegmentCrossesRect,
} from "../../annotations/utils/segmentCrossesRect.js";

// Two segments follow each other when they share an end (within 0.02 px)…
const NODE_GRID = 50;
// …and turn by less than 40°: a sharper turn is a corner, never a curve.
const MAX_TURN_COS = Math.cos((40 * Math.PI) / 180);
// The arc fit grows a window point by point: long chains are read by blocks.
const MAX_CHAIN_POINTS = 300;

// A curve of a vector file is chorded FINELY and EVENLY. A few wall lines
// following each other with small turns (a long wall, a short chamfer, the
// next wall) also lie on one circle within the tolerance — but with a few
// long, uneven chords. An arc is only read from a run of at least
// MIN_ARC_CHORDS chords, each one spanning at most MAX_CHORD_SPAN of the
// circle (unless its sagitta is within the tolerance: small coarse curves)
// and none longer than MAX_CHORD_RATIO times the median chord.
const MIN_ARC_CHORDS = 5;
const MAX_CHORD_SPAN = (12 * Math.PI) / 180;
const MAX_CHORD_RATIO = 4;

function isChordedCurve(chords, r, tol) {
  if (chords.length < MIN_ARC_CHORDS || !(r > 0)) return false;
  const sorted = [...chords].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  for (const chord of chords) {
    if (chord > MAX_CHORD_RATIO * median) return false;
    const half = Math.min(1, chord / (2 * r));
    const span = 2 * Math.asin(half);
    const sagitta = r * (1 - Math.sqrt(1 - half * half));
    if (span > MAX_CHORD_SPAN && sagitta > tol) return false;
  }
  return true;
}

const nodeKey = (x, y) =>
  `${Math.round(x * NODE_GRID)}:${Math.round(y * NODE_GRID)}`;

export default function findVectorArcs(flat, { tol = 0.75, rect = null } = {}) {
  const crossesRect = rect ? makeSegmentCrossesRect(rect) : null;
  const inRect = rect ? makeInRect(rect) : null;

  // segments, and the segments meeting at each node
  const segs = [];
  const nodes = new Map();
  const addNode = (key, index) => {
    const list = nodes.get(key);
    if (list) list.push(index);
    else nodes.set(key, [index]);
  };
  for (let i = 0; i + 3 < (flat?.length ?? 0); i += 4) {
    const a = { x: flat[i], y: flat[i + 1] };
    const b = { x: flat[i + 2], y: flat[i + 3] };
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(len > 1e-6)) continue;
    if (rect && !inRect(a) && !inRect(b) && !crossesRect(a, b)) continue;
    const seg = { a, b, len, ka: nodeKey(a.x, a.y), kb: nodeKey(b.x, b.y) };
    if (seg.ka === seg.kb) continue;
    addNode(seg.ka, segs.length);
    addNode(seg.kb, segs.length);
    segs.push(seg);
  }

  // Next segment of a chain past the node `key`, reached along (dx, dy):
  // the only other segment of the node, when it does not turn sharply.
  const visited = new Uint8Array(segs.length);
  const getNext = (key, from, dx, dy) => {
    const list = nodes.get(key);
    if (list.length !== 2) return null;
    const index = list[0] === from ? list[1] : list[0];
    if (index === from || visited[index]) return null;
    const seg = segs[index];
    const forward = seg.ka === key;
    const sx = ((forward ? 1 : -1) * (seg.b.x - seg.a.x)) / seg.len;
    const sy = ((forward ? 1 : -1) * (seg.b.y - seg.a.y)) / seg.len;
    if (dx * sx + dy * sy < MAX_TURN_COS) return null;
    return { index, forward, sx, sy };
  };
  // Walks from one end of segment `start`: the points and segments met.
  const walk = (start, fromB) => {
    const first = segs[start];
    const points = [];
    const indexes = [];
    let from = start;
    let key = fromB ? first.kb : first.ka;
    let dx = ((fromB ? 1 : -1) * (first.b.x - first.a.x)) / first.len;
    let dy = ((fromB ? 1 : -1) * (first.b.y - first.a.y)) / first.len;
    for (;;) {
      const next = getNext(key, from, dx, dy);
      if (!next) break;
      visited[next.index] = 1;
      const seg = segs[next.index];
      points.push(next.forward ? seg.b : seg.a);
      indexes.push(next.index);
      from = next.index;
      key = next.forward ? seg.kb : seg.ka;
      dx = next.sx;
      dy = next.sy;
    }
    return { points, indexes };
  };

  const arcs = [];
  const inArc = new Uint8Array(segs.length);

  // Arcs of one chain: `points` are its vertices, `indexes[k]` the segment
  // from vertex k to vertex k + 1.
  const readChain = (points, indexes) => {
    const fit = fitArcSplineThroughPolyline(points, { tol });
    const chain = fit?.chainPoints;
    if (!chain) return;
    const isVertex = (p, v) =>
      v < points.length && p.x === points[v].x && p.y === points[v].y;
    let vertex = 0;
    let i = 0;
    while (i < chain.length - 1) {
      if (chain[i + 1].type !== "circle") {
        // straight step to the next vertex
        i += 1;
        vertex += 1;
        continue;
      }
      // An arc: its last point is the next chain point lying on a vertex
      // (an arc wider than 180° carries inner points that are not vertices).
      let end = -1;
      let j = i + 2;
      for (; j < chain.length; j += 2) {
        for (let v = vertex + 1; v < points.length; v++)
          if (isVertex(chain[j], v)) {
            end = v;
            break;
          }
        if (end >= 0) break;
      }
      if (end < 0) return;
      const circle = fitCircleArcThroughPoints(points.slice(vertex, end + 1));
      const chords = [];
      for (let k = vertex; k < end; k++) chords.push(segs[indexes[k]].len);
      if (circle && isChordedCurve(chords, circle.r, tol)) {
        const startPoint = circle.chainPoints[0];
        arcs.push({
          cx: circle.center.x,
          cy: circle.center.y,
          r: circle.r,
          a0: Math.atan2(
            startPoint.y - circle.center.y,
            startPoint.x - circle.center.x
          ),
          span: circle.span,
        });
        for (let k = vertex; k < end; k++) inArc[indexes[k]] = 1;
      }
      vertex = end;
      i = j;
    }
  };

  // A closed chain whose vertices all lie on one circle is a full circle.
  const readCircle = (points, indexes) => {
    const first = points[0];
    const last = points[points.length - 1];
    if (
      points.length < 9 ||
      nodeKey(first.x, first.y) !== nodeKey(last.x, last.y)
    )
      return false;
    let cx = 0;
    let cy = 0;
    for (let k = 0; k < points.length - 1; k++) {
      cx += points[k].x;
      cy += points[k].y;
    }
    cx /= points.length - 1;
    cy /= points.length - 1;
    const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
    const r = radii.reduce((sum, value) => sum + value, 0) / radii.length;
    if (radii.some((value) => Math.abs(value - r) > tol)) return false;
    // Evenly chorded: the mean of the vertices is the centre only then.
    const chord = segs[indexes[0]].len;
    if (indexes.some((index) => Math.abs(segs[index].len - chord) > tol))
      return false;
    arcs.push({ cx, cy, r, a0: 0, span: Math.PI * 2 });
    for (const index of indexes) inArc[index] = 1;
    return true;
  };

  for (let start = 0; start < segs.length; start++) {
    if (visited[start]) continue;
    visited[start] = 1;
    const seg = segs[start];
    const after = walk(start, true);
    const before = walk(start, false);
    const points = [...before.points.reverse(), seg.a, seg.b, ...after.points];
    const indexes = [...before.indexes.reverse(), start, ...after.indexes];
    if (points.length < 4) continue;
    if (readCircle(points, indexes)) continue;
    for (let from = 0; from < points.length - 1; from += MAX_CHAIN_POINTS) {
      const to = Math.min(points.length, from + MAX_CHAIN_POINTS + 1);
      if (to - from >= 4)
        readChain(points.slice(from, to), indexes.slice(from, to - 1));
    }
  }

  const segments = [];
  segs.forEach((seg, index) => {
    if (!inArc[index]) segments.push(seg.a.x, seg.a.y, seg.b.x, seg.b.y);
  });
  return { arcs, segments };
}
