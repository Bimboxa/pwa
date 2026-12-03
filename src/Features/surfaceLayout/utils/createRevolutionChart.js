// Chart (s, φ) of a surface of revolution as it is DISPLAYED: the lathe of a
// sampled profile (buildRevolutionMesh → LatheGeometry), i.e. a polyhedron
// whose facets are the planar trapezoids between two profile samples and two
// lattice meridians.
//
//   s  curvilinear abscissa along the profile (meters, from its first point);
//   φ  angle around the axis (radians, lathe convention: a profile point
//      (r, y) at φ is (r·sin φ, y, r·cos φ)).
//
// `pointAt(s, φ)` is the bilinear point of the facet holding (s, φ): linear
// along the profile segment and along the CHORD between the two lattice
// meridians. Everything built from it lies exactly on the displayed facets —
// no offset, no gap with the host.
//
// Lengths are measured on the true parallels (r·Δφ) and on the sampled
// profile (the same chords as the displayed mesh).
//
// profile: [{ r, y }] (lathe frame: r ≥ 0 distance to the axis, y height).
// phiStart / phiStep: lattice meridians φ_k = phiStart + k·phiStep.
// phiMin / phiMax: angular extent of a PARTIAL revolution (null: full turn).
//
// Pure (no three.js), node-testable.

const TWO_PI = Math.PI * 2;
const EPS = 1e-9;

export default function createRevolutionChart({
  profile,
  phiStart = 0,
  phiStep,
  phiMin = null,
  phiMax = null,
}) {
  if (!Array.isArray(profile) || profile.length < 2) return null;
  if (!(phiStep > 0)) return null;

  // Drop zero-length segments (duplicate samples).
  const points = [];
  for (const p of profile) {
    const r = Math.max(0, Number(p.r) || 0);
    const y = Number(p.y) || 0;
    const last = points[points.length - 1];
    if (last && Math.hypot(r - last.r, y - last.y) < 1e-7) continue;
    points.push({ r, y });
  }
  if (points.length < 2) return null;

  const sAt = [0];
  for (let j = 1; j < points.length; j++) {
    sAt.push(
      sAt[j - 1] +
        Math.hypot(points[j].r - points[j - 1].r, points[j].y - points[j - 1].y)
    );
  }
  const length = sAt[sAt.length - 1];
  const lastSegment = points.length - 2;
  const isFullTurn = phiMin === null || phiMax === null;

  // Segment index + local parameter of an abscissa (clamped to the profile).
  function locate(s) {
    if (s <= 0) return { j: 0, t: 0 };
    if (s >= length) return { j: lastSegment, t: 1 };
    let lo = 0;
    let hi = lastSegment;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (sAt[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const span = sAt[lo + 1] - sAt[lo];
    return { j: lo, t: span > 0 ? (s - sAt[lo]) / span : 0 };
  }

  function profileAt(s) {
    const { j, t } = locate(s);
    const a = points[j];
    const b = points[j + 1];
    return { r: a.r + (b.r - a.r) * t, y: a.y + (b.y - a.y) * t, j, t };
  }

  const radiusAt = (s) => profileAt(s).r;

  // Profile sample abscissas strictly inside (s0, s1).
  function breaksBetween(s0, s1) {
    const out = [];
    for (let j = 1; j < sAt.length - 1; j++) {
      if (sAt[j] > s0 + EPS && sAt[j] < s1 - EPS) out.push(sAt[j]);
    }
    return out;
  }

  // ∫ r ds over [s0, s1] (r is piecewise linear: exact).
  function radiusIntegral(s0, s1) {
    const stops = [s0, ...breaksBetween(s0, s1), s1];
    let sum = 0;
    for (let i = 0; i < stops.length - 1; i++) {
      sum +=
        ((radiusAt(stops[i]) + radiusAt(stops[i + 1])) / 2) *
        (stops[i + 1] - stops[i]);
    }
    return sum;
  }

  function radiusRange(s0, s1) {
    let min = Infinity;
    let max = -Infinity;
    for (const s of [s0, ...breaksBetween(s0, s1), s1]) {
      const r = radiusAt(s);
      if (r < min) min = r;
      if (r > max) max = r;
    }
    return { min, max };
  }

  const columnOf = (phi) => Math.floor((phi - phiStart) / phiStep + EPS);
  const columnPhi = (k) => phiStart + k * phiStep;

  // Point of the displayed facet holding (s, φ), lathe frame.
  function pointAt(s, phi) {
    const { r, y } = profileAt(s);
    const k = columnOf(phi);
    const phiA = columnPhi(k);
    const w = Math.min(1, Math.max(0, (phi - phiA) / phiStep));
    const phiB = phiA + phiStep;
    return {
      x: r * (Math.sin(phiA) * (1 - w) + Math.sin(phiB) * w),
      y,
      z: r * (Math.cos(phiA) * (1 - w) + Math.cos(phiB) * w),
    };
  }

  // Unit normal of the surface at (s, φ), pointing away from the axis when
  // the profile runs upward (lathe frame). Used for overlay lifts only.
  function normalAt(s, phi) {
    const { j } = profileAt(s);
    const a = points[j];
    const b = points[j + 1];
    const len = Math.hypot(b.r - a.r, b.y - a.y) || 1;
    const nr = (b.y - a.y) / len;
    const ny = -(b.r - a.r) / len;
    return { x: nr * Math.sin(phi), y: ny, z: nr * Math.cos(phi) };
  }

  // Angle brought into the chart's branch: [phiMin, phiMin + 2π) for a
  // partial revolution, [reference − π, reference + π) otherwise.
  function unwrapPhi(phi, reference = 0) {
    const base = isFullTurn ? reference - Math.PI : phiMin;
    let out = phi;
    while (out < base) out += TWO_PI;
    while (out >= base + TWO_PI) out -= TWO_PI;
    return out;
  }

  // Chart coordinates of a point lying on (or near) the displayed surface,
  // lathe frame. `offset`: distance to the surface in the meridian plane.
  function toChart(point, referencePhi = 0) {
    const rho = Math.hypot(point.x, point.z);
    const rawPhi = unwrapPhi(Math.atan2(point.x, point.z), referencePhi);
    const k = columnOf(rawPhi);
    const delta = rawPhi - (columnPhi(k) + phiStep / 2);
    const half = phiStep / 2;
    // Position along the chord (linear in the chord, not in the angle).
    const w = Math.min(
      1,
      Math.max(0, 0.5 + Math.tan(delta) / (2 * Math.tan(half)))
    );
    // Radius of the lattice ring whose chord passes through the point.
    const r = (rho * Math.cos(delta)) / Math.cos(half);

    let best = null;
    for (let j = 0; j <= lastSegment; j++) {
      const a = points[j];
      const b = points[j + 1];
      const dr = b.r - a.r;
      const dy = b.y - a.y;
      const len2 = dr * dr + dy * dy;
      const t = Math.min(
        1,
        Math.max(0, ((r - a.r) * dr + (point.y - a.y) * dy) / len2)
      );
      const offset = Math.hypot(r - (a.r + dr * t), point.y - (a.y + dy * t));
      if (!best || offset < best.offset) {
        best = { s: sAt[j] + (sAt[j + 1] - sAt[j]) * t, offset };
      }
    }
    return { s: best.s, phi: columnPhi(k) + w * phiStep, offset: best.offset };
  }

  return {
    points,
    sAt,
    length,
    phiStart,
    phiStep,
    phiMin: isFullTurn ? null : phiMin,
    phiMax: isFullTurn ? null : phiMax,
    isFullTurn,
    locate,
    radiusAt,
    breaksBetween,
    radiusIntegral,
    radiusRange,
    columnOf,
    columnPhi,
    pointAt,
    normalAt,
    unwrapPhi,
    toChart,
  };
}
