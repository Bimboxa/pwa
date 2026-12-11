import assert from "node:assert/strict";
import { test } from "node:test";

import resolveZoneExtrusion from "./resolveZoneExtrusion.js";

const zones = [
  { key: "ring", delta: 0, side: "TOP" },
  { key: "core", delta: 0, side: "TOP" },
];

test("a zone pulled up from a flat sheet becomes a solid", () => {
  const result = resolveZoneExtrusion({
    zones,
    zoneKey: "ring",
    value: 0.5,
    height: 0,
    canSetHeight: true,
  });
  assert.equal(result.height, 0.5);
  assert.deepEqual(result.deltas, [{ key: "core", delta: -0.5 }]);
});

test("a zone pushed down, a prism, a locked height: the zone alone", () => {
  const down = resolveZoneExtrusion({
    zones,
    zoneKey: "core",
    value: -0.2,
    height: 0,
    canSetHeight: true,
  });
  assert.equal(down.height, null);
  assert.deepEqual(down.deltas, [{ key: "core", delta: -0.2 }]);
  const prism = resolveZoneExtrusion({
    zones,
    zoneKey: "ring",
    value: 0.5,
    height: 1,
    canSetHeight: true,
  });
  assert.equal(prism.height, null);
  assert.deepEqual(prism.deltas, [{ key: "ring", delta: 0.5 }]);
  const locked = resolveZoneExtrusion({
    zones,
    zoneKey: "ring",
    value: 0.5,
    height: 0,
    canSetHeight: false,
  });
  assert.equal(locked.height, null);
});

test("no move, unknown zone", () => {
  const same = resolveZoneExtrusion({
    zones,
    zoneKey: "ring",
    value: 0,
    height: 0,
    canSetHeight: true,
  });
  assert.deepEqual(same, { height: null, deltas: [] });
  assert.equal(
    resolveZoneExtrusion({ zones, zoneKey: "x", value: 1, height: 0 }),
    null
  );
});
