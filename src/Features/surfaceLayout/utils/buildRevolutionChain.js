// Chains the profiles of several revolutions sharing one axis into ONE
// meridian: a tank drawn as a curved bottom, a cone and a cylinder — three
// annotations whose profiles meet end to end — is one surface for a layout
// (the rows of plates run across the junctions).
//
// runs: [{ annotationId, profile: [{ r, y }] }] (same axis, same lathe
// frame); startIndex: the run the walk starts from (the hovered one). A run
// is appended while exactly ONE unused run ends on the free end of the chain
// (a fork stops the walk).
//
// Returns {
//   profile: [{ r, y }],            // chained from its LOWEST end, duplicates
//                                   // at junctions dropped
//   annotationIds: [id],            // in chain order
//   featureIndices: [index],        // profile indices of the chain ends, the
//                                   // junctions and the creases (> 10°)
// } or null.
//
// Pure (no three.js), node-testable.

const JOIN_TOL_M = 2e-3;
const CREASE_COS = Math.cos((10 * Math.PI) / 180);

const isSame = (a, b) => Math.hypot(a.r - b.r, a.y - b.y) <= JOIN_TOL_M;

export default function buildRevolutionChain(runs, startIndex = 0) {
  const start = runs?.[startIndex];
  if (!start?.profile || start.profile.length < 2) return null;

  const used = new Set([startIndex]);
  let profile = start.profile.map((p) => ({ r: p.r, y: p.y }));
  const annotationIds = [start.annotationId];
  const junctions = [];

  // Unused run with an end on `point`, when it is the only one.
  const findNext = (point) => {
    let found = null;
    for (let i = 0; i < runs.length; i++) {
      if (used.has(i)) continue;
      const candidate = runs[i]?.profile;
      if (!candidate || candidate.length < 2) continue;
      const atStart = isSame(candidate[0], point);
      const atEnd = isSame(candidate[candidate.length - 1], point);
      if (!atStart && !atEnd) continue;
      if (found) return null; // fork
      found = { index: i, reversed: !atStart };
    }
    return found;
  };

  // Forward from the last point.
  for (;;) {
    const next = findNext(profile[profile.length - 1]);
    if (!next) break;
    used.add(next.index);
    const points = runs[next.index].profile.map((p) => ({ r: p.r, y: p.y }));
    if (next.reversed) points.reverse();
    junctions.push(profile[profile.length - 1]);
    profile = profile.concat(points.slice(1));
    annotationIds.push(runs[next.index].annotationId);
  }
  // Backward from the first point.
  for (;;) {
    const next = findNext(profile[0]);
    if (!next) break;
    used.add(next.index);
    const points = runs[next.index].profile.map((p) => ({ r: p.r, y: p.y }));
    // The run must END on the chain start.
    if (!next.reversed) points.reverse();
    junctions.push(profile[0]);
    profile = points.slice(0, -1).concat(profile);
    annotationIds.unshift(runs[next.index].annotationId);
  }

  // Canonical direction — bottom first (then inner first): the abscissas of
  // a chain do not depend on the run the walk started from.
  const first = profile[0];
  const last = profile[profile.length - 1];
  if (
    first.y > last.y + JOIN_TOL_M ||
    (Math.abs(first.y - last.y) <= JOIN_TOL_M && first.r > last.r)
  ) {
    profile.reverse();
    annotationIds.reverse();
  }

  const featureIndices = [];
  for (let i = 0; i < profile.length; i++) {
    if (i === 0 || i === profile.length - 1) {
      featureIndices.push(i);
      continue;
    }
    if (junctions.some((junction) => isSame(junction, profile[i]))) {
      featureIndices.push(i);
      continue;
    }
    const a = profile[i - 1];
    const b = profile[i];
    const c = profile[i + 1];
    const ux = b.r - a.r;
    const uy = b.y - a.y;
    const vx = c.r - b.r;
    const vy = c.y - b.y;
    const lu = Math.hypot(ux, uy);
    const lv = Math.hypot(vx, vy);
    if (lu < 1e-9 || lv < 1e-9) continue;
    if ((ux * vx + uy * vy) / (lu * lv) < CREASE_COS) featureIndices.push(i);
  }

  return {
    profile,
    annotationIds: [...new Set(annotationIds)],
    featureIndices,
  };
}
