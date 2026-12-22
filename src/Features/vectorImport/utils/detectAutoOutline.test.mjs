import assert from "node:assert/strict";
import { test } from "node:test";

import detectAutoOutline from "./detectAutoOutline.js";

// meterByPx = 0.01 → 1 cm = 1 px.
const MBP = 0.01;

const flat = (lines) => lines.flatMap(([a, b]) => [...a, ...b]);
const line = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y1],
];
const box = (x0, y0, x1, y1) => [
  line(x0, y0, x1, y0),
  line(x1, y0, x1, y1),
  line(x1, y1, x0, y1),
  line(x0, y1, x0, y0),
];

// Total length of the lines (px).
const totalLength = (lines) =>
  lines.reduce(
    (sum, l) =>
      sum +
      l.points
        .slice(1)
        .reduce(
          (s, p, k) => s + Math.hypot(p.x - l.points[k].x, p.y - l.points[k].y),
          0
        ),
    0
  );

// Point lying on the band side of the first segment of a line, mid thickness.
const bandPoint = (l) => {
  const [p, q] = l.points;
  const len = Math.hypot(q.x - p.x, q.y - p.y);
  const o = (l.strokeWidthCm / 2) * l.stripOrientation;
  return {
    x: (p.x + q.x) / 2 - ((q.y - p.y) / len) * o,
    y: (p.y + q.y) / 2 + ((q.x - p.x) / len) * o,
  };
};

// A 10 m × 8 m building with 20 cm outer walls and a 10 cm partition.
const BUILDING = [
  ...box(0, 0, 1000, 800),
  ...box(20, 20, 980, 780),
  line(500, 20, 500, 780),
  line(510, 20, 510, 780),
];

const onInnerBox = (p) =>
  p.x > 18.5 &&
  p.x < 981.5 &&
  p.y > 18.5 &&
  p.y < 781.5 &&
  (Math.abs(p.x - 20) < 1.5 ||
    Math.abs(p.x - 980) < 1.5 ||
    Math.abs(p.y - 20) < 1.5 ||
    Math.abs(p.y - 780) < 1.5);

test("closed building: one band around it, main line on the inner face", () => {
  const { lines, reason } = detectAutoOutline({
    segments: flat(BUILDING),
    meterByPx: MBP,
  });
  assert.equal(reason, undefined);
  assert.equal(lines.length, 1);
  const [l] = lines;
  assert.equal(l.type, "STRIP");
  assert.equal(l.strokeWidthCm, 20);
  for (const p of l.points) assert.ok(onInnerBox(p), JSON.stringify(p));
  // The band lies in the wall, out of the inner box.
  const b = bandPoint(l);
  assert.ok(b.x < 20 || b.x > 980 || b.y < 20 || b.y > 780, JSON.stringify(b));
  // The four inner sides (the path stays open at one corner).
  assert.ok(totalLength(lines) > 2 * (960 + 760) - 50);
});

test("the partition is not part of the contour", () => {
  const { lines } = detectAutoOutline({
    segments: flat(BUILDING),
    meterByPx: MBP,
  });
  for (const l of lines)
    assert.ok(l.strokeWidthCm === 20, "only the 20 cm outer walls");
});

test("door and window in the facade: the band runs across them", () => {
  // Bottom wall open from x = 300 to 400 (door), top wall from 600 to 750
  // (window drawn with one glazing line).
  const segments = flat([
    line(0, 0, 600, 0),
    line(750, 0, 1000, 0),
    line(1000, 0, 1000, 800),
    line(1000, 800, 400, 800),
    line(300, 800, 0, 800),
    line(0, 800, 0, 0),
    line(20, 20, 600, 20),
    line(750, 20, 980, 20),
    line(980, 20, 980, 780),
    line(980, 780, 400, 780),
    line(300, 780, 20, 780),
    line(20, 780, 20, 20),
    // jambs
    line(300, 780, 300, 800),
    line(400, 780, 400, 800),
    line(600, 0, 600, 20),
    line(750, 0, 750, 20),
    // glazing
    line(600, 10, 750, 10),
  ]);
  const { lines } = detectAutoOutline({ segments, meterByPx: MBP });
  assert.equal(lines.length, 1);
  for (const p of lines[0].points) assert.ok(onInnerBox(p), JSON.stringify(p));
  assert.ok(totalLength(lines) > 2 * (960 + 760) - 50);
});

test("L-shaped building: the re-entrant corner is followed", () => {
  // Outer contour of an L, inner contour 20 cm inside.
  const outer = [
    [0, 0],
    [1000, 0],
    [1000, 400],
    [500, 400],
    [500, 800],
    [0, 800],
  ];
  const inner = [
    [20, 20],
    [980, 20],
    [980, 380],
    [480, 380],
    [480, 780],
    [20, 780],
  ];
  const ring = (pts) => pts.map((p, k) => [p, pts[(k + 1) % pts.length]]);
  const { lines } = detectAutoOutline({
    segments: flat([...ring(outer), ...ring(inner)]),
    meterByPx: MBP,
  });
  assert.equal(lines.length, 1);
  const perimeter = 960 + 360 + 500 + 400 + 460 + 760;
  assert.ok(totalLength(lines) > perimeter - 60, String(totalLength(lines)));
  // Every vertex is a vertex of the inner contour (the end closing the path
  // enters the band of the first wall).
  for (const p of lines[0].points)
    assert.ok(
      inner.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 21),
      JSON.stringify(p)
    );
});

test("two buildings: only the larger one", () => {
  const small = [...box(1500, 0, 1800, 300), ...box(1520, 20, 1780, 280)];
  const { lines } = detectAutoOutline({
    segments: flat([...BUILDING, ...small]),
    meterByPx: MBP,
  });
  assert.ok(lines.length >= 1);
  for (const l of lines)
    for (const p of l.points) assert.ok(p.x < 1100, JSON.stringify(p));
});

test("rect: the building of the zone, and only its walls in the zone", () => {
  const small = [...box(1500, 0, 1800, 300), ...box(1520, 20, 1780, 280)];
  const { lines } = detectAutoOutline({
    segments: flat([...BUILDING, ...small]),
    meterByPx: MBP,
    rect: { x: 1400, y: -100, width: 500, height: 500 },
  });
  assert.ok(lines.length >= 1);
  for (const l of lines)
    for (const p of l.points) assert.ok(p.x > 1400, JSON.stringify(p));
});

test("a frame and dimension lines around the building change nothing", () => {
  const segments = flat([
    ...BUILDING,
    ...box(-500, -500, 1500, 1300),
    line(0, -100, 1000, -100),
    line(0, -120, 0, -10),
    line(1000, -120, 1000, -10),
  ]);
  const { lines } = detectAutoOutline({ segments, meterByPx: MBP });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].strokeWidthCm, 20);
});

test("visible annotations mask the contour", () => {
  const first = detectAutoOutline({ segments: flat(BUILDING), meterByPx: MBP });
  const maskAnnotations = first.lines.map((l, k) => ({
    id: `a${k}`,
    type: "STRIP",
    points: l.points,
    strokeWidth: l.strokeWidthCm,
    strokeWidthUnit: "CM",
    stripOrientation: l.stripOrientation,
  }));
  const second = detectAutoOutline({
    segments: flat(BUILDING),
    meterByPx: MBP,
    maskAnnotations,
  });
  assert.equal(second.lines.length, 0);
  assert.equal(second.reason, "MASKED");
});

test("no closed building", () => {
  const { lines, reason } = detectAutoOutline({
    segments: flat([line(0, 0, 1000, 0), line(0, 20, 1000, 20)]),
    meterByPx: MBP,
  });
  assert.equal(lines.length, 0);
  assert.equal(reason, "NO_OUTLINE");
});
