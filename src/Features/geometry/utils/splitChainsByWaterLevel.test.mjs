import assert from "node:assert/strict";
import { test } from "node:test";

import splitChainsByWaterLevel from "./splitChainsByWaterLevel.js";

// Square room (px). The two walls meeting at P1 rise to an apex there (a
// concrete triangle above the 2 m arase); the two others are flat at 2 m.
const P0 = { x: 0, y: 0 };
const P1 = { x: 100, y: 0 };
const P2 = { x: 100, y: 100 };
const P3 = { x: 0, y: 100 };
const ring = () => [P0, P1, P2, P3, P0];

const wall = (a, b, topA, topB) => ({
  ax: a.x, ay: a.y, bx: b.x, by: b.y,
  padPx: 0, bottomZ: 0, wallHeight: 2, topA, topB,
});
const guides = [
  wall(P0, P1, 2, 4),
  wall(P1, P2, 4, 2),
  wall(P2, P3, 2, 2),
  wall(P3, P0, 2, 2),
];

const run = (overrides) =>
  splitChainsByWaterLevel({
    chains: [ring()],
    waterRel: null,
    guideEdges: guides,
    tolPx: 5,
    fallbackBottomZ: 0,
    fallbackWallHeight: 2,
    passthroughHeight: null,
    ...overrides,
  });

test("water at the arase: no RTP under the slanted wall top", () => {
  const { runs, splitOccurred } = run({ waterRel: 2 });
  assert.equal(splitOccurred, true);
  assert.equal(runs.length, 2);
  const slanted = runs.find((r) => r.chain.includes(P1));
  const flat = runs.find((r) => r.chain.includes(P3));
  assert.deepEqual(
    { height: slanted.height, rtp: slanted.rtpEligible, tops: slanted.tops },
    { height: 2, rtp: false, tops: undefined }
  );
  assert.deepEqual(slanted.chain, [P0, P1, P2]);
  assert.deepEqual(
    { height: flat.height, rtp: flat.rtpEligible },
    { height: 2, rtp: true }
  );
});

test("water above the arase: the wall follows the slanted top up to the water", () => {
  const { runs } = run({ waterRel: 3 });
  assert.equal(runs.length, 2);
  const slanted = runs.find((r) => r.chain.includes(P1));
  assert.equal(slanted.rtpEligible, false);
  assert.deepEqual(slanted.tops, [2, 3, 3, 3, 2]);
  assert.deepEqual(
    slanted.chain.map((p) => [p.x, p.y]),
    [[0, 0], [50, 0], [100, 0], [100, 50], [100, 100]]
  );
  const flat = runs.find((r) => r.chain.includes(P3));
  assert.deepEqual(
    { height: flat.height, rtp: flat.rtpEligible },
    { height: 2, rtp: true }
  );
});

test("no water level: slanted walls are still measured, flat ones pass through", () => {
  const { runs } = run({ passthroughHeight: 2 });
  assert.equal(runs.length, 2);
  const slanted = runs.find((r) => r.chain.includes(P1));
  const flat = runs.find((r) => r.chain.includes(P3));
  assert.deepEqual(
    { height: slanted.height, rtp: slanted.rtpEligible },
    { height: 2, rtp: false }
  );
  assert.deepEqual(
    { height: flat.height, rtp: flat.rtpEligible },
    { height: 2, rtp: true }
  );
});

test("a wall top slanting below the nominal height lowers the wall", () => {
  const low = [wall(P0, P1, 2, 1), wall(P1, P2, 1, 2), guides[2], guides[3]];
  const { runs } = run({ passthroughHeight: 2, guideEdges: low });
  const slanted = runs.find((r) => r.chain.includes(P1));
  assert.deepEqual(slanted.tops, [2, 1, 2]);
  assert.equal(slanted.rtpEligible, false);
});

test("flat guides without water level: strict passthrough", () => {
  const flatGuides = [P0, P1, P2, P3].map((p, i, all) =>
    wall(p, all[(i + 1) % 4], 2, 2)
  );
  const chain = ring();
  const { runs, splitOccurred } = run({
    chains: [chain],
    guideEdges: flatGuides,
    passthroughHeight: 2.5,
  });
  assert.equal(splitOccurred, false);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].chain, chain);
  assert.equal(runs[0].height, 2.5);
  assert.equal(runs[0].rtpEligible, true);
});
