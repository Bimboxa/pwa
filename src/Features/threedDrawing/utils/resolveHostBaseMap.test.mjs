import assert from "node:assert/strict";
import { test } from "node:test";

import resolveHostBaseMap from "./resolveHostBaseMap.js";

const plan = {
  id: "PLAN",
  orientation: "HORIZONTAL",
  angleDeg: 0,
  position: { x: 0, y: 0, z: 0 },
  image: { imageSize: { width: 1000, height: 1000 } },
  meterByPx: 0.01,
};
// A section plane standing on the plan, shown as a drawing aid.
const section = {
  id: "SECTION",
  orientation: "VERTICAL",
  angleDeg: 0,
  position: { x: 0, y: 2, z: -1 },
  image: { imageSize: { width: 1000, height: 500 } },
  meterByPx: 0.01,
};
const baseMaps = [plan, section];

// A profile clicked on the section plane: every vertex carries its id.
const profile = [
  { x: -2, y: 0.5 },
  { x: 2, y: 2 },
  { x: 2, y: 3 },
  { x: -2.5, y: 3 },
].map((p) => ({ ...p, z: -1, baseMapId: "SECTION" }));

test("carried base map wins by default", () => {
  const host = resolveHostBaseMap({
    vertices: profile,
    baseMaps,
    preferredBaseMapId: "PLAN",
  });
  assert.equal(host.id, "SECTION");
});

test("preferSelectedBaseMap: the selected base map hosts the shape", () => {
  const host = resolveHostBaseMap({
    vertices: profile,
    baseMaps,
    preferredBaseMapId: "PLAN",
    preferSelectedBaseMap: true,
  });
  assert.equal(host.id, "PLAN");
});

test("preferSelectedBaseMap without a selection: carried base map", () => {
  const host = resolveHostBaseMap({
    vertices: profile,
    baseMaps,
    preferSelectedBaseMap: true,
  });
  assert.equal(host.id, "SECTION");
});

test("preferSelectedBaseMap with a selection out of the list: carried", () => {
  const host = resolveHostBaseMap({
    vertices: profile,
    baseMaps,
    preferredBaseMapId: "HIDDEN",
    preferSelectedBaseMap: true,
  });
  assert.equal(host.id, "SECTION");
});
