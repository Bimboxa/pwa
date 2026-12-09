import assert from "node:assert/strict";
import { test } from "node:test";

import filterForeignFootprintsByBaseMapDisplay from "./filterForeignFootprintsByBaseMapDisplay.js";

const host = { id: "host", baseMapId: "main" };
const footprintA = {
  id: "foreign::a",
  isForeignFootprint: true,
  foreignBaseMapId: "openings",
};
const footprintB = {
  id: "foreign::b",
  isForeignFootprint: true,
  foreignBaseMapId: "other",
};
const revolution = {
  id: "revolution::c",
  isForeignFootprint: true,
  isRevolutionFootprint: true,
  foreignBaseMapId: "openings",
};
const annotations = [host, footprintA, footprintB, revolution];

test("drops the footprints of a base map whose annotations are off", () => {
  const { kept, dropped } = filterForeignFootprintsByBaseMapDisplay(
    annotations,
    new Set(["openings"])
  );
  assert.deepEqual(kept, [host, footprintB, revolution]);
  assert.deepEqual(dropped, [footprintA]);
  assert.equal(kept[0], host);
});

test("keeps the list as is when nothing is dropped", () => {
  for (const set of [null, new Set(), new Set(["elsewhere"])]) {
    const { kept, dropped } = filterForeignFootprintsByBaseMapDisplay(
      annotations,
      set
    );
    assert.equal(kept, annotations);
    assert.equal(dropped.length, 0);
  }
});

test("passes a missing list through", () => {
  const { kept, dropped } = filterForeignFootprintsByBaseMapDisplay(
    undefined,
    new Set(["openings"])
  );
  assert.equal(kept, undefined);
  assert.equal(dropped.length, 0);
});
