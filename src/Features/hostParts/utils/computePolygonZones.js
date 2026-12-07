import partitionPolygonByInnerGraph from "../../geometry/utils/partitionPolygonByInnerGraph.js";
import { getInteriorPoint } from "../../heightCuts/utils/computeHeightFaces.js";

import { pointInRing, signedArea } from "./hostPartGeometry.js";

// Inner ZONES of a POLYGON: the faces delimited by its contour, its openings
// (cuts) and its inner lines — what the 2D brush pinches in « Partie » mode
// (see ../README.md).
//
// `model` = buildHostPartsModel(...) — any 2D frame (pixels for the hover,
// normalized db.points coordinates for the sync):
//   contour: [{id, x, y, type?}], cuts: [[{id, x, y, type?}]],
//   innerPoints: [{id, x, y}], lines: [{id, a, b}] (ids of the two ends).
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
// Returns [{ key, vertexIds, ring, holes, seed, area, valid }]:
//   ring / holes: [{id, x, y, type?}] rings of the model's vertices;
//   seed: a point strictly inside the zone; area: in units²;
//   valid: false when a vertex has no id (two lines crossing without a
//     shared point) — such a zone cannot be stored as shared point refs.
// A polygon the partition cannot split is ONE zone: its contour and cuts.
export default function computePolygonZones(model) {
  const contour = model?.contour ?? [];
  if (contour.length < 3) return [];
  const cuts = (model.cuts ?? []).filter((cut) => cut.length >= 3);

  const whole = () => [makeZone(contour, cuts)];

  const edges = (model.lines ?? []).map((line) => [line.a, line.b]);
  const cutVertices = [];
  for (const cut of cuts) {
    cut.forEach((p, i) => {
      cutVertices.push(p);
      edges.push([p.id, cut[(i + 1) % cut.length].id]);
    });
  }
  if (!edges.length) return whole();

  const partition = partitionPolygonByInnerGraph({
    contour,
    innerPoints: [...(model.innerPoints ?? []), ...cutVertices],
    edges,
  });
  if (!partition?.faces?.length) return whole();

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
    const zone = makeZone(
      outer,
      loops.filter((loop) => loop !== outer)
    );
    if (cuts.some((cut) => pointInRing(zone.seed, cut))) continue;
    zones.push(zone);
  }
  return zones.length ? zones : whole();
}

// Key of a set of vertex ids, whatever their order / starting point.
export function getZoneKey(vertexIds) {
  return [...new Set(vertexIds ?? [])].sort().join("|");
}

function makeZone(ring, holes) {
  const seed = getInteriorPoint(ring, holes);
  let area = Math.abs(signedArea(ring));
  for (const hole of holes) area -= Math.abs(signedArea(hole));
  const vertexIds = ring.map((p) => p.id);
  const valid =
    vertexIds.every((id) => id != null) &&
    holes.every((hole) => hole.every((p) => p.id != null));
  return {
    key: valid ? getZoneKey(vertexIds) : null,
    vertexIds,
    ring,
    holes,
    seed: { x: seed.x, y: seed.y },
    area: Math.max(0, area),
    valid,
  };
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
