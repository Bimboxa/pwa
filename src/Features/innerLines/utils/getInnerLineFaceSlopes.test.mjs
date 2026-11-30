// Run: node src/Features/innerLines/utils/getInnerLineFaceSlopes.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);
const bundle = await build({
  stdin: {
    contents: `
      export { default as getInnerLineFaceSlopes } from "Features/innerLines/utils/getInnerLineFaceSlopes";
    `,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  alias: { Features: path.join(root, "src/Features") },
  logLevel: "silent",
});
const { getInnerLineFaceSlopes } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// 10 m × 6 m rectangle at 100 px / m; ridge at 2 m, 3 m from each side.
const meterByPx = 0.01;
const annotation = {
  type: "POLYGON",
  points: [
    { id: "A", x: 0, y: 0 },
    { id: "B", x: 1000, y: 0 },
    { id: "C", x: 1000, y: 600 },
    { id: "D", x: 0, y: 600 },
  ],
  innerPoints: [
    { id: "R1", x: 300, y: 300, offsetTop: 2 },
    { id: "R2", x: 700, y: 300, offsetTop: 2 },
  ],
  innerLines: [
    ["R1", "R2"],
    ["A", "R1"],
    ["D", "R1"],
    ["B", "R2"],
    ["C", "R2"],
  ].map(([a, b], i) => ({
    id: `L${i}`,
    points: [{ pointId: a }, { pointId: b }],
  })),
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test("hip roof: one slope per face, 2 / 3 everywhere, downhill outwards", () => {
  const slopes = getInnerLineFaceSlopes({ annotation, meterByPx });
  assert.equal(slopes.length, 4);
  for (const s of slopes) {
    assert.ok(near(s.slopePct, (2 / 3) * 100, 1e-6), s.slopePct);
    // Downhill points away from the ridge (centre of the roof: 500, 300).
    const outward = (s.x - 500) * s.dirX + (s.y - 300) * s.dirY;
    assert.ok(outward > 0);
  }
  // The front face (A, B, R2, R1) slopes along -y, centred on x = 500.
  const front = slopes.find((s) => s.y < 300 && near(s.x, 500, 1e-6));
  assert.ok(front);
  assert.ok(near(front.dirX, 0) && near(front.dirY, -1));
});

test("flat faces, no line or no scale: nothing", () => {
  const flat = {
    ...annotation,
    innerPoints: annotation.innerPoints.map((p) => ({ ...p, offsetTop: 0 })),
  };
  assert.deepEqual(getInnerLineFaceSlopes({ annotation: flat, meterByPx }), []);
  assert.deepEqual(
    getInnerLineFaceSlopes({
      annotation: { ...annotation, innerLines: [] },
      meterByPx,
    }),
    []
  );
  assert.deepEqual(getInnerLineFaceSlopes({ annotation, meterByPx: 0 }), []);
});
