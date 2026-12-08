// npx vite-node src/Features/baseMapTraces/utils/baseMapTraces.test.mjs
import assert from "node:assert/strict";

import buildTraceSegments from "./buildTraceSegments.js";
import canTraceBaseMapIn2d from "./canTraceBaseMapIn2d.js";
import getBaseMapPoseFromTraceGesture from "./getBaseMapPoseFromTraceGesture.js";
import getBaseMapTrace, { getTracePoint } from "./getBaseMapTrace.js";

const host = {
  id: "host",
  orientation: "HORIZONTAL",
  angleDeg: 20,
  position: { x: 3, y: 1, z: -2 },
  meterByPx: 0.02,
  image: { imageSize: { width: 2000, height: 1500 } },
};
const source = {
  id: "source",
  orientation: "VERTICAL",
  angleDeg: 35,
  position: { x: 5, y: 4, z: 1 },
  meterByPx: 0.01,
  image: { imageSize: { width: 1200, height: 800 } },
};

const near = (p, q, eps = 1e-6) =>
  assert.ok(
    Math.hypot(p.x - q.x, p.y - q.y) < eps,
    `${JSON.stringify(p)} != ${JSON.stringify(q)}`
  );

// --- predicate
assert.equal(canTraceBaseMapIn2d(source, host), true);
assert.equal(canTraceBaseMapIn2d(host, source), false);
assert.equal(canTraceBaseMapIn2d(source, { ...host, meterByPx: null }), false);

// --- trace: length = image width in metres, normal = 1 m, perpendicular
const trace = getBaseMapTrace({ source, host });
const len = Math.hypot(trace.b.x - trace.a.x, trace.b.y - trace.a.y);
assert.ok(Math.abs(len * host.meterByPx - 12) < 1e-6);
const nLen = Math.hypot(trace.normalPxPerM.x, trace.normalPxPerM.y);
assert.ok(Math.abs(nLen * host.meterByPx - 1) < 1e-6);
const dot =
  (trace.b.x - trace.a.x) * trace.normalPxPerM.x +
  (trace.b.y - trace.a.y) * trace.normalPxPerM.y;
assert.ok(Math.abs(dot) < 1e-6);
near(getTracePoint(trace, 1), trace.b);

// --- pose round trip: translation + rotation about `a`
const rot = (p, c, deg) => {
  const r = (deg * Math.PI) / 180;
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return {
    x: c.x + dx * Math.cos(r) - dy * Math.sin(r),
    y: c.y + dx * Math.sin(r) + dy * Math.cos(r),
  };
};
for (const [shift, deg] of [
  [{ x: 40, y: -25 }, 0],
  [{ x: 0, y: 0 }, 33],
  [{ x: -120, y: 60 }, -140],
]) {
  const a1 = { x: trace.a.x + shift.x, y: trace.a.y + shift.y };
  const b1 = rot({ x: trace.b.x + shift.x, y: trace.b.y + shift.y }, a1, deg);
  const pose = getBaseMapPoseFromTraceGesture({
    source,
    host,
    a0: trace.a,
    b0: trace.b,
    a1,
    b1,
  });
  assert.equal(pose.position.y, source.position.y);
  const next = getBaseMapTrace({ source: { ...source, ...pose }, host });
  near(next.a, a1, 1e-5);
  near(next.b, b1, 1e-5);
}

// --- segments
const band = (id, x0, x1, zoneOffset) => ({
  id,
  zoneOffset,
  points: [
    { x: x0, y: 0 },
    { x: x1, y: 0 },
    { x: x1, y: 1 },
    { x: x0, y: 1 },
  ],
});
{
  const { segments, breakpoints } = buildTraceSegments({
    zones: [],
    sessionBreakpoints: [],
  });
  assert.deepEqual(
    segments.map((s) => [s.kind, s.x0, s.x1]),
    [["BASE", 0, 1]]
  );
  assert.equal(breakpoints.length, 0);
}
{
  const { segments, breakpoints } = buildTraceSegments({
    zones: [
      band("z1", 0.2, 0.4, 0.5),
      band("z2", 0.4, 0.6, -0.3),
      {
        id: "z3",
        zoneOffset: 1,
        points: [
          { x: 0.7, y: 0.2 },
          { x: 0.9, y: 0.2 },
          { x: 0.8, y: 0.6 },
        ],
      },
    ],
    sessionBreakpoints: [0.1, 0.3, 0.8],
  });
  assert.deepEqual(
    segments.map((s) => [s.kind, +s.x0.toFixed(3), +s.x1.toFixed(3), s.offset]),
    [
      ["BASE", 0, 0.1, 0],
      ["BASE", 0.1, 0.2, 0],
      ["BAND", 0.2, 0.4, 0.5],
      ["BAND", 0.4, 0.6, -0.3],
      ["BASE", 0.6, 0.8, 0],
      ["ZONE", 0.7, 0.9, 1],
      ["BASE", 0.8, 1, 0],
    ]
  );
  // 0.3 lies inside a band: ignored. 0.4 is shared by the two bands.
  assert.deepEqual(
    breakpoints.map((b) => [b.kind, +b.x.toFixed(3), b.edges.length]),
    [
      ["SESSION", 0.1, 0],
      ["BAND_EDGE", 0.2, 1],
      ["BAND_EDGE", 0.4, 2],
      ["BAND_EDGE", 0.6, 1],
      ["SESSION", 0.8, 0],
    ]
  );
  const shared = breakpoints[2];
  assert.ok(shared.min > 0.2 && shared.max < 0.6);
}
{
  // A band touching the left end has a single breakpoint.
  const { breakpoints } = buildTraceSegments({
    zones: [band("z1", 0, 0.5, 1)],
  });
  assert.deepEqual(
    breakpoints.map((b) => b.x),
    [0.5]
  );
}
console.log("baseMapTraces: ok");
