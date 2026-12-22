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
  assert.equal(runs.length, 4);
  const xy = (r) => r.chain.map((p) => [p.x, p.y]);
  // emerging part of the triangle: flat at the water level, no RTP
  const capped = runs.find((r) => r.chain.includes(P1));
  assert.deepEqual(
    { height: capped.height, rtp: capped.rtpEligible, tops: capped.tops },
    { height: 3, rtp: false, tops: undefined }
  );
  assert.deepEqual(xy(capped), [[50, 0], [100, 0], [100, 50]]);
  // start of each slope: the wall follows the wall top edge → sloped RTP
  const up = runs.find((r) => r.tops && r.chain[0] === P0);
  assert.deepEqual({ tops: up.tops, rtp: up.rtpEligible }, { tops: [2, 3], rtp: true });
  assert.deepEqual(xy(up), [[0, 0], [50, 0]]);
  const down = runs.find((r) => r.tops && r.chain[r.chain.length - 1] === P2);
  assert.deepEqual({ tops: down.tops, rtp: down.rtpEligible }, { tops: [3, 2], rtp: true });
  // shared split vertices between the sloped and the capped runs
  assert.equal(up.chain[1], capped.chain[0]);
  assert.equal(down.chain[0], capped.chain[2]);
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
  assert.equal(slanted.rtpEligible, true);
});

test("flat guides without water level: the wall stops at a lower wall top", () => {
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
  assert.equal(runs[0].height, 2);
  assert.equal(runs[0].rtpEligible, true);
});

test("flat guides at or above the nominal height: passthrough", () => {
  const flatGuides = [P0, P1, P2, P3].map((p, i, all) =>
    wall(p, all[(i + 1) % 4], 3, 3)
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
});

test("flat guides of two heights without water level: one run per height", () => {
  const stepped = [
    wall(P0, P1, 1, 1),
    wall(P1, P2, 1, 1),
    wall(P2, P3, 2, 2),
    wall(P3, P0, 2, 2),
  ];
  const { runs, splitOccurred } = run({
    guideEdges: stepped,
    passthroughHeight: 2.5,
  });
  assert.equal(splitOccurred, true);
  assert.deepEqual(runs.map((r) => r.height).sort(), [1, 2]);
});
