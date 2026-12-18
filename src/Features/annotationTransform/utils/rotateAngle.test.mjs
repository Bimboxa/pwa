import assert from "node:assert/strict";
import { test } from "node:test";

import { clampMouseAngleDeg, unwrapMouseAngleDeg } from "./rotateAngle.js";

test("the mouse angle is continuous across the half turn", () => {
  assert.equal(unwrapMouseAngleDeg(30, null), 30);
  assert.equal(unwrapMouseAngleDeg(-179, 179), 181);
  assert.equal(unwrapMouseAngleDeg(179, -179), -181);
  assert.equal(unwrapMouseAngleDeg(-10, 340), 350);
  // Turning back unwinds the same way.
  assert.equal(unwrapMouseAngleDeg(170, 181), 170);
});

test("the mouse angle holds on the full turn", () => {
  assert.equal(clampMouseAngleDeg(unwrapMouseAngleDeg(5, 358)), 360);
  assert.equal(clampMouseAngleDeg(unwrapMouseAngleDeg(-5, -358)), -360);
  assert.equal(clampMouseAngleDeg(181), 181);
  // Past two turns the unwrapped angle drops a turn: still held on 360,
  // and never more than one turn to unwind on the way back.
  assert.equal(unwrapMouseAngleDeg(10, 715), 370);
  let acc = 0;
  for (let step = 1; step <= 300; step++) {
    const raw = ((((step * 10 + 180) % 360) + 360) % 360) - 180;
    acc = unwrapMouseAngleDeg(raw, acc);
    assert.ok(acc <= 720 && acc >= 0);
    if (step >= 36) assert.equal(clampMouseAngleDeg(acc), 360);
  }
});
