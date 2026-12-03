import { getPlateEdges, getPlateStops } from "./computeSurfaceLayout.js";

// Geometry of one plate of a surface layout (computeSurfaceLayout), lying
// exactly on the displayed facets of its host: the plate is cut along the
// profile samples and the lattice meridians of the chart, one planar polygon
// face per facet it covers.
//
// Returns { vertices: [{x, y, z}], faces: [{ loop, holes: [] }] } in the
// lathe frame of the chart (vertices welded: every edge shared by two faces
// has the same two vertices on both sides), or null when nothing is left.
// `phiRange` {min, max} keeps only the part of the plate inside it (preview
// of a display-only half view).
//
// Pure (no three.js), node-testable.

const PHI_EPS = 1e-10;
const MIN_FACE_AREA = 1e-10;

// Polygon [{s, phi}] (its φ edges monotone in s) clipped to phi ≥ bound (keepAbove) or ≤ bound.
function clipPhi(polygon, bound, keepAbove) {
  const inside = (p) =>
    keepAbove ? p.phi >= bound - PHI_EPS : p.phi <= bound + PHI_EPS;
  const out = [];
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const aIn = inside(a);
    const bIn = inside(b);
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (bound - a.phi) / (b.phi - a.phi);
      out.push({ s: a.s + (b.s - a.s) * t, phi: bound });
    }
  }
  return out;
}

export default function buildPlateMesh(chart, plate, { phiRange = null } = {}) {
  const stops = getPlateStops(chart, plate);
  const vertices = [];
  const indexByKey = new Map();
  const faces = [];

  const vertexIndex = (p) => {
    const key = `${Math.round(p.s * 1e7)}_${Math.round(p.phi * 1e9)}`;
    let index = indexByKey.get(key);
    if (index === undefined) {
      index = vertices.length;
      vertices.push(chart.pointAt(p.s, p.phi));
      indexByKey.set(key, index);
    }
    return index;
  };

  // One polygon per profile segment the plate covers (its two φ edges
  // sampled at the stops of that segment), cut by the lattice meridians: one
  // planar face per facet.
  const edgesAt = (s) => {
    let [low, high] = getPlateEdges(chart, plate, s);
    if (phiRange) {
      low = Math.max(low, phiRange.min);
      high = Math.min(high, phiRange.max);
    }
    return [low, Math.max(low, high)];
  };
  const bounds = [
    plate.s0,
    ...chart.breaksBetween(plate.s0, plate.s1),
    plate.s1,
  ];
  for (let i = 0; i < bounds.length - 1; i++) {
    const a = bounds[i];
    const b = bounds[i + 1];
    if (!(b - a > 1e-9)) continue;
    const lowSide = [];
    const highSide = [];
    let phiLow = Infinity;
    let phiHigh = -Infinity;
    for (const s of stops) {
      if (s < a - 1e-12 || s > b + 1e-12) continue;
      const [low, high] = edgesAt(s);
      lowSide.push({ s, phi: low });
      highSide.push({ s, phi: high });
      if (low < phiLow) phiLow = low;
      if (high > phiHigh) phiHigh = high;
    }
    if (lowSide.length < 2 || phiHigh - phiLow < PHI_EPS) continue;
    const strip = [...lowSide, ...highSide.reverse()];

    const kMin = chart.columnOf(phiLow + PHI_EPS);
    const kMax = chart.columnOf(phiHigh - PHI_EPS);
    for (let k = kMin; k <= kMax; k++) {
      let polygon = clipPhi(strip, chart.columnPhi(k), true);
      if (polygon.length < 3) continue;
      polygon = clipPhi(polygon, chart.columnPhi(k + 1), false);
      if (polygon.length < 3) continue;

      const loop = [];
      for (const p of polygon) {
        const index = vertexIndex(p);
        if (loop[loop.length - 1] !== index && loop[0] !== index) {
          loop.push(index);
        }
      }
      if (loop.length < 3) continue;
      if (getLoopArea(vertices, loop) < MIN_FACE_AREA) continue;
      faces.push({ loop, holes: [] });
    }
  }

  return faces.length ? { vertices, faces } : null;
}

// Area of a planar loop (half the norm of its Newell vector).
function getLoopArea(vertices, loop) {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < loop.length; i++) {
    const p = vertices[loop[i]];
    const q = vertices[loop[(i + 1) % loop.length]];
    nx += (p.y - q.y) * (p.z + q.z);
    ny += (p.z - q.z) * (p.x + q.x);
    nz += (p.x - q.x) * (p.y + q.y);
  }
  return Math.hypot(nx, ny, nz) / 2;
}

export function getPlateMeshArea(mesh) {
  if (!mesh) return 0;
  return mesh.faces.reduce(
    (sum, face) => sum + getLoopArea(mesh.vertices, face.loop),
    0
  );
}

// Outline of a plate as a closed polyline [{s, phi}], sampled at its stops
// along its two curved edges and at the lattice meridians along its two
// parallels (the displayed parallels are chords: a straight segment between
// two far meridians would cut through the surface).
export function getPlateOutline(chart, plate, { phiRange = null } = {}) {
  const stops = getPlateStops(chart, plate);
  const edgesAt = (s) => {
    let [low, high] = getPlateEdges(chart, plate, s);
    if (phiRange) {
      low = Math.max(low, phiRange.min);
      high = Math.min(high, phiRange.max);
    }
    return high - low > PHI_EPS ? [low, high] : null;
  };
  const first = edgesAt(stops[0]);
  const last = edgesAt(stops[stops.length - 1]);
  if (!first && !last) return null;

  const alongParallel = (s, from, to) => {
    const out = [];
    const step = chart.phiStep;
    if (to > from) {
      for (
        let phi = chart.columnPhi(chart.columnOf(from + PHI_EPS) + 1);
        phi < to - PHI_EPS;
        phi += step
      ) {
        out.push({ s, phi });
      }
    } else {
      for (
        let phi = chart.columnPhi(chart.columnOf(from - PHI_EPS));
        phi > to + PHI_EPS;
        phi -= step
      ) {
        out.push({ s, phi });
      }
    }
    return out;
  };

  const outline = [];
  const lowSide = [];
  const highSide = [];
  for (const s of stops) {
    const edges = edgesAt(s);
    if (!edges) continue;
    lowSide.push({ s, phi: edges[0] });
    highSide.push({ s, phi: edges[1] });
  }
  if (lowSide.length < 2) return null;
  const start = lowSide[0];
  const end = lowSide[lowSide.length - 1];
  // low parallel (s0), low φ → high φ
  outline.push(start, ...alongParallel(start.s, start.phi, highSide[0].phi));
  // high-φ edge, s0 → s1
  outline.push(...highSide);
  // high parallel (s1), high φ → low φ
  outline.push(
    ...alongParallel(end.s, highSide[highSide.length - 1].phi, end.phi)
  );
  // low-φ edge, s1 → s0
  outline.push(...lowSide.slice(1).reverse());
  return outline;
}
