import test from "node:test";
import assert from "node:assert/strict";

import extractPdfPageVectors, {
  NO_LAYER_NAME,
} from "./extractPdfPageVectors.js";
import filterPdfVectorPaths, {
  DEFAULT_PDF_VECTOR_FILTERS,
  PDF_VECTOR_PRESETS,
  getPdfVectorExclusions,
  getPdfVectorGroups,
} from "./filterPdfVectorPaths.js";
import detectPdfHatchPaths from "./detectPdfHatchPaths.js";
import classifyPdfVectorPaths from "./classifyPdfVectorPaths.js";
import buildPdfVectorDrawing, {
  chainLineObjects,
  clipLineToCrop,
  clipRingToCrop,
} from "./buildPdfVectorDrawing.js";
import buildPdfVectorPack from "./buildPdfVectorPack.js";
import {
  buildVectorPack,
  decodeVectorPack,
  getPackObject,
} from "../../vectorImport/utils/vectorPack.js";

// Same numbering idea as pdf.js: only the identity of the codes matters.
const OPS = Object.fromEntries(
  [
    "beginMarkedContent",
    "beginMarkedContentProps",
    "endMarkedContent",
    "save",
    "restore",
    "transform",
    "paintFormXObjectBegin",
    "paintFormXObjectEnd",
    "setLineWidth",
    "setStrokeRGBColor",
    "setFillRGBColor",
    "setStrokeColorN",
    "setStrokeTransparent",
    "setFillColorN",
    "setFillTransparent",
    "constructPath",
    "stroke",
    "closeStroke",
    "fill",
    "eoFill",
    "fillStroke",
    "eoFillStroke",
    "closeFillStroke",
    "closeEOFillStroke",
    "endPath",
  ].map((name, i) => [name, i + 1])
);
const M = 0,
  L = 1,
  C = 2,
  Z = 3;
const path = (op, ...codes) => [
  OPS.constructPath,
  [op, [new Float32Array(codes)], null],
];
// A4-like page 100 × 200 pt, no rotation: Y flips.
const viewportTransform = [1, 0, 0, -1, 0, 200];

function extract(ops) {
  return extractPdfPageVectors({
    fnArray: ops.map((op) => op[0]),
    argsArray: ops.map((op) => op[1]),
    OPS,
    viewportTransform,
    getLayerName: (props) => (props.id === "g1" ? "Murs" : null),
  });
}

const page = () =>
  extract([
    [OPS.setStrokeRGBColor, [0, 0, 0]],
    [OPS.setLineWidth, [0.5]],
    // thick black wall in the layer « Murs »
    [OPS.beginMarkedContentProps, ["OC", { type: "OCG", id: "g1" }]],
    path(OPS.stroke, M, 10, 190, L, 90, 190),
    [OPS.endMarkedContent, null],
    // red hairline, scaled ×2 inside a form
    [OPS.paintFormXObjectBegin, [[2, 0, 0, 2, 0, 0], null]],
    [OPS.setStrokeRGBColor, [255, 0, 0]],
    [OPS.setLineWidth, [0.1]],
    path(OPS.stroke, M, 5, 50, L, 10, 50),
    [OPS.paintFormXObjectEnd, []],
    // grey filled square with a square hole, closed by the paint operator
    [OPS.setFillRGBColor, [128, 128, 128]],
    path(
      OPS.fill,
      M,
      20,
      20,
      L,
      60,
      20,
      L,
      60,
      60,
      L,
      20,
      60,
      Z,
      M,
      30,
      30,
      L,
      40,
      30,
      L,
      40,
      40,
      L,
      30,
      40,
      Z
    ),
    // clipping path and pattern fill: ignored
    path(OPS.endPath, M, 0, 0, L, 100, 0, L, 100, 200),
    [OPS.setFillColorN, []],
    path(OPS.fill, M, 0, 0, L, 1, 0, L, 1, 1, Z),
    // a curve is sampled
    path(OPS.stroke, M, 0, 100, C, 0, 120, 20, 120, 20, 100),
  ]);

test("extracts strokes, fills, layers and the graphics state", () => {
  const { paths, hasLayers } = page();
  assert.equal(hasLayers, true);
  assert.equal(paths.length, 4);

  const [wall, hairline, fill, curve] = paths;
  assert.equal(wall.layer, "Murs");
  assert.equal(wall.strokeColor, "#000000");
  assert.equal(wall.fillColor, null);
  assert.deepEqual([...wall.rings[0]], [10, 10, 90, 10]);
  assert.equal(wall.lineWidth, 0.5);
  assert.equal(wall.size, 80);

  // the form matrix scales coordinates and line width, then is restored
  assert.equal(hairline.layer, NO_LAYER_NAME);
  assert.equal(hairline.strokeColor, "#ff0000");
  assert.deepEqual([...hairline.rings[0]], [10, 100, 20, 100]);
  assert.ok(Math.abs(hairline.lineWidth - 0.2) < 1e-6);

  assert.equal(fill.fillColor, "#808080");
  assert.equal(fill.strokeColor, null);
  assert.equal(fill.rings.length, 2);
  assert.deepEqual(fill.closed, [true, true]);

  // state restored after the form: back to black
  assert.equal(curve.strokeColor, "#000000");
  assert.ok(curve.rings[0].length / 2 > 4);
  const last = curve.rings[0].slice(-2);
  assert.deepEqual([...last], [20, 100]);
});

test("filters by kind, darkness, colour, layer, width and size", () => {
  const { paths } = page();
  const count = (filters, options) =>
    filterPdfVectorPaths(paths, filters, options).length;

  // dark strokes: the wall and the curve
  assert.equal(count(DEFAULT_PDF_VECTOR_FILTERS), 2);
  const all = { ...DEFAULT_PDF_VECTOR_FILTERS, ...PDF_VECTOR_PRESETS.ALL };
  assert.equal(count(all), 4);
  assert.equal(count({ ...all, includeFills: false }), 3);
  assert.equal(count({ ...all, disabledColors: ["#ff0000"] }), 3);
  assert.equal(count({ ...all, disabledLayers: ["Murs"] }), 3);
  // layers hidden in the PDF apply until the user chooses
  assert.equal(count(all, { defaultDisabledLayers: ["Murs"] }), 3);
  assert.equal(
    count({ ...all, disabledLayers: [] }, { defaultDisabledLayers: ["Murs"] }),
    4
  );
  assert.equal(count({ ...all, minSize: 50 }), 1);
  assert.equal(count({ ...all, maxLineWidth: 0.3, includeFills: false }), 1);

  const groups = getPdfVectorGroups(paths);
  assert.deepEqual(groups.colors[0], { color: "#000000", count: 2 });
  assert.equal(groups.layers.find((l) => l.name === "Murs").count, 1);
});

test("the crop cuts lines and surfaces", () => {
  const crop = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const xy = (parts) => parts.map((part) => part.points.map((p) => [p.x, p.y]));

  // a line crossing the crop twice: two parts
  const zigzag = new Float32Array([-5, 5, 5, 5, 5, 15, 8, 15, 8, 5, 20, 5]);
  assert.deepEqual(xy(clipLineToCrop(zigzag, false, crop)), [
    [
      [0, 5],
      [5, 5],
      [5, 10],
    ],
    [
      [8, 10],
      [8, 5],
      [10, 5],
    ],
  ]);
  // entirely outside
  assert.deepEqual(
    clipLineToCrop(new Float32Array([20, 20, 30, 30]), false, crop),
    []
  );
  // closed line starting inside: the last part goes on into the first
  const loop = new Float32Array([5, 5, 15, 5, 15, 8, 5, 8]);
  const parts = clipLineToCrop(loop, true, crop);
  assert.equal(parts.length, 1);
  assert.equal(parts[0].closed, false);
  assert.deepEqual(xy(parts)[0], [
    [10, 8],
    [5, 8],
    [5, 5],
    [10, 5],
  ]);
  // closed line inside: unchanged
  const inside = clipLineToCrop(
    new Float32Array([1, 1, 2, 1, 2, 2]),
    true,
    crop
  );
  assert.equal(inside[0].closed, true);
  assert.equal(inside[0].points.length, 3);

  // a square half outside becomes a rectangle
  const ring = clipRingToCrop(
    new Float32Array([5, 5, 15, 5, 15, 8, 5, 8]),
    crop
  );
  assert.deepEqual(
    ring.map((p) => [p.x, p.y]).sort(),
    [
      [10, 5],
      [10, 8],
      [5, 5],
      [5, 8],
    ].sort()
  );
  assert.equal(
    clipRingToCrop(new Float32Array([20, 0, 30, 0, 30, 5]), crop),
    null
  );
});

test("a stroke coming back to its start is a closed line", () => {
  const outline = {
    rings: [new Float32Array([10, 10, 50, 10, 50, 40, 10, 40, 10.01, 10])],
    closed: [false],
    layer: "SOL",
    strokeColor: "#ff00bf",
    fillColor: null,
    lineWidth: 0,
    bounds: [10, 10, 50, 40],
    size: 40,
  };
  const { objects } = buildPdfVectorDrawing(
    [{ path: outline, stroke: true, fill: false }],
    null
  );
  assert.equal(objects.length, 1);
  assert.equal(objects[0].closed, true);
  assert.equal(objects[0].points.length, 4);
});

test("lines meeting end to end are chained", () => {
  const line = (points, extra = {}) => ({
    kind: "POLYLINE",
    layer: "MURS",
    color: "#000000",
    strokeWidth: 0,
    closed: false,
    points: points.map(([x, y]) => ({ x, y })),
    ...extra,
  });
  const xy = (object) => object.points.map((p) => [p.x, p.y]);

  // three segments drawn in any order and direction: one line
  const wall = chainLineObjects([
    line([
      [10, 0],
      [20, 0],
    ]),
    line([
      [10, 0],
      [0, 0],
    ]),
    line([
      [20, 10],
      [20, 0],
    ]),
  ]);
  assert.equal(wall.length, 1);
  assert.deepEqual(xy(wall[0]), [
    [0, 0],
    [10, 0],
    [20, 0],
    [20, 10],
  ]);
  assert.equal(wall[0].closed, false);

  // four segments closing a loop: a closed line, no repeated point
  const loop = chainLineObjects([
    line([
      [0, 0],
      [10, 0],
    ]),
    line([
      [10, 0],
      [10, 10],
    ]),
    line([
      [10, 10],
      [0, 10],
    ]),
    line([
      [0, 10],
      [0, 0],
    ]),
  ]);
  assert.equal(loop.length, 1);
  assert.equal(loop[0].closed, true);
  assert.equal(loop[0].points.length, 4);

  // a junction of three lines stops the chains; another colour or a hatch
  // line ending in the middle of a segment is never joined
  const junction = chainLineObjects([
    line([
      [0, 0],
      [10, 0],
    ]),
    line([
      [10, 0],
      [20, 0],
    ]),
    line([
      [10, 0],
      [10, 10],
    ]),
    line(
      [
        [20, 0],
        [30, 0],
      ],
      { color: "#ff0000" }
    ),
    line([
      [5, 0],
      [5, 10],
    ]),
    { kind: "POLYGON", layer: "MURS", points: [] },
  ]);
  assert.equal(junction.length, 6);
});

test("a cropped page gives a pack in the pixels of its image", () => {
  const { paths } = page();
  const kept = filterPdfVectorPaths(paths, {
    ...DEFAULT_PDF_VECTOR_FILTERS,
    ...PDF_VECTOR_PRESETS.ALL,
  });
  // left half of the page, at 144 dpi: the wall (x 10 → 90) is cut at x = 50
  const pack = buildPdfVectorPack({
    kept,
    pageSize: { width: 100, height: 200 },
    bboxInRatio: { x1: 0, y1: 0, x2: 0.5, y2: 1 },
    dpi: 144,
    blueprintScale: "100",
  });
  assert.equal(pack.objectCount, 4);
  assert.deepEqual(pack.layers.map((l) => l.name).sort(), [
    "Murs",
    "Sans calque",
  ]);
  const decoded = decodeVectorPack(pack.buffer);
  assert.deepEqual(decoded.size, { width: 100, height: 400 });
  const wall = getPackObject(decoded, 0);
  assert.deepEqual(
    wall.points.map((p) => [p.x, p.y]),
    [
      [20, 20],
      [100, 20],
    ]
  );
  // nothing in the crop
  assert.equal(
    buildPdfVectorPack({
      kept,
      pageSize: { width: 100, height: 200 },
      bboxInRatio: { x1: 0.95, y1: 0.95, x2: 1, y2: 1 },
      dpi: 72,
    }),
    null
  );
});

test("the kept vectors become a pack in the pixels of the cropped image", () => {
  const { paths } = page();
  const kept = filterPdfVectorPaths(paths, {
    ...DEFAULT_PDF_VECTOR_FILTERS,
    ...PDF_VECTOR_PRESETS.ALL,
  });
  // crop: the lower half of the page (y 100 → 200), at 144 dpi (×2)
  const crop = { minX: 0, minY: 100, maxX: 100, maxY: 200 };
  const drawing = buildPdfVectorDrawing(kept, crop);
  // the wall (y = 10) and the curve (above y = 100) are outside the crop
  assert.equal(drawing.objects.length, 2);
  const polygon = drawing.objects.find((o) => o.kind === "POLYGON");
  assert.equal(polygon.holes.length, 1);

  const frame = {
    minX: crop.minX,
    minY: crop.minY,
    scale: 2,
    width: 200,
    height: 200,
    yDown: true,
  };
  const pack = decodeVectorPack(
    buildVectorPack({ drawing, frame, metersPerUnit: (0.0254 / 72) * 100 })
      .buffer
  );
  assert.equal(pack.objectCount, 2);
  const line = getPackObject(pack, 0);
  // (10, 100) → (20, 100) pt, crop origin (0, 100), ×2
  assert.deepEqual(
    line.points.map((p) => [p.x, p.y]),
    [
      [20, 0],
      [40, 0],
    ]
  );
  // 0.2 pt at 1:100 ≈ 0.7 cm
  const style = pack.styles[pack.objectStyle[0]];
  assert.equal(style.strokeWidthUnit, "CM");
  assert.ok(Math.abs(style.strokeWidth - 0.2 * (2.54 / 72) * 100) < 1e-6);
});

test("an empty selection tells which filter stops the paths", () => {
  const path = (values) => ({
    layer: "A",
    size: 10,
    lineWidth: 0,
    strokeColor: null,
    fillColor: null,
    ...values,
  });
  const paths = [
    path({ fillColor: "#202020" }),
    path({ fillColor: "#202020" }),
    path({ strokeColor: "#878787" }),
    path({ strokeColor: "#000000", size: 1 }),
    path({ strokeColor: "#000000", layer: "B" }),
    path({ strokeColor: "#000000", lineWidth: 5 }),
  ];
  const filters = {
    ...DEFAULT_PDF_VECTOR_FILTERS,
    maxLineWidth: 2,
    disabledLayers: ["B"],
  };
  assert.equal(filterPdfVectorPaths(paths, filters).length, 0);
  assert.deepEqual(getPdfVectorExclusions(paths, filters), {
    layer: 1,
    size: 1,
    hatch: 0,
    diagonal: 0,
    strokesOff: 0,
    fillsOff: 2,
    lineWidth: 1,
    color: 1,
  });
});

// A two-point stroke, as extractPdfPageVectors returns it.
const strokeLine = (x1, y1, x2, y2, values = {}) => ({
  rings: [new Float32Array([x1, y1, x2, y2])],
  closed: [false],
  layer: "A",
  strokeColor: "#000000",
  fillColor: null,
  lineWidth: 0.24,
  bounds: [
    Math.min(x1, x2),
    Math.min(y1, y2),
    Math.max(x1, x2),
    Math.max(y1, y2),
  ],
  size: Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)),
  ...values,
});

test("parallel strokes at a regular spacing are a hatch", () => {
  // a 100 × 10 wall hatched at 45°, one line every 0.8 pt
  const wall = [
    strokeLine(0, 0, 100, 0),
    strokeLine(100, 0, 100, 10),
    strokeLine(100, 10, 0, 10),
    strokeLine(0, 10, 0, 0),
  ];
  const hatch = [];
  for (let x = 0.4; x < 90; x += 0.8 * Math.SQRT2)
    hatch.push(strokeLine(x, 10, x + 10, 0));
  // two walls 1 pt apart, a red line among the hatch, treads 9 pt apart
  const others = [
    strokeLine(0, 30, 100, 30),
    strokeLine(0, 31, 100, 31),
    strokeLine(20, 10, 30, 0, { strokeColor: "#ff0000" }),
  ];
  const treads = [];
  for (let i = 0; i < 8; i++) treads.push(strokeLine(200, 9 * i, 230, 9 * i));
  const paths = [...wall, ...hatch, ...others, ...treads];

  const spacings = detectPdfHatchPaths(paths);
  wall.forEach((_path, i) => assert.equal(spacings[i], 0));
  hatch.forEach((_path, i) =>
    assert.ok(Math.abs(spacings[wall.length + i] - 0.8) < 0.01)
  );
  others.forEach((_path, i) =>
    assert.equal(spacings[wall.length + hatch.length + i], 0)
  );
  // regular parallel lines too, told apart by their spacing
  const firstTread = paths.length - treads.length;
  assert.ok(Math.abs(spacings[firstTread] - 9) < 0.01);

  classifyPdfVectorPaths(paths);
  const all = { ...DEFAULT_PDF_VECTOR_FILTERS, ...PDF_VECTOR_PRESETS.ALL };
  const count = (filters) => filterPdfVectorPaths(paths, filters).length;
  assert.equal(count(all), paths.length);
  assert.equal(
    count({ ...all, excludeHatches: true }),
    paths.length - hatch.length
  );
  assert.equal(
    count({ ...all, excludeHatches: true, maxHatchSpacing: 10 }),
    paths.length - hatch.length - treads.length
  );
  // the red line among the hatch is a diagonal, not a hatch line
  assert.equal(
    count({ ...all, excludeDiagonals: true }),
    paths.length - hatch.length - 1
  );
  assert.equal(
    getPdfVectorExclusions(paths, {
      ...all,
      excludeHatches: true,
      excludeDiagonals: true,
    }).diagonal,
    1
  );
  // filters stored before these keys keep everything
  const { excludeHatches, excludeDiagonals, maxHatchSpacing, ...old } = all;
  assert.equal(count(old), paths.length);
});

test("a ±45° stroke is a diagonal whatever its direction", () => {
  const flags = classifyPdfVectorPaths([
    strokeLine(0, 0, 10, 10),
    strokeLine(0, 10, 10, 0),
    strokeLine(10, 10, 0, 0),
    strokeLine(0, 0, 10, 0),
    strokeLine(0, 0, 10, 8),
    // a zigzag of diagonals, and a filled square standing on a corner
    {
      ...strokeLine(0, 0, 5, 5),
      rings: [new Float32Array([0, 0, 5, 5, 10, 0])],
    },
    {
      ...strokeLine(0, 5, 5, 0),
      strokeColor: null,
      fillColor: "#000000",
    },
  ]).map((path) => path.isDiagonal);
  assert.deepEqual(flags, [true, true, true, false, false, true, false]);
});
