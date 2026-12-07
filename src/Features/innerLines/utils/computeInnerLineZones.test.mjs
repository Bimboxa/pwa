// Run: node --test src/Features/innerLines/utils/computeInnerLineZones.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
const bundle = await build({
  stdin: {
    contents: `
      export { default as computeInnerLineZones, findInnerLineZoneAt } from "Features/innerLines/utils/computeInnerLineZones";
    `,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  alias: { Features: path.join(root, "src/Features") },
  logLevel: "silent",
});
const { computeInnerLineZones, findInnerLineZoneAt } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// 10 × 6 rectangle.
const square = () => [
  { id: "A", x: 0, y: 0 },
  { id: "B", x: 10, y: 0 },
  { id: "C", x: 10, y: 6 },
  { id: "D", x: 0, y: 6 },
];
const line = (id, a, b, extra = {}) => ({
  id,
  points: [{ pointId: a }, { pointId: b }],
  ...extra,
});
// Closed loop 4..6 × 2..4 in the middle of the rectangle.
const loopPoints = () => [
  { id: "P", x: 4, y: 2 },
  { id: "Q", x: 6, y: 2 },
  { id: "R", x: 6, y: 4 },
  { id: "S", x: 4, y: 4 },
];
const loopLines = () => [
  line("l1", "P", "Q"),
  line("l2", "Q", "R"),
  line("l3", "R", "S"),
  line("l4", "S", "P"),
];
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const sum = (zones) => zones.reduce((acc, z) => acc + z.area, 0);

test("a diagonal gives two zones keyed by their corners", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerLines: [line("l1", "A", "C")],
  });
  assert.equal(zones.length, 2);
  assert.ok(near(sum(zones), 60));
  for (const zone of zones) {
    assert.ok(near(zone.area, 30));
    assert.equal(zone.holes.length, 0);
    assert.equal(zone.cornerIds.length, 3);
    assert.match(zone.key, /^Z:/);
  }
  assert.notEqual(zones[0].key, zones[1].key);
});

test("an isolated closed loop gives the loop and the rest with a hole", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerPoints: loopPoints(),
    innerLines: loopLines(),
  });
  assert.equal(zones.length, 2);
  const inner = zones.find((z) => z.holes.length === 0);
  const rest = zones.find((z) => z.holes.length === 1);
  assert.ok(inner && rest);
  assert.ok(near(inner.area, 4));
  assert.ok(near(rest.area, 56));
  assert.deepEqual([...inner.cornerIds].sort(), ["P", "Q", "R", "S"]);
  assert.deepEqual(
    [...rest.cornerIds].sort(),
    ["A", "B", "C", "D", "P", "Q", "R", "S"]
  );
  assert.equal(findInnerLineZoneAt(zones, { x: 5, y: 3 }), inner);
  assert.equal(findInnerLineZoneAt(zones, { x: 1, y: 1 }), rest);
});

test("a dangling line alone delimits nothing", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerPoints: [{ id: "P", x: 5, y: 3 }],
    innerLines: [line("l1", "A", "P")],
  });
  assert.deepEqual(zones, []);
});

test("a dangling tip and a lone inner point are interior points", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerPoints: [
      { id: "T", x: 2, y: 4 },
      { id: "U", x: 8, y: 1 },
    ],
    innerLines: [line("l1", "A", "C"), line("l2", "D", "T")],
  });
  assert.equal(zones.length, 2);
  assert.ok(near(sum(zones), 60));
  const withTip = zones.find((z) => z.interiorIds.includes("T"));
  const withLone = zones.find((z) => z.interiorIds.includes("U"));
  assert.ok(withTip && withLone);
  assert.notEqual(withTip, withLone);
  assert.ok(!withTip.cornerIds.includes("T"));
});

test("automatic lines do not delimit zones", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerLines: [
      line("l1", "A", "C"),
      line("l2", "B", "D", { isAuto: true }),
    ],
  });
  assert.equal(zones.length, 2);
  assert.deepEqual(
    computeInnerLineZones({
      contour: square(),
      innerLines: [line("l2", "B", "D", { isAuto: true })],
    }),
    []
  );
});

test("keys survive a move and a height change", () => {
  const before = computeInnerLineZones({
    contour: square(),
    innerPoints: loopPoints(),
    innerLines: loopLines(),
  });
  const moved = loopPoints().map((p) => ({
    ...p,
    x: p.x + 0.5,
    offsetTop: 0.3,
  }));
  const after = computeInnerLineZones({
    contour: square(),
    innerPoints: moved,
    innerLines: loopLines(),
  });
  assert.deepEqual(before.map((z) => z.key).sort(), after.map((z) => z.key).sort());
});

test("an opening across two zones is cut out of both", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerPoints: [
      { id: "M", x: 5, y: 0 },
      { id: "N", x: 5, y: 6 },
    ].map((p) => ({ ...p })),
    innerLines: [],
    holes: [],
  });
  assert.deepEqual(zones, []);

  const contour = [
    { id: "A", x: 0, y: 0 },
    { id: "M", x: 5, y: 0 },
    { id: "B", x: 10, y: 0 },
    { id: "C", x: 10, y: 6 },
    { id: "N", x: 5, y: 6 },
    { id: "D", x: 0, y: 6 },
  ];
  const cut = [
    { x: 4, y: 2 },
    { x: 6, y: 2 },
    { x: 6, y: 4 },
    { x: 4, y: 4 },
  ];
  const withCut = computeInnerLineZones({
    contour,
    innerLines: [line("l1", "M", "N")],
    holes: [cut],
  });
  assert.equal(withCut.length, 2);
  for (const zone of withCut) {
    assert.ok(near(zone.area, 28));
    assert.equal(zone.polygons.length, 1);
    // The ring follows the opening, whose vertices are not corners.
    assert.equal(zone.points.length, 8);
    assert.equal(zone.cornerIds.length, 4);
  }

  // An opening covering a whole zone leaves a single zone: nothing to pick.
  const covering = [
    { x: -1, y: -1 },
    { x: 5, y: -1 },
    { x: 5, y: 7 },
    { x: -1, y: 7 },
  ];
  assert.deepEqual(
    computeInnerLineZones({
      contour,
      innerLines: [line("l1", "M", "N")],
      holes: [covering],
    }),
    []
  );
});

test("lines stopping on an opening: the opening closes the zones", () => {
  // Opening 4..6 × 2..4 ; the line M-N was clipped: M-P above, Q-N below.
  const contour = [
    { id: "A", x: 0, y: 0 },
    { id: "M", x: 5, y: 0 },
    { id: "B", x: 10, y: 0 },
    { id: "C", x: 10, y: 6 },
    { id: "N", x: 5, y: 6 },
    { id: "D", x: 0, y: 6 },
  ];
  const cut = [
    { id: "c1", x: 4, y: 2 },
    { id: "c2", x: 6, y: 2 },
    { id: "c3", x: 6, y: 4 },
    { id: "c4", x: 4, y: 4 },
  ];
  const zones = computeInnerLineZones({
    contour,
    innerPoints: [
      { id: "P", x: 5, y: 2 },
      { id: "Q", x: 5, y: 4 },
    ],
    innerLines: [line("l1", "M", "P"), line("l2", "Q", "N")],
    holes: [cut],
  });
  assert.equal(zones.length, 2);
  for (const zone of zones) {
    assert.ok(near(zone.area, 28));
    assert.deepEqual(
      zone.cornerIds.filter((id) => ["P", "Q"].includes(id)).sort(),
      ["P", "Q"]
    );
    assert.ok(!zone.cornerIds.some((id) => /^c\d|^__cut/.test(id)));
    assert.equal(zone.interiorIds.length, 0);
  }
  assert.notEqual(zones[0].key, zones[1].key);

  // An opening floating in a zone is a hole of it, not a zone.
  const floating = computeInnerLineZones({
    contour,
    innerLines: [line("l1", "M", "N")],
    holes: [cut.map((p) => ({ ...p, x: p.x + 3 }))],
  });
  assert.equal(floating.length, 2);
  const holed = floating.find((z) => z.holes.length === 1);
  assert.ok(holed && near(holed.area, 26));
  assert.equal(holed.cornerIds.length, 4);
  assert.equal(findInnerLineZoneAt(floating, { x: 8, y: 3 }), null);
});

test("a seed gives its zone the F: key and the delta", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerPoints: loopPoints(),
    innerLines: loopLines(),
    faceEntries: [
      { id: "e1", seed: { x: 5, y: 3 }, delta: -0.2, side: "TOP" },
    ],
  });
  const inner = zones.find((z) => z.holes.length === 0);
  const rest = zones.find((z) => z.holes.length === 1);
  assert.equal(inner.key, "F:e1");
  assert.equal(inner.delta, -0.2);
  assert.equal(inner.faceEntryId, "e1");
  assert.match(rest.key, /^Z:/);
  assert.equal(rest.delta, 0);
});

test("a loop touching the contour at one vertex stays a separate zone", () => {
  const zones = computeInnerLineZones({
    contour: square(),
    innerPoints: [
      { id: "P", x: 3, y: 2 },
      { id: "Q", x: 2, y: 3 },
    ],
    innerLines: [line("l1", "A", "P"), line("l2", "P", "Q"), line("l3", "Q", "A")],
  });
  assert.equal(zones.length, 2);
  assert.ok(near(sum(zones), 60));
  const small = zones.find((z) => z.cornerIds.length === 3);
  assert.ok(near(small.area, 2.5));
});

test("no inner line, unusable input: no zone", () => {
  assert.deepEqual(computeInnerLineZones({ contour: square() }), []);
  assert.deepEqual(computeInnerLineZones({}), []);
  assert.deepEqual(
    computeInnerLineZones({
      contour: square(),
      innerLines: [line("l1", "A", "ZZ")],
    }),
    []
  );
});
