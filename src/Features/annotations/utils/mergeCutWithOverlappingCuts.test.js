import test from "node:test";
import assert from "node:assert/strict";

import mergeCutWithOverlappingCuts from "./mergeCutWithOverlappingCuts.js";

let nextId = 0;
const rect = (x1, y1, x2, y2) => ({
  points: [
    [x1, y1],
    [x2, y1],
    [x2, y2],
    [x1, y2],
  ].map(([x, y]) => ({ id: `p${(nextId += 1)}`, x, y, type: "square" })),
});
const area = (points) =>
  Math.abs(
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length];
      return sum + p.x * q.y - q.x * p.y;
    }, 0) / 2
  );

test("merges a new cut biting into an existing one (reported case)", () => {
  const existing = rect(4689.348, -172.088, 5072.458, 12.746);
  const drawn = rect(4770.603, -71.269, 5056.347, 197.579);
  const out = mergeCutWithOverlappingCuts({ cuts: [existing], newCut: drawn });

  assert.deepEqual(out.absorbedIndexes, [0]);
  assert.equal(out.points.length, 8);
  // the 4 corners of the existing cut and the 2 lower corners of the new one
  // keep their ids; the 2 crossings are new points
  const ids = out.points.map((p) => p.id).filter(Boolean);
  assert.equal(ids.length, 6);
  existing.points.forEach((p) => assert.ok(ids.includes(p.id)));
  assert.ok(ids.includes(drawn.points[2].id));
  assert.ok(ids.includes(drawn.points[3].id));
  const expected =
    area(existing.points) + area(drawn.points) - 285.744 * (12.746 + 71.269);
  assert.ok(Math.abs(area(out.points) - expected) < 0.01);
});

test("leaves disjoint and side-sharing cuts alone", () => {
  const existing = rect(0, 0, 10, 10);
  assert.equal(
    mergeCutWithOverlappingCuts({ cuts: [existing], newCut: rect(20, 0, 30, 10) }),
    null
  );
  assert.equal(
    mergeCutWithOverlappingCuts({ cuts: [existing], newCut: rect(10, 0, 20, 10) }),
    null
  );
});

test("bridges several cuts and keeps the others", () => {
  const cuts = [rect(0, 0, 10, 10), rect(100, 100, 110, 110), rect(20, 0, 30, 10)];
  const out = mergeCutWithOverlappingCuts({ cuts, newCut: rect(5, 2, 25, 8) });
  assert.deepEqual(out.absorbedIndexes, [0, 2]);
  assert.equal(area(out.points), 100 + 100 + 10 * 6);
});

test("a new cut inside an existing one gives the existing ring", () => {
  const existing = rect(0, 0, 10, 10);
  const out = mergeCutWithOverlappingCuts({ cuts: [existing], newCut: rect(2, 2, 4, 4) });
  assert.deepEqual(
    out.points.map((p) => p.id).sort(),
    existing.points.map((p) => p.id).sort()
  );
});

test("does not merge with a locked cut, nor into a ring with an island", () => {
  const existing = rect(0, 0, 10, 10);
  assert.equal(
    mergeCutWithOverlappingCuts({
      cuts: [existing],
      newCut: rect(5, 5, 15, 15),
      isLockedCut: () => true,
    }),
    null
  );
  // U-shaped existing cut closed by the new one: the union encloses an island
  const u = {
    points: [
      [0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30],
    ].map(([x, y], i) => ({ id: `u${i}`, x, y, type: "square" })),
  };
  assert.equal(
    mergeCutWithOverlappingCuts({ cuts: [u], newCut: rect(-5, 20, 35, 35) }),
    null
  );
});
