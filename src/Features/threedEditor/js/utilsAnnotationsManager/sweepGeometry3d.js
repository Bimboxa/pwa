// Pure 3D sweep helpers for the inline "Extrusion" of a POLYLINE whose guide
// carries per-vertex offsets (offsetBottom — a chain that climbs, drawn in
// 3D with the vertex-offset mode M). The 2D helpers of sweepGeometry.js only
// read the plan trace of the guide: vertical runs (same plan point repeated
// with another offset) have no plan length and were dropped, and the
// cross-section was read as an elevation drawing. Here the guide is a true
// 3D polyline and the profile a planar 3D polyline, swept « Suivez-moi »
// style:
//   - registration: the visible guide segment nearest (in 3D) to the profile
//     vertices; the profile plane is rotated (smallest rotation) so that its
//     normal aligns with the segment tangent, around the profile vertex
//     nearest to that segment, so the sweep passes exactly through a profile
//     drawn perpendicular to the segment, and keeps its shape otherwise;
//   - frames: the registering segment's (n, b) frame is parallel-transported
//     along the chain (rotation taking one tangent to the next), both ways;
//   - joints: mitered rings in the bisector plane (projection of the incoming
//     ring along the incoming tangent), shared by both segments;
//   - `keepProfilePlane` (sweep « in place », see getSweep3dSetup): a planar
//     profile whose plane is skewed to the tangent is NOT rotated — the sheet
//     is the drawn profile translated along each segment (free ends stay in
//     the profile plane, joints are mitered as usual).
// No app imports — node-testable (sweepGeometry3d.test.mjs).

import { buildJunctionCap, getFlatSection } from "./sweepFlatJunction.js";

const EPS = 1e-9;
// A profile plane closer than this to the tangent (|normal · t|, ≈ 6°) has
// no usable translation sweep (the sheet folds flat on itself): the profile
// is rotated onto the tangent instead.
const SKEW_MIN_NORMAL_DOT = 0.1;
// Newell normal shorter than this × extent² = cancelled out (see
// polylineNormal).
const NEWELL_MIN_RATIO = 1e-6;
// Coplanarity tolerance of the profile vertices, × the profile extent.
const PLANAR_TOL = 1e-4;

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const length = (a) => Math.sqrt(dot(a, a));
const normalize = (a) => {
  const l = length(a);
  return l > EPS ? scale(a, 1 / l) : null;
};

// Rodrigues rotation of `v` taking unit `from` onto unit `to` (smallest
// rotation). Antiparallel inputs rotate by π around `fallbackAxis`.
function rotateBetween(v, from, to, fallbackAxis) {
  const c = dot(from, to);
  const axis = cross(from, to);
  const s = length(axis);
  if (s < EPS) {
    if (c > 0) return v;
    // π turn around the fallback axis: v' = 2 (v·a) a − v
    const a = fallbackAxis;
    return sub(scale(a, 2 * dot(v, a)), v);
  }
  const k = scale(axis, 1 / s);
  // v cosθ + (k × v) sinθ + k (k·v)(1 − cosθ)
  return add(
    add(scale(v, c), scale(cross(k, v), s)),
    scale(k, dot(k, v) * (1 - c))
  );
}

// True when the ring carries a vertical run: any vertex offsetBottom ≠ 0.
export function hasVerticalGuideOffsets(points) {
  return (points || []).some(
    (p) => Math.abs(Number(p?.offsetBottom) || 0) > 1e-6
  );
}

// Visible, non-degenerate segments of the chain → [{ index, a, b, t }].
function listSegments(points, hidden, closeLine) {
  const n = points.length;
  const segCount = closeLine ? n : n - 1;
  const out = [];
  for (let i = 0; i < segCount; i += 1) {
    if (hidden.has(i)) continue;
    const a = points[i];
    const b = points[(i + 1) % n];
    const t = normalize(sub(b, a));
    if (!t) continue;
    out.push({ index: i, a, b, t });
  }
  return out;
}

// Unclamped projection of P on the segment line, and the squared distance
// of P to the clamped segment.
function projectOnSegment(P, seg) {
  const ap = sub(P, seg.a);
  const len = length(sub(seg.b, seg.a));
  const s = dot(ap, seg.t);
  const sc = Math.max(0, Math.min(len, s));
  const closest = add(seg.a, scale(seg.t, sc));
  const d = sub(P, closest);
  return { s, d2: dot(d, d) };
}

// Plane normal of a 3D polyline (null when collinear / too short): Newell
// normal, which averages a slightly warped chain. An OPEN zigzag can cancel
// it out entirely (lobes of opposite signed areas on each side of the fan
// from the first vertex — e.g. a crenel) although the chain is perfectly
// planar: falls back to the widest triangle (first vertex, farthest vertex,
// vertex farthest from that line).
function polylineNormal(pts) {
  if (pts.length < 3) return null;
  const o = pts[0];
  let n = { x: 0, y: 0, z: 0 };
  let far = null;
  let extent = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const d = sub(pts[i], o);
    if (i < pts.length - 1) n = add(n, cross(d, sub(pts[i + 1], o)));
    const l = length(d);
    if (l > extent) {
      extent = l;
      far = d;
    }
  }
  if (extent < EPS) return null;
  if (length(n) > extent * extent * NEWELL_MIN_RATIO) return normalize(n);
  let best = null;
  let bestLen = extent * extent * NEWELL_MIN_RATIO;
  for (let i = 1; i < pts.length; i += 1) {
    const c = cross(far, sub(pts[i], o));
    const l = length(c);
    if (l > bestLen) {
      bestLen = l;
      best = c;
    }
  }
  return best ? normalize(best) : null;
}

// True when every vertex lies in the plane through pts[0] of unit `normal`.
function isCoplanar(pts, normal) {
  const o = pts[0];
  let extent = 0;
  let off = 0;
  for (const p of pts) {
    const d = sub(p, o);
    extent = Math.max(extent, length(d));
    off = Math.max(off, Math.abs(dot(d, normal)));
  }
  return off <= extent * PLANAR_TOL;
}

// Segment-local frame (n, b) perpendicular to unit tangent t: n = world Z
// projected (b horizontal), or world X when t is vertical.
function frameFromTangent(t) {
  const Z = { x: 0, y: 0, z: 1 };
  let n = normalize(sub(Z, scale(t, dot(Z, t))));
  if (!n) {
    const X = { x: 1, y: 0, z: 0 };
    n = normalize(sub(X, scale(t, dot(X, t))));
  }
  return { t, n, b: cross(t, n) };
}

// Registration of a planar 3D profile against a 3D guide chain.
//
// Inputs: guidePoints / profilePoints as [{x, y, z}] in one consistent unit,
// hidden = Set of hidden guide segment indices, closeLine.
// `keepProfilePlane`: a profile that defines a plane (coplanar, not
// collinear) which is neither ⟂ to the registering tangent nor (nearly)
// containing it keeps its orientation — no rotation; the section gains the
// along-tangent component `v` of each vertex and `skewed` is true.
// Returns null when degenerate, else
// { segIndex, frame: {t, n, b}, section: [{u, w, v?}], skewed } — the
// cross-section in the registering segment's frame (ring vertex =
// P + u·n + w·b + v·t; mitered joints project `v` away).
export function getSweep3dSetup({
  guidePoints,
  profilePoints,
  hidden = new Set(),
  closeLine = false,
  keepProfilePlane = false,
}) {
  const guide = (guidePoints || []).filter(
    (p) =>
      Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z)
  );
  const profile = (profilePoints || []).filter(
    (p) =>
      Number.isFinite(p?.x) && Number.isFinite(p?.y) && Number.isFinite(p?.z)
  );
  if (guide.length < 2 || profile.length < 2) return null;

  const segments = listSegments(guide, hidden, closeLine);
  if (segments.length === 0) return null;

  // Registering segment = nearest to the profile; C = the profile vertex
  // nearest to it (first one on ties).
  let best = null;
  for (const seg of segments) {
    for (let k = 0; k < profile.length; k += 1) {
      const { d2 } = projectOnSegment(profile[k], seg);
      if (!best || d2 < best.d2 - EPS) best = { seg, k, d2 };
    }
  }
  const { seg, k } = best;
  const C = profile[k];
  const t = seg.t;

  // Profile plane normal, oriented along the tangent. A collinear profile
  // (two points, straight cut) takes the plane containing it and the
  // tangent, so the rotation is a pure swing around the cut line.
  let normal = polylineNormal(profile);
  const definesPlane = Boolean(normal) && isCoplanar(profile, normal);
  if (!normal) {
    const d =
      normalize(sub(profile[profile.length - 1], profile[0])) ??
      normalize(sub(profile[1], profile[0]));
    if (!d) return null;
    normal = normalize(sub(t, scale(d, dot(t, d))));
    if (!normal) return null; // profile along the tangent: nothing to sweep
  }
  if (dot(normal, t) < 0) normal = scale(normal, -1);
  const fallbackAxis = normalize(cross(normal, { x: 0, y: 0, z: 1 })) ?? {
    x: 1,
    y: 0,
    z: 0,
  };

  // Offsets from the segment line: the drawn profile rotated into the plane
  // ⟂ t around C, plus C's own transverse offset from the line (unclamped
  // projection), so the ring at C's foot is the drawn profile.
  const { s } = projectOnSegment(C, seg);
  const foot = add(seg.a, scale(t, s));
  const cOffset = sub(C, foot);
  const frame = frameFromTangent(t);

  // Skewed plane kept as drawn: offsets straight from the segment line, the
  // along-tangent part carried as `v` (a plane ⟂ t gives v = 0 everywhere).
  const normalDot = dot(normal, t);
  if (
    keepProfilePlane &&
    definesPlane &&
    normalDot >= SKEW_MIN_NORMAL_DOT &&
    normalDot < 1 - 1e-9
  ) {
    const section = profile.map((p) => {
      const off = sub(p, foot);
      return { u: dot(off, frame.n), w: dot(off, frame.b), v: dot(off, t) };
    });
    return { segIndex: seg.index, frame, section, skewed: true };
  }

  const section = profile.map((p) => {
    const rotated = rotateBetween(sub(p, C), normal, t, fallbackAxis);
    const off = add(cOffset, rotated);
    return { u: dot(off, frame.n), w: dot(off, frame.b) };
  });

  return { segIndex: seg.index, frame, section, skewed: false };
}

// True when the « in place » sweep of this profile keeps a skewed plane
// (see getSweep3dSetup) — lets the callers route a flat guide, normally
// swept in plan, to the 3D sweep.
export function isSkewedSweepProfile(args) {
  return getSweep3dSetup({ ...args, keepProfilePlane: true })?.skewed === true;
}

// Per-segment frames [{t, n, b} | null] by parallel transport from the seed
// segment's frame, forward then backward (wrapping on a closed chain).
// Hidden / degenerate segments get null and are transported across.
export function computeSegmentFrames3d(
  points,
  hidden,
  closeLine,
  seedIndex,
  seedFrame
) {
  const n = points.length;
  const segCount = closeLine ? n : n - 1;
  const frames = new Array(segCount).fill(null);
  const tangents = new Array(segCount).fill(null);
  for (const seg of listSegments(points, hidden, closeLine)) {
    tangents[seg.index] = seg.t;
  }
  if (!tangents[seedIndex]) return frames;
  frames[seedIndex] = {
    t: tangents[seedIndex],
    n: seedFrame.n,
    b: seedFrame.b,
  };

  const transport = (fromFrame, t) => {
    const n =
      normalize(rotateBetween(fromFrame.n, fromFrame.t, t, fromFrame.n)) ??
      fromFrame.n;
    return { t, n, b: cross(t, n) };
  };

  // Forward.
  let prev = frames[seedIndex];
  const steps = closeLine ? segCount - 1 : segCount - 1 - seedIndex;
  for (let k = 1; k <= steps; k += 1) {
    const i = (seedIndex + k) % segCount;
    if (!tangents[i]) continue;
    frames[i] = transport(prev, tangents[i]);
    prev = frames[i];
  }
  // Backward (open chains only; a closed chain was covered by the wrap).
  if (!closeLine) {
    prev = frames[seedIndex];
    for (let i = seedIndex - 1; i >= 0; i -= 1) {
      if (!tangents[i]) continue;
      frames[i] = transport(prev, tangents[i]);
      prev = frames[i];
    }
  }
  return frames;
}

// Flat section of a skewed profile: the chord's inner points take the
// along-tangent `v` interpolated between its ends, so the free end of a flat
// sheet stays a straight edge. No-op without `v`.
function withChordSkew(flatSection) {
  if (!flatSection || flatSection.length < 3) return flatSection;
  const first = flatSection[0];
  const last = flatSection[flatSection.length - 1];
  if (!first.v && !last.v) return flatSection;
  const v0 = first.v ?? 0;
  const v1 = last.v ?? 0;
  const chord = Math.hypot(last.u - first.u, last.w - first.w);
  if (chord < EPS) return flatSection;
  return flatSection.map((c, i) => {
    if (i === 0 || i === flatSection.length - 1) return c;
    const k = Math.hypot(c.u - first.u, c.w - first.w) / chord;
    return { u: c.u, w: c.w, v: v0 + (v1 - v0) * k };
  });
}

// Quad-strip arrays of the 3D sweep: each visible segment connects the rings
// at its endpoints; interior joints get one mitered ring shared by both
// segments (continuous surface). Fold-backs (tangents nearly opposite) fall
// back to two unshared rings.
//
// `flat` (optional Set of segment indices, "Extrusion plate"): those segments
// sweep the section's first → last chord. A profiled ↔ flat joint shares no
// ring: each side gets its own ring in the common bisector plane, and a cap
// (the profile closed by its chord, see sweepFlatJunction.js) closes the hole
// between them. Empty / absent → output strictly unchanged.
// Returns { positions: number[], indices: number[] } or null.
export function buildSweepArrays3d(
  points,
  segFrames,
  hidden,
  section,
  closeLine = false,
  flat = null
) {
  const n = points.length;
  const segCount = closeLine ? n : n - 1;
  const positions = [];
  const indices = [];
  let v = 0;

  const hasFlat = (flat?.size ?? 0) > 0;
  const flatSection = hasFlat
    ? withChordSkew(getFlatSection(section, ["u", "w"]))
    : null;
  const isFlat = (i) => hasFlat && flat.has(i);
  const isSwept = (i) => i >= 0 && !hidden.has(i) && Boolean(segFrames[i]);
  const prevIndexOf = (i) => (i > 0 ? i - 1 : closeLine ? segCount - 1 : -1);
  const nextIndexOf = (i) => (i + 1 < segCount ? i + 1 : closeLine ? 0 : -1);

  // `v` (skewed profile plane) only shows on unmitered rings: the miter
  // projects along the tangent.
  const offsetIn = (frame, c) => {
    const d = add(scale(frame.n, c.u), scale(frame.b, c.w));
    return c.v ? add(d, scale(frame.t, c.v)) : d;
  };
  const pushRing = (P, offsets) => {
    const base = v;
    for (const off of offsets) {
      const q = add(P, off);
      positions.push(q.x, q.y, q.z);
    }
    v += offsets.length;
    return base;
  };
  // Mitered offsets of `sec` at the joint between frames fIn → fOut; null
  // when the joint folds back.
  const miterOffsets = (sec, fIn, fOut) => {
    const M = normalize(add(fIn.t, fOut.t));
    if (!M) return null;
    const tm = dot(fIn.t, M);
    if (Math.abs(tm) < 0.05) return null;
    return sec.map((c) => {
      const d = offsetIn(fIn, c);
      return sub(d, scale(fIn.t, dot(d, M) / tm));
    });
  };

  let prevEndBase = -1;
  let prevEndVertex = -1;

  for (let i = 0; i < segCount; i += 1) {
    const frame = segFrames[i];
    if (hidden.has(i) || !frame) {
      prevEndBase = -1;
      prevEndVertex = -1;
      continue;
    }
    const segFlat = isFlat(i);
    const sec = segFlat ? flatSection : section;
    if (!sec) {
      // Flat segment of a closed profile (degenerate chord): no sheet.
      prevEndBase = -1;
      prevEndVertex = -1;
      continue;
    }
    const a = points[i];
    const endVertex = (i + 1) % n;
    const b = points[endVertex];

    let startBase;
    if (prevEndBase >= 0 && prevEndVertex === i) {
      startBase = prevEndBase;
    } else {
      // Leaving a profiled ↔ flat joint: the ring sits in the joint's
      // bisector plane, like the (unshared) end ring of the segment before.
      const prevIndex = prevIndexOf(i);
      const kindChange = isSwept(prevIndex) && isFlat(prevIndex) !== segFlat;
      const mitered = kindChange
        ? miterOffsets(sec, segFrames[prevIndex], frame)
        : null;
      startBase = pushRing(a, mitered ?? sec.map((c) => offsetIn(frame, c)));
    }

    // End ring: mitered with the next visible segment when it starts here.
    const nextIndex = nextIndexOf(i);
    const nextFrame =
      nextIndex >= 0 && !hidden.has(nextIndex) ? segFrames[nextIndex] : null;
    const mitered = nextFrame ? miterOffsets(sec, frame, nextFrame) : null;
    const endBase = pushRing(b, mitered ?? sec.map((c) => offsetIn(frame, c)));

    for (let j = 0; j < sec.length - 1; j += 1) {
      const a0 = startBase + j;
      const a1 = startBase + j + 1;
      const b0 = endBase + j;
      const b1 = endBase + j + 1;
      indices.push(a0, b0, b1, a0, b1, a1);
    }

    // Shared with the next segment only when it sweeps the same section.
    prevEndBase = mitered && isFlat(nextIndex) === segFlat ? endBase : -1;
    prevEndVertex = endVertex;
  }

  // Junction caps: at every profiled ↔ flat joint, the profile closed by its
  // chord, in the bisector plane both rings sit in (fold-back: the profiled
  // segment's own plane, where its unmitered ring is). Own vertices, emitted
  // after the sheets so the sheet triangles keep their order.
  if (hasFlat) {
    const cap = buildJunctionCap(section.map((c) => ({ x: c.u, y: c.w })));
    const capSection = cap?.points.map((p) => ({ u: p.x, w: p.y }));
    for (let i = 0; cap && i < segCount; i += 1) {
      const nextIndex = nextIndexOf(i);
      if (nextIndex < 0 || nextIndex === i) continue;
      if (!isSwept(i) || !isSwept(nextIndex)) continue;
      if (isFlat(i) === isFlat(nextIndex)) continue;
      const fIn = segFrames[i];
      const fOut = segFrames[nextIndex];
      const profiledFrame = isFlat(i) ? fOut : fIn;
      const base = pushRing(
        points[(i + 1) % n],
        miterOffsets(capSection, fIn, fOut) ??
          capSection.map((c) => offsetIn(profiledFrame, c))
      );
      for (const t of cap.triangles) indices.push(base + t);
    }
  }

  // Closed chain: the last segment ends at vertex 0 where the first segment
  // started with its own ring — both rings are mitered identically only when
  // the transported frame returns to itself (planar chains); the seam is
  // otherwise left open rather than twisted.
  if (positions.length === 0) return null;
  return { positions, indices };
}

// Total 3D length of the visible segments.
export function getGuideLength3d(
  points,
  hidden = new Set(),
  closeLine = false
) {
  return listSegments(points, hidden, closeLine).reduce(
    (acc, seg) => acc + length(sub(seg.b, seg.a)),
    0
  );
}

// One-sided area of the sweep triangles.
export function getSweepArea3d(arrays) {
  if (!arrays) return 0;
  const { positions, indices } = arrays;
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ab = {
      x: positions[b] - positions[a],
      y: positions[b + 1] - positions[a + 1],
      z: positions[b + 2] - positions[a + 2],
    };
    const ac = {
      x: positions[c] - positions[a],
      y: positions[c + 1] - positions[a + 1],
      z: positions[c + 2] - positions[a + 2],
    };
    area += length(cross(ab, ac)) / 2;
  }
  return area;
}
