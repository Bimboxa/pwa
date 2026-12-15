import assert from "node:assert/strict";
import { test } from "node:test";

import detectColorZones from "./detectColorZones.js";

const WIDTH = 400;
const HEIGHT = 300;
const PINK = [231, 111, 192];
const GREY = [120, 120, 120];

function blank() {
  return {
    width: WIDTH,
    height: HEIGHT,
    data: new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255),
  };
}

function paint(imageData, x, y, [r, g, b]) {
  if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) return;
  const i = (y * WIDTH + x) * 4;
  imageData.data[i] = r;
  imageData.data[i + 1] = g;
  imageData.data[i + 2] = b;
}

function fillRect(imageData, [x0, y0, x1, y1], color) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) paint(imageData, x, y, color);
}

// Rectangle [x0, y0, x1, y1) hatched at 45° every `step` px, with an outline.
function hatchedRect(imageData, [x0, y0, x1, y1], step = 12, outline = true) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const border =
        outline && (x < x0 + 2 || x >= x1 - 2 || y < y0 + 2 || y >= y1 - 2);
      if (border || (x + y) % step < 2) paint(imageData, x, y, PINK);
    }
  }
}

function bbox(points) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function assertBbox(points, expected, tolerance = 2) {
  bbox(points).forEach((v, i) =>
    assert.ok(
      Math.abs(v - expected[i]) <= tolerance,
      `bbox ${bbox(points)} vs ${expected}`
    )
  );
}

test("two hatched rooms split by a wall narrower than the hatch step", () => {
  const imageData = blank();
  hatchedRect(imageData, [40, 40, 180, 240]);
  hatchedRect(imageData, [188, 40, 340, 240]);
  // grey wall and text: not part of the colour
  fillRect(imageData, [181, 40, 187, 240], GREY);
  fillRect(imageData, [80, 120, 130, 126], GREY);

  // click between two hatch strokes: the colour is picked nearby
  const { zones, color } = detectColorZones({
    imageData,
    seed: { x: 100, y: 101 },
    hatched: true,
  });
  assert.equal(color, "#e76fc0");
  assert.equal(zones.length, 2);
  const sorted = zones.sort((a, b) => bbox(a.points)[0] - bbox(b.points)[0]);
  assertBbox(sorted[0].points, [40, 40, 180, 240]);
  assertBbox(sorted[1].points, [188, 40, 340, 240]);
  assert.equal(sorted[0].points.length, 4);
});

test("hatched zone without outline, with a hole", () => {
  const imageData = blank();
  hatchedRect(imageData, [40, 40, 340, 240], 12, false);
  fillRect(imageData, [150, 100, 230, 180], [255, 255, 255]);

  const { zones } = detectColorZones({
    imageData,
    seed: { x: 60, y: 60 },
    hatched: true,
  });
  assert.equal(zones.length, 1);
  assertBbox(zones[0].points, [40, 40, 340, 240], 6);
  assert.equal(zones[0].cuts.length, 1);
  assertBbox(zones[0].cuts[0].points, [150, 100, 230, 180], 8);
});

test("plain zones ignore the strokes of the same colour", () => {
  const imageData = blank();
  fillRect(imageData, [40, 40, 160, 140], PINK);
  fillRect(imageData, [220, 150, 360, 260], PINK);
  fillRect(imageData, [40, 200, 200, 202], PINK); // a stroke

  const { zones } = detectColorZones({
    imageData,
    seed: { x: 100, y: 90 },
    hatched: false,
  });
  assert.equal(zones.length, 2);
  const sorted = zones.sort((a, b) => bbox(a.points)[0] - bbox(b.points)[0]);
  assertBbox(sorted[0].points, [40, 40, 160, 140]);
  assertBbox(sorted[1].points, [220, 150, 360, 260]);
});

test("reasons", () => {
  const imageData = blank();
  assert.equal(
    detectColorZones({ imageData, seed: { x: 50, y: 50 } }).reason,
    "NO_COLOR"
  );
  fillRect(imageData, [40, 40, 160, 140], PINK);
  assert.equal(
    detectColorZones({ imageData, seed: { x: 100, y: 90 }, hatched: true })
      .reason,
    "NO_HATCH"
  );
});

test("rooms: two rooms linked by a door come out apart and rectilinear", () => {
  const imageData = blank();
  // one hatched zone: two rooms and the 10 px door between them (1 px = 5 cm)
  hatchedRect(imageData, [40, 40, 180, 240], 12, false);
  hatchedRect(imageData, [200, 40, 340, 240], 12, false);
  hatchedRect(imageData, [180, 120, 200, 130], 12, false);

  const merged = detectColorZones({
    imageData,
    seed: { x: 60, y: 60 },
    hatched: true,
  });
  assert.equal(merged.zones.length, 1);

  const { zones } = detectColorZones({
    imageData,
    seed: { x: 60, y: 60 },
    hatched: true,
    rooms: true,
    meterByPx: 0.05,
  });
  assert.equal(zones.length, 2);
  const sorted = zones.sort((a, b) => bbox(a.points)[0] - bbox(b.points)[0]);
  assertBbox(sorted[0].points, [40, 40, 180, 240], 6);
  assertBbox(sorted[1].points, [200, 40, 340, 240], 6);
  for (const zone of sorted) {
    zone.points.forEach((p, i) => {
      const q = zone.points[(i + 1) % zone.points.length];
      assert.ok(p.x === q.x || p.y === q.y, "rectilinear side");
    });
  }
  // apart: the right side of the first one stays left of the second one
  assert.ok(bbox(sorted[0].points)[2] < bbox(sorted[1].points)[0]);
});

test("rooms: the closed outline is the polygon, narrow recess included", () => {
  const imageData = blank();
  // room 140 x 200 px with a recess 10 px wide (0.5 m at 5 cm / px) on its
  // right side, one closed outline around the whole
  const inside = (x, y) =>
    (x >= 40 && x < 180 && y >= 40 && y < 240) ||
    (x >= 180 && x < 260 && y >= 100 && y < 110);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!inside(x, y)) continue;
      const border =
        !inside(x - 2, y) ||
        !inside(x + 2, y) ||
        !inside(x, y - 2) ||
        !inside(x, y + 2);
      if (border || (x + y) % 12 < 2) paint(imageData, x, y, PINK);
    }
  }

  const { zones } = detectColorZones({
    imageData,
    seed: { x: 60, y: 60 },
    hatched: true,
    rooms: true,
    meterByPx: 0.05,
  });
  assert.equal(zones.length, 1);
  assertBbox(zones[0].points, [40, 40, 260, 240], 3);
  assert.equal(zones[0].points.length, 8);
});

test("a band without hatch splits the zone, even without outline", () => {
  const imageData = blank();
  // two hatched rooms without outline, 6 px apart (hatch step: 12 px)
  hatchedRect(imageData, [40, 40, 180, 240], 12, false);
  hatchedRect(imageData, [186, 40, 340, 240], 12, false);

  for (const rooms of [false, true]) {
    const { zones } = detectColorZones({
      imageData,
      seed: { x: 60, y: 60 },
      hatched: true,
      rooms,
      meterByPx: 0.05,
    });
    assert.equal(zones.length, 2, `rooms: ${rooms}`);
    const sorted = zones.sort((a, b) => bbox(a.points)[0] - bbox(b.points)[0]);
    assert.ok(bbox(sorted[0].points)[2] <= 182, `rooms: ${rooms}`);
    assert.ok(bbox(sorted[1].points)[0] >= 184, `rooms: ${rooms}`);
  }
});

test("rooms: a small step of the outline (20 cm) is kept", () => {
  const imageData = blank();
  // staircase side: the right side steps out by 8 px (20 cm at 2.5 cm / px)
  const inside = (x, y) =>
    x >= 40 && y >= 40 && y < 240 && x < (y < 140 ? 180 : 188);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (!inside(x, y)) continue;
      const border =
        !inside(x - 2, y) ||
        !inside(x + 2, y) ||
        !inside(x, y - 2) ||
        !inside(x, y + 2);
      if (border || (x + y) % 12 < 2) paint(imageData, x, y, PINK);
    }
  }

  const { zones } = detectColorZones({
    imageData,
    seed: { x: 60, y: 60 },
    hatched: true,
    rooms: true,
    meterByPx: 0.025,
  });
  assert.equal(zones.length, 1);
  assert.deepEqual(
    zones[0].points
      .map((p) => [p.x, p.y])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    [
      [40, 40],
      [40, 240],
      [180, 40],
      [180, 140],
      [188, 140],
      [188, 240],
    ]
  );
});
