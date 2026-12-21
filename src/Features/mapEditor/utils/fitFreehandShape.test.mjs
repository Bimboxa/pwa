import assert from "node:assert/strict";
import { test } from "node:test";

import fitFreehandShape from "./fitFreehandShape.js";

// deterministic wobble
const wobble = (i, amplitude) => amplitude * Math.sin(i * 12.9898) * 0.999;

// Hand-drawn loop along the corners, `step` apart, `noise` off the line.
function traceLoop(corners, { step = 2, noise = 1.5 } = {}) {
  const points = [];
  let k = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % corners.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(length / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      points.push({
        x: a.x + (b.x - a.x) * t + wobble(k++, noise),
        y: a.y + (b.y - a.y) * t + wobble(k++, noise),
      });
    }
  }
  return points;
}

const near = (actual, expected, tolerance, label) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual} vs ${expected}`
  );

const sides = (points) =>
  points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return Math.hypot(q.x - p.x, q.y - p.y);
  });

test("too small a trace is nothing", () => {
  assert.equal(fitFreehandShape({ points: [] }), null);
  assert.equal(
    fitFreehandShape({
      points: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    }),
    null
  );
});

test("rectangle: 4 corners, put back on the frame", () => {
  const points = traceLoop([
    { x: 100, y: 100 },
    { x: 400, y: 104 },
    { x: 398, y: 250 },
    { x: 101, y: 247 },
  ]);
  const result = fitFreehandShape({ points, shape: "RECTANGLE" });
  assert.equal(result.closed, true);
  assert.equal(result.points.length, 4);
  const [a, b, c, d] = sides(result.points);
  near(a, c, 1e-6, "opposite sides");
  near(b, d, 1e-6, "opposite sides");
  near(Math.max(a, b), 300, 8, "length");
  near(Math.min(a, b), 148, 8, "width");
  // axis aligned
  for (const p of result.points) {
    const q = result.points[(result.points.indexOf(p) + 1) % 4];
    assert.ok(Math.abs(q.x - p.x) < 1e-6 || Math.abs(q.y - p.y) < 1e-6);
  }
});

test("rectangle: a clearly tilted one keeps its angle", () => {
  const angle = Math.PI / 6;
  const turn = ({ x, y }) => ({
    x: x * Math.cos(angle) - y * Math.sin(angle),
    y: x * Math.sin(angle) + y * Math.cos(angle),
  });
  const points = traceLoop(
    [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 120 },
      { x: 0, y: 120 },
    ].map(turn),
    { noise: 0.5 }
  );
  const result = fitFreehandShape({ points, shape: "RECTANGLE" });
  const [a, b] = result.points;
  const side = Math.atan2(b.y - a.y, b.x - a.x);
  const delta = ((side - angle) % (Math.PI / 2)) * (180 / Math.PI);
  assert.ok(
    Math.abs(delta) < 3 || Math.abs(Math.abs(delta) - 90) < 3,
    `angle off by ${delta}`
  );
});

test("square: equal sides", () => {
  const points = traceLoop([
    { x: 0, y: 0 },
    { x: 210, y: 0 },
    { x: 210, y: 190 },
    { x: 0, y: 190 },
  ]);
  const result = fitFreehandShape({ points, shape: "SQUARE" });
  const lengths = sides(result.points);
  for (const length of lengths) near(length, 200, 6, "side");
  near(lengths[0], lengths[1], 1e-6, "square");
});

test("circle: centre and radius, arc points", () => {
  const points = [];
  for (let i = 0; i < 180; i++) {
    const t = (i / 180) * 2 * Math.PI;
    const r = 80 + wobble(i, 3);
    points.push({ x: 300 + r * Math.cos(t), y: 200 + r * Math.sin(t) });
  }
  const result = fitFreehandShape({ points, shape: "CIRCLE" });
  assert.equal(result.closed, true);
  assert.deepEqual(
    result.points.map((p) => p.type),
    ["square", "circle", "square", "circle"]
  );
  near(result.points[0].x - result.points[2].x, 160, 4, "diameter");
  near((result.points[0].x + result.points[2].x) / 2, 300, 2, "cx");
  near((result.points[1].y + result.points[3].y) / 2, 200, 2, "cy");
});

test("polyline: one vertex per bend, open", () => {
  const corners = [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    { x: 200, y: 150 },
    { x: 420, y: 150 },
  ];
  const points = traceLoop(corners).slice(0, -1);
  // traceLoop closes the loop: keep the three first runs only
  const open = points.filter((_, i) => i < 100 + 75 + 110);
  const result = fitFreehandShape({ points: open, shape: "POLYLINE" });
  assert.equal(result.closed, false);
  assert.equal(result.points.length, 4);
});

test("polyline: a loop is closed, start listed once", () => {
  const points = traceLoop([
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    { x: 100, y: 160 },
  ]);
  const result = fitFreehandShape({ points, shape: "POLYLINE" });
  assert.equal(result.closed, true);
  assert.equal(result.points.length, 3);
});

test("as drawn: thinned, still close to the trace", () => {
  const points = traceLoop(
    [
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      { x: 300, y: 300 },
    ],
    { noise: 0.3 }
  ).slice(0, 250);
  const result = fitFreehandShape({ points, shape: null });
  assert.equal(result.closed, false);
  assert.ok(result.points.length < points.length / 4);
  assert.ok(result.points.length >= 3);
});

test("unit scales the tolerances", () => {
  const points = traceLoop(
    [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1.5 },
    ],
    { step: 0.02, noise: 0.01 }
  ).slice(0, 175);
  const result = fitFreehandShape({ points, shape: "POLYLINE", unit: 0.01 });
  assert.equal(result.points.length, 3);
});

test("polyline: a curved run becomes an arc, the straight ones stay lines", () => {
  const points = [];
  let k = 0;
  // straight run, then a half circle (radius 100), then a straight run back
  for (let x = 0; x < 200; x += 2) {
    points.push({ x: x + wobble(k++, 1), y: wobble(k++, 1) });
  }
  for (let i = 0; i <= 90; i++) {
    const t = -Math.PI / 2 + (i / 90) * Math.PI;
    const r = 100 + wobble(k++, 1.5);
    points.push({ x: 200 + r * Math.cos(t), y: 100 + r * Math.sin(t) });
  }
  for (let x = 198; x >= 0; x -= 2) {
    points.push({ x: x + wobble(k++, 1), y: 200 + wobble(k++, 1) });
  }
  const result = fitFreehandShape({ points, shape: "POLYLINE" });
  assert.equal(result.closed, false);
  const types = result.points.map((p) => p.type);
  assert.ok(types.includes("circle"), "an arc is detected");
  assert.ok(result.points.length <= 9, `few points: ${result.points.length}`);
  // every arc middle point sits between two vertices, on the circle
  result.points.forEach((p, i) => {
    if (p.type !== "circle") return;
    assert.equal(result.points[i - 1].type, "square");
    assert.equal(result.points[i + 1].type, "square");
    near(Math.hypot(p.x - 200, p.y - 100), 100, 6, "arc on the circle");
  });
  // option off: segments only
  const plain = fitFreehandShape({
    points,
    shape: "POLYLINE",
    detectArcs: false,
  });
  assert.ok(plain.points.every((p) => p.type !== "circle"));
  // ends kept
  near(result.points[0].x, 0, 3, "start");
  near(result.points[result.points.length - 1].y, 200, 3, "end");
});

test("polyline: sharp corners never become arcs", () => {
  const points = traceLoop([
    { x: 0, y: 0 },
    { x: 300, y: 0 },
    { x: 300, y: 200 },
    { x: 0, y: 200 },
  ]);
  const result = fitFreehandShape({ points, shape: "POLYLINE" });
  assert.equal(result.closed, true);
  // a wobbly corner may keep a small chamfer, never an arc
  assert.ok(result.points.length <= 5);
  assert.ok(result.points.every((p) => p.type !== "circle"));
});
