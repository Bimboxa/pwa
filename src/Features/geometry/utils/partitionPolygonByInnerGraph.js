import { Vector2, ShapeUtils } from "three";

// Partition a polygon by its INNER LINES (annotation.innerLines): segments
// joining contour vertices and / or interior vertices (innerPoints), e.g. the
// ridge + hips of a hip roof. Every line becomes a REAL shared mesh edge, so
// the top surface is made of faces folding exactly on the lines.
//
// Unlike partitionPolygonByChords (chords must run contour → contour), this is
// a planar-graph face extraction: the contour edges and the inner lines form
// a graph, its bounded faces are walked by half-edges and triangulated one by
// one. Vertex OBJECTS are shared between faces, so the folds are watertight.
//
// Inputs (2D units of the caller — basemap-local for 3D, pixels for qties):
//   - contour: outer ring [{id, x, y, offsetBottom?, offsetTop?}, ...]
//   - innerPoints: interior vertices [{id, x, y, offsetBottom?, offsetTop?}]
//   - edges: [[idA, idB], ...] — ids of contour vertices or innerPoints
//
// Holes are NOT part of the graph: the caller punches them afterwards
// (carveHolesInTopMesh), like the iso-chord partition does.
//
// Robustness rules:
//   - an edge leaving the contour (or with an unknown endpoint) is dropped;
//   - an edge passing over a vertex is split there; two crossing edges are
//     split at a synthetic vertex (offsets averaged from both edges);
//   - a dangling tip (interior vertex of degree 1) would be collapsed by the
//     ear clipping: an AUXILIARY edge links it to the nearest visible vertex
//     (not a feature edge, never drawn). Same for a floating group of lines.
//
// Returns { augContour, augHoles: [], extraPoints, tris, featureSegments,
// auxSegments, faces, usedInnerIds } or null when nothing applies (no usable edge, inconsistent
// faces...). `tris` index over [augContour, ...extraPoints] — the flatPts
// layout of triangulateAnnotationGeometry. `featureSegments` are the inner
// lines as [vertexA, vertexB] pairs of the output vertex objects (after the
// splits). `usedInnerIds` are the innerPoints that became mesh vertices (the
// caller keeps the other ones as Steiner points).
export default function partitionPolygonByInnerGraph({
  contour,
  innerPoints = [],
  edges = [],
}) {
  if (!Array.isArray(contour) || contour.length < 3) return null;
  if (!Array.isArray(edges) || edges.length === 0) return null;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of contour) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return null;
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const diag = Math.hypot(maxX - minX, maxY - minY);
  if (!Number.isFinite(diag) || diag < 1e-9) return null;
  const TOL_ON = diag * 1e-6; // vertex lying on a segment / welded vertices
  const AREA_EPS = diag * diag * 1e-10;

  // Copies: the input rings are never mutated.
  const ring = contour.map((p) => ({ ...p }));
  const n = ring.length;
  const outerArea = signedArea(ring);
  if (Math.abs(outerArea) < AREA_EPS) return null;

  // --- 1. Vertices ---------------------------------------------------------

  const verts = [...ring];
  const indexOfVert = new Map(ring.map((v, i) => [v, i]));
  const addVert = (v) => {
    indexOfVert.set(v, verts.length);
    verts.push(v);
    return v;
  };
  const byId = new Map();
  for (const v of ring) {
    if (v.id != null && !byId.has(v.id)) byId.set(v.id, v);
  }

  const contourEdges = ring.map((a, i) => [a, ring[(i + 1) % n]]);
  const innerIdOfVert = new Map();
  for (const p of innerPoints || []) {
    if (p?.id == null || byId.has(p.id)) continue;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    // Welded onto a contour vertex sitting at the same place.
    const welded = ring.find((v) => Math.hypot(v.x - p.x, v.y - p.y) <= TOL_ON);
    if (welded) {
      byId.set(p.id, welded);
      continue;
    }
    // On a contour edge (not a vertex) or outside: unusable as a graph node.
    if (!pointInRing(p, ring)) continue;
    if (contourEdges.some(([a, b]) => paramOnSegment(p, a, b, TOL_ON) !== null))
      continue;
    const v = addVert({
      ...p,
      offsetBottom: p.offsetBottom ?? 0,
      offsetTop: p.offsetTop ?? 0,
    });
    byId.set(p.id, v);
    innerIdOfVert.set(v, p.id);
  }

  // --- 2. Planar set of segments --------------------------------------------

  const edgeKey = (a, b) => {
    const i = indexOfVert.get(a);
    const j = indexOfVert.get(b);
    return i < j ? `${i}_${j}` : `${j}_${i}`;
  };
  const keys = new Set(contourEdges.map(([a, b]) => edgeKey(a, b)));
  let segs = []; // accepted inner segments { a, b, aux }

  // True when [a, b] can join the graph as is: stays inside the contour and
  // meets no other edge / vertex away from its ends.
  const isFreeSegment = (a, b) => {
    for (const v of verts) {
      if (v === a || v === b) continue;
      if (paramOnSegment(v, a, b, TOL_ON) !== null) return false;
    }
    for (const [c, d] of contourEdges) {
      if (properIntersection(a, b, c, d, AREA_EPS)) return false;
    }
    for (const s of segs) {
      if (properIntersection(a, b, s.a, s.b, AREA_EPS)) return false;
    }
    return pointInRing({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ring);
  };

  const queue = [];
  for (const edge of edges) {
    const a = byId.get(edge?.[0]);
    const b = byId.get(edge?.[1]);
    if (a && b && a !== b) queue.push([a, b]);
  }
  let guard = 0;
  while (queue.length > 0) {
    if (++guard > 20000) return null;
    const [a, b] = queue.shift();
    if (a === b || keys.has(edgeKey(a, b))) continue;

    // A vertex on the segment: split there (also resolves overlaps with the
    // contour or with another line — the pieces end up as known edges).
    let split = null;
    for (const v of verts) {
      if (v === a || v === b) continue;
      const t = paramOnSegment(v, a, b, TOL_ON);
      if (t !== null && (!split || t < split.t)) split = { t, v };
    }
    if (split) {
      queue.unshift([a, split.v], [split.v, b]);
      continue;
    }

    if (contourEdges.some(([c, d]) => properIntersection(a, b, c, d, AREA_EPS)))
      continue;
    if (!pointInRing({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ring))
      continue;

    // Crossing an accepted line: both are split at a shared synthetic vertex.
    const crossedIdx = segs.findIndex((s) =>
      properIntersection(a, b, s.a, s.b, AREA_EPS)
    );
    if (crossedIdx >= 0) {
      const s = segs[crossedIdx];
      const hit = properIntersection(a, b, s.a, s.b, AREA_EPS);
      const lerp = (p, q, t, key) =>
        (p[key] ?? 0) + ((q[key] ?? 0) - (p[key] ?? 0)) * t;
      const x = addVert({
        x: a.x + (b.x - a.x) * hit.t,
        y: a.y + (b.y - a.y) * hit.t,
        type: "square",
        offsetBottom:
          (lerp(a, b, hit.t, "offsetBottom") +
            lerp(s.a, s.b, hit.u, "offsetBottom")) /
          2,
        offsetTop:
          (lerp(a, b, hit.t, "offsetTop") +
            lerp(s.a, s.b, hit.u, "offsetTop")) /
          2,
      });
      keys.delete(edgeKey(s.a, s.b));
      segs.splice(
        crossedIdx,
        1,
        { a: s.a, b: x, aux: s.aux },
        { a: x, b: s.b, aux: s.aux }
      );
      keys.add(edgeKey(s.a, x));
      keys.add(edgeKey(x, s.b));
      queue.unshift([a, x], [x, b]);
      continue;
    }

    segs.push({ a, b, aux: false });
    keys.add(edgeKey(a, b));
  }
  if (segs.length === 0) return null;

  // --- 3. Auxiliary edges: dangling tips and floating groups ---------------

  const isContourVert = (v) => indexOfVert.get(v) < n;
  const removeSegs = (predicate) => {
    segs = segs.filter((s) => {
      if (!predicate(s)) return true;
      keys.delete(edgeKey(s.a, s.b));
      return false;
    });
  };
  const degrees = () => {
    const deg = new Map();
    for (const s of segs) {
      deg.set(s.a, (deg.get(s.a) || 0) + 1);
      deg.set(s.b, (deg.get(s.b) || 0) + 1);
    }
    return deg;
  };
  // Nearest vertex of `candidates` that `from` can be linked to. `avoid`:
  // direction the link must not be collinear with (the tip's own edge).
  const findLink = (from, candidates, avoid) => {
    const sorted = candidates
      .filter((v) => v !== from)
      .map((v) => ({ v, d: Math.hypot(v.x - from.x, v.y - from.y) }))
      .sort((p, q) => p.d - q.d);
    for (const { v, d } of sorted) {
      if (d <= TOL_ON || keys.has(edgeKey(from, v))) continue;
      if (avoid) {
        const cross =
          (avoid.x - from.x) * (v.y - from.y) -
          (avoid.y - from.y) * (v.x - from.x);
        const len = Math.hypot(avoid.x - from.x, avoid.y - from.y);
        if (Math.abs(cross) <= 1e-6 * len * d) continue;
      }
      if (isFreeSegment(from, v)) return v;
    }
    return null;
  };

  for (let pass = 0; pass < 1000; pass++) {
    const deg = degrees();
    const tip = [...deg.keys()].find(
      (v) => !isContourVert(v) && deg.get(v) === 1
    );
    if (!tip) break;
    const own = segs.find((s) => s.a === tip || s.b === tip);
    const neighbour = own.a === tip ? own.b : own.a;
    const candidates = verts.filter(
      (v) => v !== neighbour && (isContourVert(v) || deg.has(v))
    );
    const link = findLink(tip, candidates, neighbour);
    if (link) {
      segs.push({ a: tip, b: link, aux: true });
      keys.add(edgeKey(tip, link));
    } else {
      removeSegs((s) => s === own);
    }
  }

  // Groups of lines not attached to the contour: one bridge each (the face
  // ring then walks the bridge twice, like an ear-clipping hole bridge).
  for (let pass = 0; pass < 1000; pass++) {
    const group = new Map(); // vertex -> root
    const find = (v) => {
      let r = v;
      while (group.get(r) !== r) r = group.get(r);
      return r;
    };
    for (const v of verts) group.set(v, v);
    const union = (a, b) => group.set(find(a), find(b));
    for (const [a, b] of contourEdges) union(a, b);
    for (const s of segs) union(s.a, s.b);
    const root = find(ring[0]);
    const floating = segs.find((s) => find(s.a) !== root);
    if (!floating) break;
    const floatRoot = find(floating.a);
    const members = [
      ...new Set(
        segs.filter((s) => find(s.a) === floatRoot).flatMap((s) => [s.a, s.b])
      ),
    ];
    const deg = degrees();
    const attached = verts.filter(
      (v) => find(v) === root && (isContourVert(v) || deg.has(v))
    );
    let bridged = false;
    for (const from of members) {
      const link = findLink(from, attached, null);
      if (link) {
        segs.push({ a: from, b: link, aux: true });
        keys.add(edgeKey(from, link));
        bridged = true;
        break;
      }
    }
    if (!bridged) removeSegs((s) => find(s.a) === floatRoot);
  }
  if (!segs.some((s) => !s.aux)) return null;

  // --- 4. Faces (half-edge walk) --------------------------------------------

  const neighbours = new Map();
  const link = (a, b) => {
    if (!neighbours.has(a)) neighbours.set(a, []);
    if (!neighbours.has(b)) neighbours.set(b, []);
    neighbours.get(a).push(b);
    neighbours.get(b).push(a);
  };
  for (const [a, b] of contourEdges) link(a, b);
  for (const s of segs) link(s.a, s.b);
  for (const [v, list] of neighbours) {
    list.sort(
      (p, q) =>
        Math.atan2(p.y - v.y, p.x - v.x) - Math.atan2(q.y - v.y, q.x - v.x)
    );
  }

  const halfKey = (a, b) => `${indexOfVert.get(a)}>${indexOfVert.get(b)}`;
  const visited = new Set();
  const cycles = [];
  for (const [start, list] of neighbours) {
    for (const first of list) {
      if (visited.has(halfKey(start, first))) continue;
      const cycle = [];
      let u = start;
      let v = first;
      for (;;) {
        visited.add(halfKey(u, v));
        cycle.push(u);
        const around = neighbours.get(v);
        const i = around.indexOf(u);
        const w = around[(i - 1 + around.length) % around.length];
        u = v;
        v = w;
        if (u === start && v === first) break;
        if (cycle.length > 4 * (verts.length + segs.length) + 8) return null;
      }
      cycles.push(cycle);
    }
  }

  // Exactly one cycle is the unbounded face (opposite orientation).
  const withArea = cycles.map((cycle) => ({ cycle, area: signedArea(cycle) }));
  if (withArea.some((c) => Math.abs(c.area) < AREA_EPS)) return null;
  const positive = withArea.filter((c) => c.area > 0);
  const negative = withArea.filter((c) => c.area < 0);
  let faces;
  if (negative.length === 1) faces = positive;
  else if (positive.length === 1) faces = negative;
  else return null;
  if (faces.length === 0) return null;

  // --- 5. Triangulate each face ---------------------------------------------

  const flatIndex = new Map();
  const flatOrder = [];
  const idxOf = (v) => {
    let i = flatIndex.get(v);
    if (i === undefined) {
      i = flatOrder.length;
      flatIndex.set(v, i);
      flatOrder.push(v);
    }
    return i;
  };
  ring.forEach(idxOf);

  const tris = [];
  for (const face of faces) {
    // Earcut emits one fixed triangle orientation whatever the winding of its
    // input: same orientation as the plain (unpartitioned) triangulation.
    const faceRing = face.cycle;
    let local;
    try {
      local =
        ShapeUtils.triangulateShape(
          faceRing.map((p) => new Vector2(p.x, p.y)),
          []
        ) || [];
    } catch {
      return null;
    }
    if (local.length === 0) return null;
    for (const [a, b, c] of local) {
      tris.push([idxOf(faceRing[a]), idxOf(faceRing[b]), idxOf(faceRing[c])]);
    }
  }

  // --- 6. Validate -----------------------------------------------------------

  let triArea = 0;
  const triEdges = new Set();
  const pairKey = (i, j) => (i < j ? `${i}_${j}` : `${j}_${i}`);
  for (const [a, b, c] of tris) {
    const pa = flatOrder[a];
    const pb = flatOrder[b];
    const pc = flatOrder[c];
    triArea += Math.abs(
      ((pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x)) / 2
    );
    triEdges.add(pairKey(a, b));
    triEdges.add(pairKey(b, c));
    triEdges.add(pairKey(c, a));
  }
  if (Math.abs(triArea - Math.abs(outerArea)) > Math.abs(outerArea) * 1e-6)
    return null;
  const features = segs.filter((s) => !s.aux);
  for (const s of features) {
    if (!flatIndex.has(s.a) || !flatIndex.has(s.b)) return null;
    if (!triEdges.has(pairKey(flatIndex.get(s.a), flatIndex.get(s.b))))
      return null;
  }

  const extraPoints = flatOrder.slice(n);
  const usedInnerIds = new Set();
  for (const v of extraPoints) {
    if (innerIdOfVert.has(v)) usedInnerIds.add(innerIdOfVert.get(v));
  }

  return {
    augContour: ring,
    augHoles: [],
    extraPoints,
    tris,
    featureSegments: features.map((s) => [s.a, s.b]),
    // The auxiliary / bridge edges (never drawn): two faces sharing one are
    // the same face for the user (innerLines/utils/computeInnerLineZones).
    auxSegments: segs.filter((s) => s.aux).map((s) => [s.a, s.b]),
    // The faces as rings of the output vertex objects (a ring walks an
    // auxiliary / bridge edge twice, see above).
    faces: faces.map((face) => face.cycle),
    usedInnerIds,
  };
}

function signedArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

function pointInRing(p, ring) {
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

// Parameter t in ]0, 1[ of `p` on segment [a, b] when it lies on it (within
// `tol`, away from both ends), else null.
function paramOnSegment(p, a, b, tol) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  if (len2 < 1e-24) return null;
  const t = ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2;
  if (t <= 0 || t >= 1) return null;
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  if (Math.hypot(p.x - px, p.y - py) > tol) return null;
  if (Math.hypot(p.x - a.x, p.y - a.y) <= tol) return null;
  if (Math.hypot(p.x - b.x, p.y - b.y) <= tol) return null;
  return t;
}

// Proper crossing of [a, b] and [c, d] (interiors only): { t, u } parameters
// on each segment, else null. Shared endpoints never count.
function properIntersection(a, b, c, d, areaEps) {
  if (a === c || a === d || b === c || b === d) return null;
  const orient = (p, q, r) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (Math.abs(o1) <= areaEps || Math.abs(o2) <= areaEps) return null;
  if (Math.abs(o3) <= areaEps || Math.abs(o4) <= areaEps) return null;
  if (o1 > 0 === o2 > 0 || o3 > 0 === o4 > 0) return null;
  return { t: o3 / (o3 - o4), u: o1 / (o1 - o2) };
}
