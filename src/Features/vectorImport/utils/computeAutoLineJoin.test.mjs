import assert from "node:assert/strict";
import { test } from "node:test";

import computeAutoLineJoin from "./computeAutoLineJoin.js";

// meterByPx = 0.01 → 1 cm = 1 px.
const MBP = 0.01;

let count = 0;
const wall = (id, coords, props = {}) => ({
  id,
  type: "POLYLINE",
  strokeWidth: 20,
  strokeWidthUnit: "CM",
  annotationTemplateId: "T",
  points: coords.map(([x, y]) => ({ id: `p${count++}`, x, y })),
  ...props,
});

// New wall: horizontal axis y = 0, from x = 0 to x = 1000, 20 cm thick.
const newLine = (props) =>
  wall(
    "new",
    [
      [0, 0],
      [1000, 0],
    ],
    props
  );

test("existing walls ending on the new line enter it by 1 cm", () => {
  const line = newLine();
  // Two partitions stopping on the lower face of the new wall (y = 10).
  const a = wall("a", [
    [300, 400],
    [300, 10],
  ]);
  const b = wall("b", [
    [600, 400],
    [600, 14],
  ]);
  const { ownMoves, moves, merges } = computeAutoLineJoin({
    line,
    annotations: [a, b],
    meterByPx: MBP,
  });
  assert.equal(ownMoves.length, 0);
  assert.equal(merges.length, 0);
  assert.equal(moves.length, 2);
  for (const move of moves) assert.ok(Math.abs(move.y - 9) < 1e-6);
  assert.deepEqual(moves.map((m) => m.annotationId).sort(), ["a", "b"]);
});

test("a wall far from the new line is left alone", () => {
  const line = newLine();
  const far = wall("far", [
    [300, 400],
    [300, 80],
  ]);
  const { ownMoves, moves, merges } = computeAutoLineJoin({
    line,
    annotations: [far],
    meterByPx: MBP,
  });
  assert.equal(ownMoves.length + moves.length + merges.length, 0);
});

test("corner with a wall of the same template and width: merged", () => {
  const line = newLine();
  const corner = wall("corner", [
    [-10, 400],
    [-10, 15],
  ]);
  const { ownMoves, moves, merges } = computeAutoLineJoin({
    line,
    annotations: [corner],
    meterByPx: MBP,
  });
  assert.equal(merges.length, 1);
  assert.equal(ownMoves.length + moves.length, 0);
  assert.ok(Math.abs(merges[0].junction.x + 10) < 1e-6);
  assert.ok(Math.abs(merges[0].junction.y) < 1e-6);
});

test("corner with a wall of another template: both ends moved", () => {
  const line = newLine();
  const corner = wall(
    "corner",
    [
      [-10, 400],
      [-10, 15],
    ],
    { annotationTemplateId: "OTHER" }
  );
  const { ownMoves, moves, merges } = computeAutoLineJoin({
    line,
    annotations: [corner],
    meterByPx: MBP,
  });
  assert.equal(merges.length, 0);
  assert.equal(ownMoves.length, 1);
  assert.equal(moves.length, 1);
  assert.equal(ownMoves[0].pointId, line.points[0].id);
  // The corner is covered: the new line reaches the far face of the wall.
  assert.ok(ownMoves[0].x <= -10);
});

test("the free end of the new line enters the wall it faces", () => {
  const line = newLine();
  // Wall crossing the right end of the new line, its face at x = 1005.
  const host = wall("host", [
    [1015, -300],
    [1015, 300],
  ]);
  const { ownMoves, moves } = computeAutoLineJoin({
    line,
    annotations: [host],
    meterByPx: MBP,
  });
  assert.equal(moves.length, 0);
  assert.equal(ownMoves.length, 1);
  assert.equal(ownMoves[0].pointId, line.points[1].id);
  assert.ok(Math.abs(ownMoves[0].x - 1006) < 1e-6);
});
