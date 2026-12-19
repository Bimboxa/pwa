import assert from "node:assert/strict";

import computeImageRectification, {
  estimateQuadAspectRatio,
} from "./computeImageRectification.js";
import { applyHomography } from "../../orthophotos/utils/computeQuadHomography.js";

// Pinhole camera looking at a tilted plane: project a 3 x 2 rectangle.
const imageSize = { width: 4000, height: 3000 };
const f = 3200;
function project([X, Y, Z]) {
  // rotation: yaw 35° then pitch 20°
  const yaw = (35 * Math.PI) / 180;
  const pitch = (20 * Math.PI) / 180;
  const x1 = X * Math.cos(yaw) + Z * Math.sin(yaw);
  const z1 = -X * Math.sin(yaw) + Z * Math.cos(yaw);
  const y2 = Y * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = Y * Math.sin(pitch) + z1 * Math.cos(pitch) + 8;
  return {
    x: imageSize.width / 2 + (f * x1) / z2,
    y: imageSize.height / 2 + (f * y2) / z2,
  };
}
const quad = [
  project([-1.5, -1, 0]),
  project([1.5, -1, 0]),
  project([1.5, 1, 0]),
  project([-1.5, 1, 0]),
];

const ratio = estimateQuadAspectRatio(quad, imageSize);
assert.ok(Math.abs(ratio - 1.5) < 0.01, `aspect ratio ${ratio}`);

const result = computeImageRectification({ quad, imageSize });
assert.ok(result);
// the quad lands on the rectangle
const corners = quad.map((p) => applyHomography(result.H, p));
const { rect } = result;
const expected = [
  { x: rect.x, y: rect.y },
  { x: rect.x + rect.width, y: rect.y },
  { x: rect.x + rect.width, y: rect.y + rect.height },
  { x: rect.x, y: rect.y + rect.height },
];
corners.forEach((corner, index) => {
  assert.ok(Math.abs(corner.x - expected[index].x) < 0.01);
  assert.ok(Math.abs(corner.y - expected[index].y) < 0.01);
});
// another point of the plane keeps its metric position (0.5 m right of centre)
const other = applyHomography(result.H, project([0.5, 0.25, 0]));
const pxPerM = rect.width / 3;
assert.ok(Math.abs(other.x - (rect.x + rect.width / 2 + 0.5 * pxPerM)) < 0.5);
assert.ok(Math.abs(other.y - (rect.y + rect.height / 2 + 0.25 * pxPerM)) < 0.5);
assert.ok(result.width <= 2560 && result.height <= 2560);

// frontal photo: no perspective, the drawn proportions are kept
const frontal = [
  { x: 1000, y: 1000 },
  { x: 2000, y: 1000 },
  { x: 2000, y: 1500 },
  { x: 1000, y: 1500 },
];
assert.ok(Math.abs(estimateQuadAspectRatio(frontal, imageSize) - 2) < 1e-6);
const frontalResult = computeImageRectification({ quad: frontal, imageSize });
assert.equal(frontalResult.width, 2560);
assert.equal(frontalResult.height, 1920);

// degenerate quad
assert.equal(
  computeImageRectification({
    quad: [frontal[0], frontal[0], frontal[0], frontal[0]],
    imageSize,
  }),
  null
);
console.log("computeImageRectification OK");
