// Geometry of a band (STRIP) drawn in the 3D editor, at commit time.
//
// The stored points of a STRIP are one EDGE of the band; the other edge is
// the parallel offset of that edge IN THE PLAN of its base map (left of
// travel × stripOrientation — offsetPolylineAsPolygons). So:
// - two consecutive vertices at the same plan position (a vertical segment
//   drawn in 3D) have no band: the second one is dropped (a POLYLINE keeps
//   it as a riser, a band cannot);
// - a band closed on its first point keeps the side it was previewed on
//   (open-line convention while drawing, closed-ring convention once stored:
//   resolveClosedStripOrientation).
//
// points: projected vertices { x, y, type?, offsetBottom?, offsetTop? } in
// the normalized space of the host base map (x right, y down).
// Returns { points, stripOrientation }.
//
// Pure: node-testable, relative imports only.

import resolveClosedStripOrientation from "../../annotations/utils/resolveClosedStripOrientation.js";

const PLAN_DEDUPE_EPS = 5e-4; // 0.05% of normalized space (dedupeAdjacentVertices)

const isSamePlanPoint = (a, b) =>
  Math.abs(a.x - b.x) < PLAN_DEDUPE_EPS &&
  Math.abs(a.y - b.y) < PLAN_DEDUPE_EPS;

export default function resolveStripCommit({
  points,
  closeLine = false,
  stripOrientation = 1,
}) {
  const sign = (stripOrientation ?? 1) < 0 ? -1 : 1;

  const out = [];
  for (const p of points ?? []) {
    const last = out[out.length - 1];
    if (last && isSamePlanPoint(last, p)) continue;
    out.push(p);
  }
  if (closeLine && out.length > 1 && isSamePlanPoint(out[0], out.at(-1))) {
    out.pop();
  }

  return {
    points: out,
    stripOrientation:
      closeLine && out.length >= 3
        ? resolveClosedStripOrientation(out, sign)
        : sign,
  };
}
