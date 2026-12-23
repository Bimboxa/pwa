import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getAnchorNetworkPath,
  getAnchorNetworkSegments,
} from "./anchorNetworkGraph.js";
import computeAnchorNetworkMove, {
  getAnchorNetworkMoveSetup,
  getAnchorNetworkMovingIndexes,
} from "./computeAnchorNetworkMove.js";
import mergeAnchorNetworkDraw, {
  buildAnchorNetworkDraw,
} from "./mergeAnchorNetworkDraw.js";
import getAnchorNetworkConnections, {
  getConnectedAnnotationIds,
  getConnectedPointMoves,
} from "./getAnchorNetworkConnections.js";
import getNextAnchorNetworkName from "./getNextAnchorNetworkName.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

const chain = [
  { id: "a", x: 0, y: 0 },
  { id: "b", x: 10, y: 0 },
  { id: "c", x: 20, y: 0 },
  { id: "d", x: 20, y: 10 },
];

test("first point: the whole network is translated", () => {
  const next = computeAnchorNetworkMove({
    points: chain,
    index: 0,
    target: { x: 5, y: 3 },
  });
  next.forEach((p, i) => {
    near(p.x, chain[i].x + 5);
    near(p.y, chain[i].y + 3);
  });
});

test("points before the moved one stay, same objects", () => {
  const next = computeAnchorNetworkMove({
    points: chain,
    index: 2,
    target: { x: 25, y: 5 },
  });
  assert.equal(next[0], chain[0]);
  assert.equal(next[1], chain[1]);
});

test("points after follow as a rigid arm (quarter turn)", () => {
  // b turns a quarter around a: (10, 0) → (0, 10)
  const next = computeAnchorNetworkMove({
    points: chain,
    index: 1,
    target: { x: 0, y: 10 },
  });
  near(next[1].x, 0);
  near(next[1].y, 10);
  // c was 10 further along the arm
  near(next[2].x, 0);
  near(next[2].y, 20);
  // d was 10 on the "left" of c
  near(next[3].x, -10);
  near(next[3].y, 20);
});

test("stretching the arm translates the block without turning it", () => {
  const next = computeAnchorNetworkMove({
    points: chain,
    index: 1,
    target: { x: 15, y: 0 },
  });
  near(next[2].x, 25);
  near(next[2].y, 0);
  near(next[3].x, 25);
  near(next[3].y, 10);
});

test("distances inside the carried block are kept", () => {
  const next = computeAnchorNetworkMove({
    points: chain,
    index: 1,
    target: { x: 3, y: -7 },
  });
  near(Math.hypot(next[2].x - next[1].x, next[2].y - next[1].y), 10);
  near(Math.hypot(next[3].x - next[2].x, next[3].y - next[2].y), 10);
});

const annotations = [
  {
    id: "A1",
    points: [
      { id: "p1", x: 10, y: 0 },
      { id: "p2", x: 20.2, y: 0.1 },
      { id: "p3", x: 50, y: 50 },
    ],
    cuts: [{ points: [{ id: "p4", x: 20, y: 10 }] }],
  },
  { id: "A2", points: [{ id: "p5", x: 99, y: 99 }] },
];

test("connections: vertices lying on the network points (cuts included)", () => {
  const connections = getAnchorNetworkConnections({
    points: chain,
    annotations,
  });
  assert.deepEqual(
    connections.map((c) => [c.pointId, c.index]),
    [
      ["p1", 1],
      ["p2", 2],
      ["p4", 3],
    ]
  );
  assert.deepEqual(
    [
      ...getConnectedAnnotationIds({
        networks: [{ points: chain }],
        annotations,
      }),
    ],
    ["A1"]
  );
});

test("locked point after: the points before follow, the ones after stay", () => {
  const points = chain.map((p, i) => (i === 3 ? { ...p, locked: true } : p));
  // b turns a quarter around c: (10, 0) → (20, -10)
  const next = computeAnchorNetworkMove({
    points,
    index: 1,
    target: { x: 20, y: -10 },
  });
  assert.equal(next[2], points[2]);
  assert.equal(next[3], points[3]);
  near(next[1].x, 20);
  near(next[1].y, -10);
  // a was 10 further from c along the arm
  near(next[0].x, 20);
  near(next[0].y, -20);
  assert.deepEqual(
    [...getAnchorNetworkMovingIndexes(points, 1)].sort(),
    [0, 1]
  );
});

test("locked points on both sides: the dragged point moves alone", () => {
  const points = chain.map((p, i) =>
    i === 0 || i === 3 ? { ...p, locked: true } : p
  );
  const next = computeAnchorNetworkMove({
    points,
    index: 1,
    target: { x: 12, y: 4 },
  });
  assert.equal(next[0], points[0]);
  assert.equal(next[2], points[2]);
  assert.equal(next[3], points[3]);
  near(next[1].x, 12);
  assert.deepEqual([...getAnchorNetworkMovingIndexes(points, 1)], [1]);
});

test("locked point before (or none): the points after follow", () => {
  const points = chain.map((p, i) => (i === 0 ? { ...p, locked: true } : p));
  const sorted = (set) => [...set].sort();
  assert.deepEqual(sorted(getAnchorNetworkMovingIndexes(points, 2)), [2, 3]);
  assert.deepEqual(sorted(getAnchorNetworkMovingIndexes(chain, 2)), [2, 3]);
  // the lock of the dragged point itself is not read
  assert.deepEqual(
    sorted(getAnchorNetworkMovingIndexes(points, 0)),
    [0, 1, 2, 3]
  );
  // last point of a chain without lock: it moves alone
  assert.deepEqual(sorted(getAnchorNetworkMovingIndexes(chain, 3)), [3]);
});

test("moves: connected vertices land on their network point", () => {
  const connections = getAnchorNetworkConnections({
    points: chain,
    annotations,
  });
  const after = computeAnchorNetworkMove({
    points: chain,
    index: 2,
    target: { x: 20, y: -5 },
  });
  const moves = getConnectedPointMoves({ before: chain, after, connections });
  assert.equal(moves.p1, undefined); // before the moved point
  near(moves.p2.x, 20);
  near(moves.p2.y, -5);
  near(moves.p4.x, after[3].x);
  near(moves.p4.y, after[3].y);
});

test("names", () => {
  assert.equal(getNextAnchorNetworkName([]), "Réseau 1");
  assert.equal(getNextAnchorNetworkName(["Réseau 2", "Façade"]), "Réseau 3");
});

// --- graph -----------------------------------------------------------------

test("segments: a stored chain has its consecutive pairs", () => {
  assert.deepEqual(getAnchorNetworkSegments({ points: chain }), [
    { a: "a", b: "b" },
    { a: "b", b: "c" },
    { a: "c", b: "d" },
  ]);
});

test("graph move: a locked branch stays, the free branches follow", () => {
  // T: a — b — c, and b — e ; a locked
  const points = [
    { id: "a", x: 0, y: 0, locked: true },
    { id: "b", x: 10, y: 0 },
    { id: "c", x: 20, y: 0 },
    { id: "e", x: 10, y: 10 },
  ];
  const segments = [
    { a: "a", b: "b" },
    { a: "b", b: "c" },
    { a: "b", b: "e" },
  ];
  const setup = getAnchorNetworkMoveSetup(points, 1, segments);
  assert.deepEqual([...setup.moving].sort(), [1, 2, 3]);
  assert.equal(setup.pivot, 0);
  // quarter turn of b around a
  const next = computeAnchorNetworkMove({
    points,
    segments,
    index: 1,
    target: { x: 0, y: 10 },
  });
  assert.equal(next[0], points[0]);
  near(next[2].x, 0);
  near(next[2].y, 20);
  near(next[3].x, -10);
  near(next[3].y, 10);
});

test("graph move: a point of a closed loop with a lock moves alone", () => {
  const draw = buildAnchorNetworkDraw(
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
    { closed: true }
  );
  assert.equal(draw.segments.length, 4);
  const points = draw.points.map((p, i) => ({
    ...p,
    id: `p${i}`,
    locked: i === 0,
  }));
  const segments = draw.segments.map((s) => ({ a: `p${s.a}`, b: `p${s.b}` }));
  assert.deepEqual(
    [...getAnchorNetworkMovingIndexes(points, 2, segments)],
    [2]
  );
});

test("draw: a circle is two arcs", () => {
  const draw = buildAnchorNetworkDraw(
    [
      { x: 10, y: 0, type: "square" },
      { x: 0, y: 10, type: "circle" },
      { x: -10, y: 0, type: "square" },
      { x: 0, y: -10, type: "circle" },
    ],
    { closed: true }
  );
  assert.deepEqual(draw.segments, [
    { a: 0, b: 2, via: 1 },
    { a: 2, b: 0, via: 3 },
  ]);
  const points = draw.points.map((p, i) => ({ ...p, id: i }));
  assert.equal(
    getAnchorNetworkPath(points, draw.segments),
    "M 10 0 A 10 10 0 0 1 -10 0 A 10 10 0 0 1 10 0"
  );
});

// --- merge -----------------------------------------------------------------

const makeIds = () => {
  let n = 0;
  return () => `n${(n += 1)}`;
};
const network = (id, points) => ({
  id,
  points,
  segments: getAnchorNetworkSegments({ points }),
});
const drawOf = (...xy) =>
  buildAnchorNetworkDraw(xy.map(([x, y]) => ({ x, y })));
const hasSegment = (segments, a, b) =>
  segments.some((s) => (s.a === a && s.b === b) || (s.a === b && s.b === a));

test("merge: a line meeting no network is a new network", () => {
  const merged = mergeAnchorNetworkDraw({
    networks: [network("N1", chain)],
    draw: drawOf([0, 50], [10, 50]),
    createId: makeIds(),
  });
  assert.deepEqual(merged.networkIds, []);
  assert.equal(merged.points.length, 2);
  assert.deepEqual(merged.segments, [{ a: "n1", b: "n2" }]);
});

test("merge: a line starting on a network point joins the network", () => {
  const merged = mergeAnchorNetworkDraw({
    networks: [network("N1", chain)],
    draw: drawOf([10, 0], [10, -20]),
    createId: makeIds(),
  });
  assert.deepEqual(merged.networkIds, ["N1"]);
  assert.equal(merged.points.length, 5);
  assert.equal(merged.points[1], chain[1]);
  assert.equal(merged.segments.length, 4);
  assert.ok(hasSegment(merged.segments, "b", "n1"));
});

test("merge: a line ending on a segment cuts it there", () => {
  const merged = mergeAnchorNetworkDraw({
    networks: [network("N1", chain)],
    draw: drawOf([5, 30], [5, 0]),
    createId: makeIds(),
  });
  assert.deepEqual(merged.networkIds, ["N1"]);
  assert.ok(!hasSegment(merged.segments, "a", "b"));
  assert.ok(hasSegment(merged.segments, "a", "n2"));
  assert.ok(hasSegment(merged.segments, "n2", "b"));
  assert.ok(hasSegment(merged.segments, "n1", "n2"));
});

test("merge: crossing lines are cut at the crossing", () => {
  const merged = mergeAnchorNetworkDraw({
    networks: [network("N1", chain)],
    draw: drawOf([5, -5], [5, 5]),
    createId: makeIds(),
  });
  assert.deepEqual(merged.networkIds, ["N1"]);
  const cross = merged.points.find((p) => p.isNew && p.y === 0);
  assert.equal(cross.x, 5);
  assert.ok(hasSegment(merged.segments, "a", cross.id));
  assert.ok(hasSegment(merged.segments, cross.id, "b"));
  // 3 of the chain + 1 cut + 2 halves of the drawn line
  assert.equal(merged.segments.length, 6);
});

test("merge: a line meeting two networks makes them one", () => {
  const other = [
    { id: "x", x: 0, y: 40 },
    { id: "y", x: 30, y: 40 },
  ];
  const merged = mergeAnchorNetworkDraw({
    networks: [network("N1", chain), network("N2", other)],
    draw: drawOf([20, 10], [20, 40]),
    createId: makeIds(),
  });
  assert.deepEqual(merged.networkIds, ["N1", "N2"]);
  // d is shared, (20, 40) cuts x — y
  assert.equal(merged.points.filter((p) => p.isNew).length, 1);
  assert.ok(hasSegment(merged.segments, "d", "n1"));
  assert.ok(hasSegment(merged.segments, "x", "n1"));
  assert.ok(hasSegment(merged.segments, "n1", "y"));
});

test("merge: a network point lying on the drawn line is shared", () => {
  const merged = mergeAnchorNetworkDraw({
    networks: [network("N1", chain)],
    draw: drawOf([20, 30], [20, -10]),
    createId: makeIds(),
  });
  assert.deepEqual(merged.networkIds, ["N1"]);
  assert.ok(hasSegment(merged.segments, "n1", "d"));
  assert.ok(hasSegment(merged.segments, "c", "n2"));
  // c — d already exists: 3 of the chain + the 2 new ends
  assert.equal(merged.segments.length, 5);
});
