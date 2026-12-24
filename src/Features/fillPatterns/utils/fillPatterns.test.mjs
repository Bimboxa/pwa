// Run: node --test src/Features/fillPatterns/utils/fillPatterns.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

import BUILT_IN_FILL_PATTERNS from "../data/builtInFillPatterns.js";
import parsePatFile from "./parsePatFile.js";
import sanitizeFillPattern from "./sanitizeFillPattern.js";
import getFillPatternTiles from "./getFillPatternTiles.js";
import getFillPatternHatchLines from "./getFillPatternHatchLines.js";

// Every dash of a PAT line family falling in a window, as [x1, y1, x2, y2]
// (reference implementation of the PAT model, by brute force).
function getFamilyDashes(line, min, max) {
  const angle = (line.angle * Math.PI) / 180;
  const d = [Math.cos(angle), Math.sin(angle)];
  const n = [-d[1], d[0]];
  const period = line.dashes.reduce((sum, dash) => sum + Math.abs(dash), 0);
  const result = [];
  const reach = (max - min) * 3;
  const rows = Math.ceil(reach / line.dy);
  for (let row = -rows; row <= rows; row++) {
    const ox = line.x + row * (line.dx * d[0] + line.dy * n[0]);
    const oy = line.y + row * (line.dx * d[1] + line.dy * n[1]);
    const steps = Math.ceil(reach / period) + Math.abs(row) * 2;
    for (let step = -steps; step <= steps; step++) {
      let cursor = step * period;
      for (const dash of line.dashes) {
        if (dash >= 0) {
          const a = [ox + cursor * d[0], oy + cursor * d[1]];
          const b = [a[0] + dash * d[0], a[1] + dash * d[1]];
          const inside = [a, b].every((p) =>
            p.every((v) => v > min - 1e-6 && v < max + 1e-6)
          );
          if (inside) result.push([...a, ...b]);
        }
        cursor += Math.abs(dash);
      }
    }
  }
  return result;
}

const key = (segment) =>
  segment.map((v) => (Math.round(v * 1e3) / 1e3 + 0).toFixed(3)).join(",");

test("built-in patterns are valid and have unique DXF-safe keys", () => {
  const keys = new Set();
  for (const pattern of BUILT_IN_FILL_PATTERNS) {
    assert.match(pattern.key, /^[A-Z0-9_-]{1,31}$/);
    assert.ok(!keys.has(pattern.key));
    keys.add(pattern.key);
    const sanitized = sanitizeFillPattern(pattern);
    assert.equal(sanitized.lines.length, pattern.lines.length, pattern.key);
  }
});

test("the PAT lines of the concrete pattern draw exactly its tile", () => {
  const pattern = BUILT_IN_FILL_PATTERNS.find((p) => p.key === "KRTO_BETON");
  const { size, segments, dots } = pattern.tile;
  const expected = [
    ...segments.map(key),
    ...dots.map(([x, y]) => key([x, y, x, y])),
  ].sort();
  const drawn = pattern.lines
    .flatMap((line) => getFamilyDashes(line, 0, size))
    .map(key)
    .sort();
  assert.deepEqual(drawn, expected);
});

test("parsePatFile reads names, comments, dashes and several patterns", () => {
  const patterns = parsePatFile(
    [
      ";; sample file",
      "*ANSI37, ANSI Lead, zinc, magnesium",
      "45, 0,0, 0,3.175",
      "135, 0,0, 0,3.175 ; cross",
      "*Tirets pointés, test",
      "0, 0,0, 2,-4, 6,-2,0,-2",
      "not, a, line",
      "*EMPTY",
    ].join("\r\n")
  );
  assert.equal(patterns.length, 2);
  assert.equal(patterns[0].key, "ANSI37");
  assert.equal(patterns[0].description, "ANSI Lead, zinc, magnesium");
  assert.deepEqual(patterns[0].lines[1], {
    angle: 135,
    x: 0,
    y: 0,
    dx: 0,
    dy: 3.175,
    dashes: [],
  });
  assert.equal(patterns[1].key, "TIRETS_POINTES");
  // negative delta-y is normalized: (dx, dy) → (−dx, −dy)
  assert.deepEqual(patterns[1].lines[0], {
    angle: 0,
    x: 0,
    y: 0,
    dx: -2,
    dy: 4,
    dashes: [6, -2, 0, -2],
  });
});

test("sanitizeFillPattern rejects what cannot be drawn", () => {
  assert.equal(sanitizeFillPattern(null), null);
  assert.equal(sanitizeFillPattern({ name: "x", lines: [] }), null);
  assert.equal(
    sanitizeFillPattern({
      name: "x",
      lines: [{ angle: 0, x: 0, y: 0, dx: 0, dy: 0 }],
    }),
    null
  );
  assert.equal(
    sanitizeFillPattern({ name: "x", lines: [{ angle: "a", dy: 1 }] }),
    null
  );
});

test("an imported pattern gets one SVG tile per line family", () => {
  const [pattern] = parsePatFile("*T\n0, 1,2, 2,4, 6,-2,0,-2\n45,0,0,0,3");
  const tiles = getFillPatternTiles(pattern);
  assert.equal(tiles.length, 2);
  assert.equal(tiles[0].width, 10);
  assert.equal(tiles[0].height, 4);
  assert.deepEqual(tiles[0].segments, [[0, 2, 6, 2]]);
  assert.deepEqual(tiles[0].dots, [[8, 2]]);
  assert.match(tiles[0].transform, /matrix\(1 0 0\.5 1 0 0\)/);
  assert.deepEqual(tiles[1].segments, [[0, 1.5, 24, 1.5]]);
  assert.equal(getFillPatternTiles(pattern), tiles); // cached
});

test("DXF hatch lines: offset rotated into the drawing frame, all scaled", () => {
  const [line] = getFillPatternHatchLines(
    { lines: [{ angle: 90, x: 1, y: 2, dx: 3, dy: 4, dashes: [5, -6] }] },
    { unit: 0.01, origin: { x: 10, y: 20 } }
  );
  assert.equal(line.angle, 90);
  assert.ok(Math.abs(line.x - 10.01) < 1e-12);
  assert.ok(Math.abs(line.y - 20.02) < 1e-12);
  assert.ok(Math.abs(line.offsetX - -0.04) < 1e-12);
  assert.ok(Math.abs(line.offsetY - 0.03) < 1e-12);
  assert.deepEqual(line.dashes, [0.05, -0.06]);
});
