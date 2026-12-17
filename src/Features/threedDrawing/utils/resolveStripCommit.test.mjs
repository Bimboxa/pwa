import assert from "node:assert/strict";
import test from "node:test";

import resolveStripCommit from "./resolveStripCommit.js";

test("open band: points and side kept", () => {
  const points = [
    { x: 0.1, y: 0.1, offsetBottom: 0 },
    { x: 0.5, y: 0.1, offsetBottom: 1 },
  ];
  const out = resolveStripCommit({ points, stripOrientation: -1 });
  assert.deepEqual(out.points, points);
  assert.equal(out.stripOrientation, -1);
});

test("a vertical segment loses its second vertex", () => {
  const out = resolveStripCommit({
    points: [
      { x: 0.1, y: 0.1, offsetBottom: 0 },
      { x: 0.5, y: 0.1, offsetBottom: 0 },
      { x: 0.5, y: 0.1, offsetBottom: 2 },
      { x: 0.9, y: 0.1, offsetBottom: 2 },
    ],
    stripOrientation: 1,
  });
  assert.deepEqual(
    out.points.map((p) => p.offsetBottom),
    [0, 0, 2]
  );
});

test("closed band: the side drawn is kept whatever the drawing direction", () => {
  // Image frame (y down). Left of travel is the OUTSIDE of one ring and the
  // inside of the reversed one: the closed orientation must differ.
  const ring = [
    { x: 0.1, y: 0.1 },
    { x: 0.5, y: 0.1 },
    { x: 0.5, y: 0.5 },
    { x: 0.1, y: 0.5 },
  ];
  const a = resolveStripCommit({
    points: ring,
    closeLine: true,
    stripOrientation: 1,
  });
  const b = resolveStripCommit({
    points: [...ring].reverse(),
    closeLine: true,
    stripOrientation: 1,
  });
  assert.equal(a.stripOrientation, -b.stripOrientation);
  assert.equal(a.points.length, 4);
});

test("closed band: the closing duplicate is dropped", () => {
  const out = resolveStripCommit({
    points: [
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.5 },
      { x: 0.1, y: 0.1 },
    ],
    closeLine: true,
  });
  assert.equal(out.points.length, 3);
});
