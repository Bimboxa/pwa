import partitionPolygonByInnerGraph from "./partitionPolygonByInnerGraph.js";
import { getInteriorPoint } from "../../heightCuts/utils/computeHeightFaces.js";

// ZONES of a POLYGON: what its contour, its openings (cuts) and its inner
// lines delimit FOR THE USER. Single source of the zone geometry, shared by
// the host parts (hostParts/utils/computePolygonZones — the 2D brush) and
// the inner zones (innerLines/utils/computeInnerLineZones — selection and
// height of a zone).
//
//   contour: [{id, x, y, ...}] ; cuts: [[{id, x, y, ...}]] (every vertex
//   with an id) ; innerPoints: [{id, x, y, ...}] ;
//   edges: [[idA, idB]] — the lines, by the ids of their two ends.
//   Any 2D frame.
//
// The faces come from partitionPolygonByInnerGraph, fed with the openings as
// graph edges too: an inner line stops on an innerPoint lying on the edge of
// an opening, so the ring of the opening is what closes the zone. On top of
// its faces:
//   - faces only separated by an AUXILIARY edge of the partition (dangling
//     line tip, bridge to a floating group) are merged back: such an edge
//     delimits nothing;
//   - the faces that ARE an opening are dropped;
//   - an opening (or a closed group of lines) floating inside a zone becomes
//     a hole of that zone.
//
// Returns null when there is nothing to split on (no line, no opening) or
// when the partition fails, else [{ ring, holes, inside, seed }]:
//   ring / holes: rings of the partition's vertex objects (the input fields
//     are kept; a vertex made by two crossing lines has no id);
//   inside: vertices lying inside the zone, on none of its rings (tip of a
//     dangling line...);
//   seed: a point strictly inside the zone.
export default function partitionPolygonIntoZones({
  contour,
  cuts = [],
  innerPoints = [],
  edges = [],
} = {}) {
  if (!(contour?.length >= 3)) return null;
  const validCuts = (cuts || []).filter((cut) => cut?.length >= 3);

  const allEdges = [...(edges || [])];
  const cutVertices = [];
  for (const cut of validCuts) {
    cut.forEach((p, i) => {
      cutVertices.push(p);
      allEdges.push([p.id, cut[(i + 1) % cut.length].id]);
    });
  }
  if (!allEdges.length) return null;

  const partition = partitionPolygonByInnerGraph({
    contour,
    innerPoints: [...(innerPoints || []), ...cutVertices],
    edges: allEdges,
  });
  if (!partition?.faces?.length) return null;

  // --- real (non auxiliary) edges of the graph

  const indexOf = new Map();
  const idx = (v) => {
    let i = indexOf.get(v);
    if (i === undefined) {
      i = indexOf.size;
      indexOf.set(v, i);
    }
    return i;
  };
  const pairKey = (a, b) => {
    const i = idx(a);
    const j = idx(b);
    return i < j ? `${i}_${j}` : `${j}_${i}`;
  };
  const halfKey = (a, b) => `${idx(a)}>${idx(b)}`;

  const realEdges = new Set();
  const ring = partition.augContour;
  ring.forEach((a, i) =>
    realEdges.add(pairKey(a, ring[(i + 1) % ring.length]))
  );
  for (const [a, b] of partition.featureSegments) realEdges.add(pairKey(a, b));

  // --- merge the faces sharing an auxiliary edge

  const faces = partition.faces;
  const faceOfHalf = new Map();
  faces.forEach((cycle, f) => {
    cycle.forEach((u, i) => {
      faceOfHalf.set(halfKey(u, cycle[(i + 1) % cycle.length]), f);
    });
  });
  const parent = faces.map((_, f) => f);
  const find = (f) => {
    while (parent[f] !== f) f = parent[f];
    return f;
  };
  faces.forEach((cycle, f) => {
    cycle.forEach((u, i) => {
      const v = cycle[(i + 1) % cycle.length];
      if (realEdges.has(pairKey(u, v))) return;
      const other = faceOfHalf.get(halfKey(v, u));
      if (other !== undefined) parent[find(f)] = find(other);
    });
  });
  const groups = new Map();
  faces.forEach((cycle, f) => {
    const root = find(f);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(cycle);
  });

  // --- boundary loops of every group

  const zones = [];
  for (const cycles of groups.values()) {
    const halves = [];
    const present = new Set();
    for (const cycle of cycles) {
      cycle.forEach((u, i) => {
        const v = cycle[(i + 1) % cycle.length];
        halves.push([u, v]);
        present.add(halfKey(u, v));
      });
    }
    // An edge walked both ways inside the group delimits nothing: auxiliary
    // edge, bridge, or a real line dangling inside the zone.
    const boundary = halves.filter(([u, v]) => !present.has(halfKey(v, u)));
    const loops = chainLoops(boundary, halfKey);
    if (!loops.length) continue;

    let outer = loops[0];
    for (const loop of loops) {
      if (Math.abs(signedArea(loop)) > Math.abs(signedArea(outer)))
        outer = loop;
    }
    const holes = loops.filter((loop) => loop !== outer);
    const seed = getInteriorPoint(outer, holes);
    if (validCuts.some((cut) => pointInRing(seed, cut))) continue;

    const onRings = new Set(loops.flat());
    const inside = [...new Set(halves.flat())].filter((v) => !onRings.has(v));
    zones.push({ ring: outer, holes, inside, seed: { x: seed.x, y: seed.y } });
  }
  return zones;
}

export function signedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

// Chains directed half-edges [u, v] into closed loops. At a vertex shared by
// several loops the walk takes the first edge clockwise from the one it came
// by — the rule of the face walk of the partition.
function chainLoops(halves, halfKey) {
  const out = new Map();
  for (const half of halves) {
    if (!out.has(half[0])) out.set(half[0], []);
    out.get(half[0]).push(half);
  }
  const used = new Set();
  const loops = [];
  for (const start of halves) {
    if (used.has(halfKey(start[0], start[1]))) continue;
    const loop = [];
    let current = start;
    let closed = false;
    for (let guard = 0; guard <= halves.length; guard++) {
      const [u, v] = current;
      used.add(halfKey(u, v));
      loop.push(u);
      const angleIn = Math.atan2(u.y - v.y, u.x - v.x);
      let next = null;
      let bestTurn = Infinity;
      for (const half of out.get(v) ?? []) {
        const w = half[1];
        let turn = angleIn - Math.atan2(w.y - v.y, w.x - v.x);
        if (turn <= 1e-12) turn += 2 * Math.PI;
        if (turn < bestTurn) {
          bestTurn = turn;
          next = half;
        }
      }
      if (next === start) {
        closed = true;
        break;
      }
      if (!next || used.has(halfKey(next[0], next[1]))) break;
      current = next;
    }
    if (closed && loop.length >= 3) loops.push(loop);
  }
  return loops;
}
