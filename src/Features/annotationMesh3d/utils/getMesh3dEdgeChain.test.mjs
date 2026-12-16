// node src/Features/annotationMesh3d/utils/getMesh3dEdgeChain.test.mjs
import assert from "node:assert/strict";

import getMesh3dEdgeChain from "./getMesh3dEdgeChain.js";

// Rim of a 24-gon (edges 0 … 23, 15° turns) + one spoke per vertex toward
// the center (edges 24 … 47, another group).
const n = 24;
const points = [...Array(n).keys()].map((i) => {
  const angle = (2 * Math.PI * i) / n;
  return [Math.cos(angle), Math.sin(angle), 0];
});
const center = n;
const edges = [];
const positions = [];
for (let i = 0; i < n; i++) {
  edges.push([i, (i + 1) % n]);
  positions.push(...points[i], ...points[(i + 1) % n]);
}
for (let i = 0; i < n; i++) {
  edges.push([i, center]);
  positions.push(...points[i], 0, 0, 0);
}
const getGroupKey = (index) => (index < n ? "rim" : "spoke");

// 25°: the whole rim, once

{
  const chain = getMesh3dEdgeChain({
    edges,
    positions,
    seedIndex: 5,
    angleDeg: 25,
    getGroupKey,
  });
  assert.equal(chain.length, n);
  assert.equal(new Set(chain).size, n);
  assert.ok(chain.every((index) => index < n));
}

// 10°: the picked piece alone (each vertex is a corner)

assert.deepEqual(
  getMesh3dEdgeChain({
    edges,
    positions,
    seedIndex: 5,
    angleDeg: 10,
    getGroupKey,
  }),
  [5]
);

// a skipped piece cuts the rim: the chain stops on both sides of it

{
  const chain = getMesh3dEdgeChain({
    edges,
    positions,
    seedIndex: 5,
    angleDeg: 25,
    getGroupKey,
    isSkipped: (index) => index === 10,
  });
  assert.equal(chain.length, n - 1);
  assert.ok(!chain.includes(10));
}

// a spoke stays alone: the other spokes turn too much at the center, and the
// rim is another group

assert.deepEqual(
  getMesh3dEdgeChain({
    edges,
    positions,
    seedIndex: 30,
    angleDeg: 25,
    getGroupKey,
  }),
  [30]
);

// a straight line cut in three pieces, with a square corner at its end

{
  const lineEdges = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
  ];
  const linePositions = [0, 0, 0, 1, 0, 0, 1, 0, 0, 2, 0, 0, 2, 0, 0, 3, 0, 0];
  linePositions.push(3, 0, 0, 3, 1, 0);
  assert.deepEqual(
    getMesh3dEdgeChain({
      edges: lineEdges,
      positions: linePositions,
      seedIndex: 1,
      angleDeg: 25,
    }),
    [0, 1, 2]
  );
}

assert.deepEqual(
  getMesh3dEdgeChain({ edges, positions, seedIndex: 999, angleDeg: 25 }),
  []
);

console.log("getMesh3dEdgeChain: ok");
