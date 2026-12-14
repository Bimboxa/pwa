import test from "node:test";
import assert from "node:assert/strict";

import blendLegendLayers, { mixHexColors } from "./blendLegendLayers.js";

test("mixHexColors averages in RGB and skips invalid colors", () => {
  assert.equal(mixHexColors(["#ff0000", "#0000ff"]), "#800080");
  assert.equal(mixHexColors(["#fff", "nope", "#000000"]), "#808080");
});

test("no layer => null", () => {
  assert.equal(blendLegendLayers([]), null);
  assert.equal(blendLegendLayers(null), null);
});

test("single plain layer: its color, no texture", () => {
  const blend = blendLegendLayers([{ color: "#336699", fillType: "SOLID" }]);
  assert.equal(blend.color, "#336699");
  assert.equal(blend.hasSolid, true);
  assert.deepEqual(blend.patterns, []);
});

test("superposition: colors mixed, textures stacked in their own color", () => {
  const blend = blendLegendLayers([
    { color: "#ff0000", fillType: "HATCHING" },
    { color: "#0000ff", fillType: "GRID_PLUS" },
  ]);
  assert.equal(blend.color, "#800080");
  assert.equal(blend.hasSolid, false);
  assert.deepEqual(blend.patterns, [
    { color: "#ff0000", fillType: "HATCHING" },
    { color: "#0000ff", fillType: "GRID_PLUS" },
  ]);
});

test("same texture + color twice is drawn once; unknown type reads SOLID", () => {
  const blend = blendLegendLayers([
    { color: "#ff0000", fillType: "HATCHING" },
    { color: "#ff0000", fillType: "HATCHING" },
    { color: "#00ff00", fillType: "WHATEVER" },
  ]);
  assert.equal(blend.patterns.length, 1);
  assert.equal(blend.hasSolid, true);
});

test("key is stable for the same input and differs with the styles", () => {
  const a = [{ color: "#ff0000", fillType: "HATCHING" }];
  const b = [{ color: "#ff0000", fillType: "GRID_STAR" }];
  assert.equal(blendLegendLayers(a).key, blendLegendLayers(a).key);
  assert.notEqual(blendLegendLayers(a).key, blendLegendLayers(b).key);
});
