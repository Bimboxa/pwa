import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getStepPoints2d,
  getStepPoints3d,
  parseStepsCount,
  sanitizeStepsBuffer,
} from "./drawingSteps.js";

const round = (v) => Math.round(v * 1e6) / 1e6 + 0;
const xy = (points) => points.map((p) => [round(p.x), round(p.y)]);
const xyz = (points) => points.map((p) => [round(p.x), round(p.y), round(p.z)]);

test("buffer: digits only, no leading zero, capped", () => {
  assert.equal(sanitizeStepsBuffer("5"), "5");
  assert.equal(sanitizeStepsBuffer("m5a"), "5");
  assert.equal(sanitizeStepsBuffer("05"), "5");
  assert.equal(sanitizeStepsBuffer("0"), "");
  assert.equal(sanitizeStepsBuffer("250"), "99");
  assert.equal(parseStepsCount(""), 0);
  assert.equal(parseStepsCount("5"), 5);
});

test("2D going up (y decreasing): riser first", () => {
  const points = getStepPoints2d({ x: 0, y: 30 }, { x: 30, y: 0 }, 3);
  assert.deepEqual(xy(points), [
    [0, 20],
    [10, 20],
    [10, 10],
    [20, 10],
    [20, 0],
  ]);
});

test("2D going down: tread first (same stair from the other end)", () => {
  const points = getStepPoints2d({ x: 30, y: 0 }, { x: 0, y: 30 }, 3);
  assert.deepEqual(xy(points), [
    [20, 0],
    [20, 10],
    [10, 10],
    [10, 20],
    [0, 20],
  ]);
});

test("2D: one step = one corner, aligned segment = no step", () => {
  assert.deepEqual(xy(getStepPoints2d({ x: 0, y: 10 }, { x: 10, y: 0 }, 1)), [
    [0, 0],
  ]);
  assert.deepEqual(getStepPoints2d({ x: 0, y: 0 }, { x: 10, y: 0 }, 3), []);
  assert.deepEqual(getStepPoints2d({ x: 0, y: 0 }, { x: 10, y: 10 }, 0), []);
});

test("2D: rotated ortho frame keeps the corners at right angles", () => {
  const from = { x: 0, y: 0 };
  const to = { x: 10, y: -4 };
  const [corner] = getStepPoints2d(from, to, 1, 30);
  const dot =
    (corner.x - from.x) * (to.x - corner.x) +
    (corner.y - from.y) * (to.y - corner.y);
  assert.ok(Math.abs(dot) < 1e-9);
});

test("3D: vertical risers, going up starts with the riser", () => {
  const points = getStepPoints3d(
    { x: 0, y: 0, z: 0 },
    { x: 4, y: 2, z: 0 },
    2
  );
  assert.deepEqual(xyz(points), [
    [0, 1, 0],
    [2, 1, 0],
    [2, 2, 0],
  ]);
});

test("3D flat path: steps in plan along the user Y axis", () => {
  const points = getStepPoints3d(
    { x: 0, y: 0, z: 0 },
    { x: 4, y: 0, z: 2 },
    2
  );
  assert.deepEqual(xyz(points), [
    [0, 0, 1],
    [2, 0, 1],
    [2, 0, 2],
  ]);
  assert.deepEqual(
    getStepPoints3d({ x: 0, y: 0, z: 0 }, { x: 0, y: 3, z: 0 }, 2),
    []
  );
});
