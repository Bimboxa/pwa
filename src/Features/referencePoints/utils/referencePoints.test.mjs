import assert from "node:assert/strict";
import { test } from "node:test";

import getNextReferencePointName from "./getNextReferencePointName.js";
import getReferencePointDropPatch from "./getReferencePointDropPatch.js";
import getReferencePointPxOnBaseMap from "./getReferencePointPxOnBaseMap.js";
import getReferencePointTooltip from "./getReferencePointTooltip.js";
import {
  applyCoordBufferKey,
  applyTypedCoordsToWorld,
  hasTypedCoord,
  parseCoordBuffer,
} from "./referencePointTypedCoords.js";
import {
  formatReferencePointCoords,
  getReferencePointUserCoords,
  getWorldPatchFromUserCoord,
} from "./referencePointUserCoords.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

// --- names

test("first point is R1", () => {
  assert.equal(getNextReferencePointName([]), "R1");
  assert.equal(getNextReferencePointName(undefined), "R1");
});

test("next name follows the highest R<n>, renamed points ignored", () => {
  assert.equal(getNextReferencePointName(["R1", "R2"]), "R3");
  assert.equal(getNextReferencePointName(["R1", "R7", "Angle NO"]), "R8");
  assert.equal(getNextReferencePointName(["Angle NO", "R2 bis"]), "R1");
});

// --- projection on a base map

// 1000 x 500 px plan at 0.01 m / px: 10 m x 5 m.
const horizontal = {
  image: { imageSize: { width: 1000, height: 500 } },
  meterByPx: 0.01,
  orientation: "HORIZONTAL",
  angleDeg: 0,
  position: { x: 0, y: 3, z: 0 },
};

test("a point on a horizontal base map projects on its pixel", () => {
  // centre of the image = base map position
  const centre = getReferencePointPxOnBaseMap({ x: 0, y: 3, z: 0 }, horizontal);
  near(centre.x, 500);
  near(centre.y, 250);
  near(centre.offset, 0);
  // +X world = right of the image, +Z world = down the image
  const px = getReferencePointPxOnBaseMap({ x: 2, y: 3, z: 1 }, horizontal);
  near(px.x, 700);
  near(px.y, 350);
  near(px.offset, 0);
});

test("a point above a horizontal base map keeps its pixel, with an offset", () => {
  const px = getReferencePointPxOnBaseMap({ x: 2, y: 5.5, z: 1 }, horizontal);
  near(px.x, 700);
  near(px.y, 350);
  near(px.offset, 2.5);
});

test("a point projects on a vertical base map (elevation)", () => {
  const vertical = {
    ...horizontal,
    orientation: "VERTICAL",
    position: { x: 0, y: 0, z: 0 },
  };
  // 2 m to the right, 1 m up, 4 m in front of the plane
  const px = getReferencePointPxOnBaseMap({ x: 2, y: 1, z: 4 }, vertical);
  near(px.x, 700);
  near(px.y, 150);
  near(px.offset, 4);
});

test("no projection without a scale or with a broken point", () => {
  assert.equal(
    getReferencePointPxOnBaseMap(
      { x: 0, y: 0, z: 0 },
      { ...horizontal, meterByPx: null }
    ),
    null
  );
  assert.equal(
    getReferencePointPxOnBaseMap({ x: 0, y: NaN, z: 0 }, horizontal),
    null
  );
});

// --- user coordinates (Z up)

test("user coordinates swap Y and Z", () => {
  assert.deepEqual(getReferencePointUserCoords({ x: 1, y: 2, z: 3 }), {
    x: 1,
    y: 3,
    z: 2,
  });
  assert.deepEqual(getWorldPatchFromUserCoord("x", 4), { x: 4 });
  assert.deepEqual(getWorldPatchFromUserCoord("y", 4), { z: 4 });
  assert.deepEqual(getWorldPatchFromUserCoord("z", 4), { y: 4 });
  assert.equal(getWorldPatchFromUserCoord("z", NaN), null);
  assert.equal(
    formatReferencePointCoords({ x: 1, y: 2.5, z: 3 }),
    "X 1,00 · Y 3,00 · Z 2,50"
  );
});

// --- tooltip

test("tooltip tells the name, and the distance of a projected point", () => {
  assert.equal(
    getReferencePointTooltip({ name: "R1" }),
    "Point de repère — R1"
  );
  assert.equal(
    getReferencePointTooltip({ name: "R1" }, { offset: 0 }),
    "Point de repère — R1"
  );
  assert.equal(
    getReferencePointTooltip({ name: "R2" }, { offset: -2.5 }),
    "Point de repère — R2 (projeté, à 2,50 m du plan)"
  );
});

test("dropping a free point moves the point, its distance to the plane kept", () => {
  const patch = getReferencePointDropPatch({
    point: { x: 1, y: 3, z: 2 },
    fromWorld: { x: 1, y: 0, z: 2 },
    toWorld: { x: 4, y: 0, z: 1 },
    baseMapPosition: { x: 10, y: 0, z: 10 },
  });
  assert.deepEqual(patch, {
    target: "REFERENCE_POINT",
    position: { x: 4, y: 3, z: 1 },
  });
});

test("dropping a locked point moves the base map the other way", () => {
  const patch = getReferencePointDropPatch({
    point: { x: 1, y: 0, z: 2, positionLocked: true },
    fromWorld: { x: 1, y: 0, z: 2 },
    toWorld: { x: 4, y: 0, z: 1 },
    baseMapPosition: { x: 10, y: 0, z: 10 },
  });
  assert.deepEqual(patch, {
    target: "BASE_MAP",
    position: { x: 7, y: 0, z: 11 },
  });
});

test("no drop patch on a zero move or a missing input", () => {
  const point = { x: 1, y: 0, z: 2 };
  const at = { x: 1, y: 0, z: 2 };
  assert.equal(
    getReferencePointDropPatch({ point, fromWorld: at, toWorld: at }),
    null
  );
  assert.equal(
    getReferencePointDropPatch({ point, fromWorld: at, toWorld: null }),
    null
  );
});

test("typed coordinate buffers: digits, separator, sign, erase", () => {
  let buffer = "";
  for (const key of ["1", ",", "2", ".", "5"]) {
    buffer = applyCoordBufferKey(buffer, key) ?? buffer;
  }
  assert.equal(buffer, "1.25");
  assert.equal(applyCoordBufferKey(buffer, "-"), "-1.25");
  assert.equal(applyCoordBufferKey("-1.25", "-"), "1.25");
  assert.equal(applyCoordBufferKey(buffer, "Backspace"), "1.2");
  assert.equal(applyCoordBufferKey(buffer, "a"), null);
  assert.equal(parseCoordBuffer("-"), null);
  assert.equal(parseCoordBuffer("-0,8"), -0.8);
});

test("typed user coordinates are forced on the cursor target (Z up)", () => {
  const cursor = { x: 1, y: 2, z: 3 };
  assert.deepEqual(applyTypedCoordsToWorld(cursor, { x: "", y: "7", z: "" }), {
    x: 1,
    y: 2,
    z: 7,
  });
  assert.deepEqual(
    applyTypedCoordsToWorld(cursor, { x: "", y: "", z: "4.5" }),
    { x: 1, y: 4.5, z: 3 }
  );
  assert.equal(hasTypedCoord({ x: "", y: "-", z: "" }), false);
  assert.equal(hasTypedCoord({ x: "0", y: "", z: "" }), true);
});

test("without a cursor target the three coordinates must be typed", () => {
  assert.equal(applyTypedCoordsToWorld(null, { x: "1", y: "2", z: "" }), null);
  assert.deepEqual(applyTypedCoordsToWorld(null, { x: "1", y: "2", z: "3" }), {
    x: 1,
    y: 3,
    z: 2,
  });
});
