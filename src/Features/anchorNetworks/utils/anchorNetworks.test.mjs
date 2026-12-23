import assert from "node:assert/strict";
import { test } from "node:test";

import computeAnchorNetworkMove, {
  getAnchorNetworkMovingIndexes,
  getAnchorNetworkMovingSide,
} from "./computeAnchorNetworkMove.js";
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
  assert.equal(getAnchorNetworkMovingSide(points, 1), "BEFORE");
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
  assert.equal(getAnchorNetworkMovingSide(points, 2), "AFTER");
  assert.equal(getAnchorNetworkMovingSide(chain, 2), "AFTER");
  // the lock of the dragged point itself is not read
  assert.equal(getAnchorNetworkMovingSide(points, 0), "AFTER");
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
