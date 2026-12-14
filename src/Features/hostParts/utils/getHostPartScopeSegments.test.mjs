// Run: node --test src/Features/hostParts/utils/getHostPartScopeSegments.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

import getHostPartScopeSegments from "./getHostPartScopeSegments.js";

const seg = (key, source, a, b, extra) => ({
  key,
  source,
  startPointId: a,
  endPointId: b,
  ...extra,
});
const segments = [
  seg("c1", "CONTOUR", "a", "b"),
  seg("c2", "CONTOUR", "b", "c"),
  seg("c3", "CONTOUR", "c", "a"),
  seg("h1", "CUT", "d", "e", { cutIndex: 0 }),
  seg("h2", "CUT", "e", "d", { cutIndex: 0 }),
  seg("k1", "CUT", "f", "g", { cutIndex: 1 }),
  seg("l1", "INNER_LINE", "a", "m"),
  seg("l2", "INNER_LINE", "m", "n"),
  seg("l3", "INNER_LINE", "x", "y"),
];
const keys = (key, mode) =>
  getHostPartScopeSegments(segments, key, mode).map((segment) => segment.key);

test("edge scope 2D: segment / continuous / annotation", () => {
  assert.deepEqual(keys("c2", "SEGMENT"), ["c2"]);
  assert.deepEqual(keys("c2", "CONTINUOUS"), ["c2", "c1", "c3"]);
  assert.deepEqual(keys("h2", "CONTINUOUS"), ["h2", "h1"]);
  assert.deepEqual(keys("l2", "CONTINUOUS"), ["l2", "l1"]);
  assert.deepEqual(keys("l3", "CONTINUOUS"), ["l3"]);
  assert.equal(keys("c1", "ANNOTATION").length, segments.length);
  assert.equal(keys("c1", "ANNOTATION")[0], "c1");
  assert.deepEqual(keys("zz", "ANNOTATION"), []);
});
