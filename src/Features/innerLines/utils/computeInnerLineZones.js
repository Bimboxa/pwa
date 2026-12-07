import polygonClipping from "polygon-clipping";

import partitionPolygonByInnerGraph from "../../geometry/utils/partitionPolygonByInnerGraph.js";
import {
  adaptiveArcSamples,
  expandArcsInPath,
  expandRingWithOffsets,
} from "../../geometry/utils/arcSampling.js";
import { getInteriorPoint } from "../../heightCuts/utils/computeHeightFaces.js";

import { getValidInnerLines } from "./getInnerLineEdges.js";

// Side of a prism the block delta of a zone applies to (a flat surface has
// one sheet only: the delta moves it whatever the side).
export const INNER_ZONE_SIDE_TOP = "TOP";
export const INNER_ZONE_SIDE_BOTTOM = "BOTTOM";

// Zones of a POLYGON delimited by its inner lines: what the user sees as the
// "inner zones" of the surface (hover / selection in the 2D editor, height of
// a zone).
//
// The faces of partitionPolygonByInnerGraph are MESH faces: the partition adds
// auxiliary edges (dangling tips, bridge of a floating group of lines) that
// split a zone in two or walk a bridge twice. Here the faces sharing such an
// edge are merged back, so a closed loop of lines in the middle of a slab
// gives two zones: the loop, and the rest of the slab with the loop as a hole.
//
// Only the lines DRAWN by the user delimit zones: the automatic fold lines
// (`isAuto`) are rebuilt after every height change and would re-split the
// zone that was just edited.
//
// contour: resolved ring [{id, x, y, type?, offsetTop?, offsetBottom?}] ;
// innerPoints: [{id, x, y, ...}] ; innerLines: annotation.innerLines ;
// holes: [[{x, y, type?}]] — the openings (cuts), subtracted from the zones ;
// faceEntries: [{ id, seed: {x, y}, delta, side }] — block delta of the zone
//   holding the seed (annotation.innerLineFaces, resolved).
//
// Returns [] when the lines delimit fewer than two zones (nothing to pick),
// else one entry per zone, in the input units:
//   { key, points, holes,      // the zone WITHOUT the openings (rings)
//     polygons: [{ points, holes }], // what is left once the openings are cut
//     cornerIds,               // ids of the contour / inner points on its rings
//     arcPointIds,             // arc control points of its contour arcs
//     interiorIds,             // inner points strictly inside (dangling tips…)
//     labelPoint, area, delta, side, faceEntryId }
//
// Key: `F:{entryId}` when the zone holds a seed, else `Z:{hash of its sorted
// corner ids}` — never an index, so it survives moves and height changes.
export default function computeInnerLineZones({
  contour,
  innerPoints = [],
  innerLines = [],
  holes = [],
  faceEntries = [],
} = {}) {
  const hasXY = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  const rawContour = (contour || []).filter(hasXY);
  const rawInner = (innerPoints || []).filter(hasXY);
  if (rawContour.length < 3) return [];

  const edges = getValidInnerLines({
    points: rawContour,
    innerPoints: rawInner,
    innerLines,
  })
    .filter((line) => !line.isAuto)
    .map((line) => [line.points[0].pointId, line.points[1].pointId]);
  if (edges.length === 0) return [];

  const ring = expandRingWithOffsets(rawContour, adaptiveArcSamples, true);
  const part = partitionPolygonByInnerGraph({
    contour: ring,
    innerPoints: rawInner,
    edges,
  });
  if (!part) return [];

  // --- 1. Merge the faces sharing an auxiliary edge.

  const indexOfVert = new Map();
  const idx = (v) => {
    let i = indexOfVert.get(v);
    if (i === undefined) {
      i = indexOfVert.size;
      indexOfVert.set(v, i);
    }
    return i;
  };
  const halfKey = (u, v) => `${idx(u)}>${idx(v)}`;
  const faceOfHalf = new Map();
  part.faces.forEach((cycle, f) => {
    cycle.forEach((u, k) => {
      faceOfHalf.set(halfKey(u, cycle[(k + 1) % cycle.length]), f);
    });
  });

  const parent = part.faces.map((_, f) => f);
  const find = (f) => {
    while (parent[f] !== f) f = parent[f];
    return f;
  };
  for (const [a, b] of part.auxSegments || []) {
    const f1 = faceOfHalf.get(halfKey(a, b));
    const f2 = faceOfHalf.get(halfKey(b, a));
    if (f1 !== undefined && f2 !== undefined) parent[find(f1)] = find(f2);
  }

  const groups = new Map(); // root -> { boundary: [[u, v]], inside: Set }
  part.faces.forEach((cycle, f) => {
    const root = find(f);
    if (!groups.has(root)) {
      groups.set(root, { boundary: [], inside: new Set() });
    }
    const group = groups.get(root);
    cycle.forEach((u, k) => {
      const v = cycle[(k + 1) % cycle.length];
      const twin = faceOfHalf.get(halfKey(v, u));
      // Same zone on both sides (auxiliary edge, bridge, dangling line): not
      // a border of the zone.
      if (twin !== undefined && find(twin) === root) {
        group.inside.add(u);
        group.inside.add(v);
      } else {
        group.boundary.push([u, v]);
      }
    });
  });
  if (groups.size < 2) return [];

  // --- 2. Rings of each zone.

  const zones = [];
  for (const group of groups.values()) {
    const loops = chainLoops(group.boundary);
    if (!loops) return [];
    const withArea = loops
      .map((loop) => ({ loop, area: signedArea(loop) }))
      .filter((l) => Math.abs(l.area) > 1e-9);
    if (withArea.length === 0) continue;
    withArea.sort((l1, l2) => Math.abs(l2.area) - Math.abs(l1.area));
    const orient = (entry, positive) =>
      entry.area > 0 === positive ? entry.loop : [...entry.loop].reverse();
    const outer = orient(withArea[0], true);
    const zoneHoles = withArea.slice(1).map((entry) => orient(entry, false));

    const onRings = new Set([outer, ...zoneHoles].flat());
    const cornerIds = uniqueIds(onRings);
    const interiorIds = uniqueIds(
      [...group.inside].filter((v) => !onRings.has(v))
    ).filter((id) => !cornerIds.includes(id));

    zones.push({ outer, zoneHoles, cornerIds, interiorIds });
  }
  if (zones.length < 2) return [];

  // Inner points outside the graph (no line): they belong to the zone they
  // sit in.
  const claimed = new Set(
    zones.flatMap((zone) => [...zone.cornerIds, ...zone.interiorIds])
  );
  for (const p of rawInner) {
    if (p.id == null || claimed.has(p.id)) continue;
    const zone = zones.find((z) => isInsideZone(p, z.outer, z.zoneHoles));
    if (zone) zone.interiorIds.push(p.id);
  }

  // --- 3. Openings, keys, deltas.

  const cutRings = (holes || [])
    .map((hole) => expandArcsInPath((hole || []).filter(hasXY), 6, true))
    .filter((hole) => hole.length >= 3)
    .map((hole) => [closeRing(hole.map((p) => [p.x, p.y]))]);

  const arcPoints = rawContour.filter((p) => p.type === "circle" && p.id);
  // The seed is read on the entry's point first: it follows the drag
  // previews, `seed` is only its resolve-time copy.
  const seeds = (faceEntries || [])
    .map((entry) => ({
      ...entry,
      seed: hasXY(entry?.points?.[0]) ? entry.points[0] : entry?.seed,
    }))
    .filter((entry) => hasXY(entry.seed));
  const usedEntryIds = new Set();
  const keyCounts = new Map();

  const out = [];
  for (const zone of zones) {
    const toXY = (p) => ({ x: p.x, y: p.y });
    const points = zone.outer.map(toXY);
    const zoneHoles = zone.zoneHoles.map((hole) => hole.map(toXY));

    const polygons = subtractCuts(points, zoneHoles, cutRings);
    if (polygons.length === 0) continue; // fully inside an opening

    const seed = seeds.find(
      (entry) =>
        !usedEntryIds.has(entry.id) &&
        isInsideZone(entry.seed, points, zoneHoles)
    );
    let baseKey = getInnerZoneBaseKey(zone.cornerIds);
    let delta = 0;
    let side = INNER_ZONE_SIDE_TOP;
    if (seed) {
      usedEntryIds.add(seed.id);
      baseKey = `F:${seed.id}`;
      delta = toNumber(seed.delta);
      side = seed.side ?? INNER_ZONE_SIDE_TOP;
    }
    const count = keyCounts.get(baseKey) ?? 0;
    keyCounts.set(baseKey, count + 1);

    let area = 0;
    let largest = null;
    for (const polygon of polygons) {
      let a = Math.abs(signedArea(polygon.points));
      for (const hole of polygon.holes) a -= Math.abs(signedArea(hole));
      a = Math.max(0, a);
      area += a;
      if (!largest || a > largest.area) largest = { polygon, area: a };
    }

    // The control point of an arc sits ON the expanded ring.
    const arcPointIds = arcPoints
      .filter((p) =>
        zone.outer.some((v) => Math.hypot(v.x - p.x, v.y - p.y) < 1e-9)
      )
      .map((p) => p.id);

    out.push({
      key: count ? `${baseKey}:${count}` : baseKey,
      points,
      holes: zoneHoles,
      polygons,
      cornerIds: zone.cornerIds,
      arcPointIds,
      interiorIds: zone.interiorIds,
      labelPoint: getInteriorPoint(
        largest.polygon.points,
        largest.polygon.holes
      ),
      area,
      delta,
      side,
      faceEntryId: seed?.id ?? null,
    });
  }
  return out.length >= 2 ? out : [];
}

// Key of a zone without a seed entry (before the `:n` suffix of a collision).
export function getInnerZoneBaseKey(cornerIds) {
  return `Z:${hashIds(cornerIds || [])}`;
}

// The zone (rings in the units of `point`) holding a point, else null.
export function findInnerLineZoneAt(zones, point) {
  return (
    (zones || []).find((zone) =>
      isInsideZone(point, zone.points, zone.holes)
    ) ?? null
  );
}

// --- helpers

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function signedArea(loop) {
  let area = 0;
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % loop.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function pointInRing(p, loop) {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i];
    const b = loop[j];
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function isInsideZone(p, outer, holes) {
  if (!pointInRing(p, outer)) return false;
  return !(holes || []).some((hole) => pointInRing(p, hole));
}

function uniqueIds(vertices) {
  const ids = new Set();
  for (const v of vertices) if (v?.id != null) ids.add(v.id);
  return [...ids];
}

// Short stable key of a set of ids (cyrb53).
function hashIds(ids) {
  const str = [...ids].sort().join("+");
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Directed border edges [[u, v]] -> closed loops of vertices. At a vertex
// with several ways out (a hole touching the border of the zone), the walk
// takes the first edge clockwise from the one it came by — the face walk of
// the partition. Null when the edges do not close.
function chainLoops(edges) {
  const outgoing = new Map();
  for (const edge of edges) {
    if (!outgoing.has(edge[0])) outgoing.set(edge[0], []);
    outgoing.get(edge[0]).push(edge);
  }
  const used = new Set();
  const loops = [];
  for (const start of edges) {
    if (used.has(start)) continue;
    const loop = [];
    let edge = start;
    for (let guard = 0; ; guard++) {
      if (guard > edges.length + 1) return null;
      used.add(edge);
      loop.push(edge[0]);
      const [u, v] = edge;
      const candidates = (outgoing.get(v) || []).filter(
        (e) => e === start || !used.has(e)
      );
      if (candidates.length === 0) return null;
      const back = Math.atan2(u.y - v.y, u.x - v.x);
      let next = null;
      let best = Infinity;
      for (const candidate of candidates) {
        const w = candidate[1];
        let turn = back - Math.atan2(w.y - v.y, w.x - v.x);
        while (turn <= 0) turn += 2 * Math.PI;
        if (turn < best) {
          best = turn;
          next = candidate;
        }
      }
      if (next === start) break;
      edge = next;
    }
    loops.push(loop);
  }
  return loops;
}

function closeRing(ring) {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([...first]);
  return ring;
}

function openRing(ring) {
  const loop = ring.map(([x, y]) => ({ x, y }));
  if (loop.length > 1) {
    const first = loop[0];
    const last = loop[loop.length - 1];
    if (first.x === last.x && first.y === last.y) loop.pop();
  }
  return loop;
}

// The zone minus the openings: [{ points, holes }] (an opening can split a
// zone in several pieces, or leave nothing).
function subtractCuts(points, holes, cutRings) {
  if (cutRings.length === 0) return [{ points, holes }];
  const subject = [
    [points, ...holes].map((loop) => closeRing(loop.map((p) => [p.x, p.y]))),
  ];
  let result;
  try {
    result = polygonClipping.difference(subject, ...cutRings);
  } catch {
    return [{ points, holes }];
  }
  const polygons = [];
  for (const polygon of result || []) {
    const outer = openRing(polygon[0] || []);
    if (outer.length < 3 || Math.abs(signedArea(outer)) < 1e-9) continue;
    polygons.push({
      points: outer,
      holes: polygon
        .slice(1)
        .map(openRing)
        .filter((hole) => hole.length >= 3),
    });
  }
  return polygons;
}
