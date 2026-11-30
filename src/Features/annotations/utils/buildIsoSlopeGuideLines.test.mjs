import assert from "node:assert/strict";
import { test } from "node:test";

import buildIsoSlopeGuideLines from "./buildIsoSlopeGuideLines.js";
import resolveIsoDrivenGuideLines from "./resolveIsoDrivenGuideLines.js";
import getGuideLinesRampOffsets from "./getGuideLinesRampOffsets.js";

const near = (a, b, eps = 1e-6) =>
  assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

const meterByPx = 0.01; // 400 px = 4 m

// 400 x 100 px band; caps: segment 1 (B-C, right) and segment 3 (D-A, left).
const rect = (hLeft, hRight) => [
  { id: "A", x: 0, y: 0, offsetTop: hLeft },
  { id: "B", x: 400, y: 0, offsetTop: hRight },
  { id: "C", x: 400, y: 100, offsetTop: hRight },
  { id: "D", x: 0, y: 100, offsetTop: hLeft },
];

test("no iso edge: null (plain command)", () => {
  const lines = buildIsoSlopeGuideLines({ points: rect(0, 0), meterByPx });
  assert.equal(lines, null);
});

test("two iso caps: one line, low to high, slope from the heights", () => {
  const lines = buildIsoSlopeGuideLines({
    points: rect(1, 0.2),
    isoHeightSegmentsIdx: [1, 3],
    meterByPx,
  });
  assert.equal(lines.length, 1);
  const [line] = lines;
  // Starts on the LOW iso (right cap), in its middle.
  near(line.axis[0].x, 400);
  near(line.axis[0].y, 50);
  near(line.axis.at(-1).x, 0);
  near(line.axis.at(-1).y, 50);
  near(line.slopePct, 20); // 0.8 m over 4 m
  assert.deepEqual(line.isoStart.pointIds, ["B", "C"]);
  assert.deepEqual(line.isoEnd.pointIds, ["D", "A"]);
});

test("iso caps on the LONG sides: the line still joins the caps", () => {
  const lines = buildIsoSlopeGuideLines({
    points: rect(0, 0).map((p) => ({
      ...p,
      offsetTop: p.y === 0 ? 0 : 0.5,
    })),
    isoHeightSegmentsIdx: [0, 2],
    meterByPx,
  });
  assert.equal(lines.length, 1);
  near(lines[0].axis[0].x, 200);
  near(lines[0].axis[0].y, 0);
  near(lines[0].axis.at(-1).y, 100);
  near(lines[0].slopePct, 50); // 0.5 m over 1 m
});

// Band with an isoHeight inner line E-F at x = 100.
const bandWithInnerIso = ({ hLeft, hMid, hRight, isoIdx }) => ({
  points: [
    { id: "A", x: 0, y: 0, offsetTop: hLeft },
    { id: "E", x: 100, y: 0, offsetTop: hMid },
    { id: "B", x: 400, y: 0, offsetTop: hRight },
    { id: "C", x: 400, y: 100, offsetTop: hRight },
    { id: "F", x: 100, y: 100, offsetTop: hMid },
    { id: "D", x: 0, y: 100, offsetTop: hLeft },
  ],
  innerLines: [
    { id: "l1", points: [{ pointId: "E" }, { pointId: "F" }], isoHeight: true },
  ],
  isoHeightSegmentsIdx: isoIdx,
  meterByPx,
});

test("inner iso line: two lines, two slopes, meeting on the iso middle", () => {
  // segment 2 = B-C (right cap), segment 5 = D-A (left cap)
  const lines = buildIsoSlopeGuideLines(
    bandWithInnerIso({ hLeft: 0, hMid: 0.5, hRight: 0.8, isoIdx: [2, 5] })
  );
  assert.equal(lines.length, 2);
  const [low, high] = lines;
  near(low.axis[0].x, 0);
  near(low.axis.at(-1).x, 100);
  near(low.axis.at(-1).y, 50);
  near(low.slopePct, 50); // 0.5 m over 1 m
  near(high.axis[0].x, 100);
  near(high.axis[0].y, 50);
  near(high.axis.at(-1).x, 400);
  near(high.slopePct, 10); // 0.3 m over 3 m
  assert.deepEqual(low.isoEnd.pointIds, high.isoStart.pointIds);
});

test("free stretch: carries on the neighbour's slope from the iso", () => {
  // Only the left cap + the inner line are iso: the right stretch is free.
  const lines = buildIsoSlopeGuideLines(
    bandWithInnerIso({ hLeft: 0, hMid: 0.5, hRight: 0, isoIdx: [5] })
  );
  assert.equal(lines.length, 2);
  const [constrained, free] = lines;
  near(constrained.slopePct, 50);
  assert.equal(free.isoEnd, undefined);
  near(free.axis[0].x, 100);
  near(free.axis.at(-1).x, 400);
  near(free.slopePct, 50);
});

// Stored lines (resolved pixel points) as the command would write them.
const toGuideLines = (lines) =>
  lines.map((l) => ({
    points: l.axis,
    slopePct: l.slopePct,
    isoStart: l.isoStart,
    ...(l.isoEnd ? { isoEnd: l.isoEnd } : {}),
  }));

test("live link: slopes follow the iso heights, absolute heights kept", () => {
  const shape = bandWithInnerIso({
    hLeft: 0.2,
    hMid: 0.5,
    hRight: 0.8,
    isoIdx: [2, 5],
  });
  const stored = toGuideLines(buildIsoSlopeGuideLines(shape));

  // The user raises the inner iso line to 0.7 m afterwards.
  const points = shape.points.map((p) =>
    p.id === "E" || p.id === "F" ? { ...p, offsetTop: 0.7 } : p
  );
  const resolved = resolveIsoDrivenGuideLines({
    ...shape,
    points,
    guideLines: stored,
  });
  near(resolved[0].slopePct, 50); // 0.2 -> 0.7 over 1 m
  near(resolved[0].startHeight, 0.2);
  near(resolved[1].slopePct, (0.1 / 3) * 100); // 0.7 -> 0.8 over 3 m
  assert.equal(resolved[0].isIsoDriven, true);

  const offsets = getGuideLinesRampOffsets({
    guideLines: resolved,
    polygonPts: points,
    meterByPx,
  });
  near(offsets.get("A"), 0.2); // no rebasing to 0
  near(offsets.get("E"), 0.7);
  near(offsets.get("B"), 0.8);
});

test("the slope starts and stops at the ends of the slope line", () => {
  // A single 10 % line from x = 100 to x = 300 on the 400 px band.
  const offsets = getGuideLinesRampOffsets({
    guideLines: [
      {
        points: [
          { x: 100, y: 50 },
          { x: 300, y: 50 },
        ],
        slopePct: 10,
        startHeight: 1,
      },
    ],
    polygonPts: rect(0, 0),
    meterByPx,
  });
  near(offsets.get("A"), 1); // before the start: start height
  near(offsets.get("B"), 1.2); // after the end: end height
});

test("broken ref: the line falls back on its stored slope", () => {
  const shape = bandWithInnerIso({
    hLeft: 0,
    hMid: 0.5,
    hRight: 0.8,
    isoIdx: [2, 5],
  });
  const stored = toGuideLines(buildIsoSlopeGuideLines(shape));
  const resolved = resolveIsoDrivenGuideLines({
    ...shape,
    isoHeightSegmentsIdx: [],
    innerLines: [],
    guideLines: stored,
  });
  assert.equal(resolved[0].isIsoDriven, undefined);
  assert.equal(resolved[0].isoStart, undefined);
  assert.equal(resolved[0].startHeight, undefined);
  near(resolved[0].slopePct, 50);
});

test("free line resolves with the inherited slope", () => {
  const shape = bandWithInnerIso({
    hLeft: 0,
    hMid: 0.2,
    hRight: 0,
    isoIdx: [5],
  });
  const stored = toGuideLines(buildIsoSlopeGuideLines(shape));
  const resolved = resolveIsoDrivenGuideLines({ ...shape, guideLines: stored });
  near(resolved[1].slopePct, 20);
  assert.equal(resolved[1].isSlopeInherited, true);
  near(resolved[1].startHeight, 0.2);
});
