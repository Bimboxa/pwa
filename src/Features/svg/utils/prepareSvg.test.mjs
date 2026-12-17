import test from "node:test";
import assert from "node:assert/strict";
import prepareSvg from "./prepareSvg.js";
import getSvgFrame from "./svgFrame.js";
import {
  buildVectorPack,
  decodeVectorPack,
  getPackObject,
} from "../../vectorImport/utils/vectorPack.js";
import { buildSvgForRaster } from "./rasterizeSvg.js";
import { parseSvgPath } from "./svgPath.js";
import { parseSvgTransform } from "./svgTransform.js";
import { vectorPointToPixel } from "../../vectorImport/utils/vectorFrame.js";
import getVectorImportDisplay from "../../vectorImport/utils/getVectorImportDisplay.js";
import isVectorImportAnnotationVisible from "../../vectorImport/utils/isVectorImportAnnotationVisible.js";

const svg = (body, attrs = 'viewBox="0 0 100 50"') =>
  `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
const approx = (actual, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);

test("path data: relative commands, implicit linetos, closing and arcs", () => {
  const [a, b] = parseSvgPath("M0 0 10 0v10h-10zM20 0a5 5 0 0 1 10 0");
  assert.deepEqual(a.points, [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ]);
  assert.equal(a.closed, true);
  assert.equal(b.curved, true);
  const last = b.points[b.points.length - 1];
  approx(last.x, 30);
  approx(last.y, 0);
  // half circle of radius 5 centered on (25, 0), drawn upwards (y < 0)
  for (const p of b.points) approx(Math.hypot(p.x - 25, p.y), 5);
  assert.ok(b.points[Math.floor(b.points.length / 2)].y < -4.9);
  // compact arc flags
  assert.equal(parseSvgPath("M0 0a5 5 0 0110 0").length, 1);
});

test("transform lists compose left to right", () => {
  const m = parseSvgTransform("translate(10 20) scale(2) rotate(90)");
  approx(m[4], 10);
  approx(m[5], 20);
  // x axis → (0, 2)
  approx(m[0], 0);
  approx(m[1], 2);
});

test("top-level groups become layers; hidden groups start hidden", () => {
  const drawing = prepareSvg(
    svg(`
      <defs><g id="sym"><path d="M0 0H5" stroke="#f00"/></g></defs>
      <g id="walls" fill="none" stroke="#aaa" stroke-width="2">
        <path d="M0 0H10V10"/>
        <use href="#sym" x="20" y="5"/>
      </g>
      <g inkscape:label="Labels" style="display:none">
        <text x="50" y="20" font-size="4" text-anchor="middle">A<tspan x="50" dy="5">B</tspan></text>
      </g>
      <rect x="1" y="1" width="4" height="2" fill="#fff" stroke="#000"/>
    `)
  );
  assert.deepEqual(
    drawing.layers.map((l) => [l.name, l.count, l.visible]),
    [
      ["walls", 2, true],
      ["Labels", 1, false],
      ["Dessin", 1, true],
    ]
  );
  assert.deepEqual(drawing.bounds, { minX: 0, minY: 0, maxX: 100, maxY: 50 });
  const [wall, used, text, rect] = drawing.objects;
  assert.equal(wall.kind, "POLYLINE");
  assert.equal(wall.strokeColor, "#aaaaaa");
  assert.equal(wall.strokeWidth, 2);
  // <use> offsets the symbol and its own stroke wins over the inherited one
  assert.deepEqual(used.points, [
    { x: 20, y: 5 },
    { x: 25, y: 5 },
  ]);
  assert.equal(used.strokeColor, "#ff0000");
  assert.equal(text.kind, "TEXT");
  assert.equal(text.text, "A\nB");
  assert.equal(text.textAlign, "CENTER");
  approx(text.center.x, 50);
  assert.equal(rect.kind, "POLYGON");
  assert.equal(rect.fillColor, "#ffffff");
  assert.equal(rect.strokeColor, "#000000");
});

test("a single wrapper group is walked through to find the layers", () => {
  const drawing = prepareSvg(
    svg(
      `<g transform="translate(10 0)"><g id="a"><path d="M0 0H1" stroke="#000"/></g><g id="b"><path d="M0 0H1" stroke="#000"/></g></g>`
    )
  );
  assert.deepEqual(
    drawing.layers.map((l) => l.name),
    ["a", "b"]
  );
  assert.equal(drawing.objects[0].points[0].x, 10);
});

test("fills: default black, holes, patterns, style sheets and open paths", () => {
  const drawing = prepareSvg(
    svg(`
      <style>.ink{fill:none;stroke:#00f}</style>
      <defs><pattern id="hatch"><path d="M0 0V4" stroke="#0a0"/></pattern></defs>
      <path d="M0 0H20V20H0ZM5 5H10V10H5Z"/>
      <rect x="30" y="0" width="5" height="5" fill="url(#hatch)"/>
      <path class="ink" d="M40 0H45"/>
      <path d="M50 0H60V10" fill="#ccc" stroke="#000"/>
    `)
  );
  const [donut, hatched, inked, openFill, openStroke] = drawing.objects;
  assert.equal(donut.fillColor, "#000000");
  assert.equal(donut.holes.length, 1);
  assert.equal(donut.strokeOpacity, 0);
  assert.equal(hatched.fillType, "HATCHING");
  assert.equal(hatched.fillColor, "#00aa00");
  assert.equal(inked.kind, "POLYLINE");
  assert.equal(inked.strokeColor, "#0000ff");
  // open filled path: fill as a polygon, stroke only along the drawn part
  assert.equal(openFill.kind, "POLYGON");
  assert.equal(openFill.strokeOpacity, 0);
  assert.equal(openStroke.kind, "POLYLINE");
  assert.equal(openStroke.closed, false);
});

test("the frame is the viewBox, Y down, and records are normalized", () => {
  const drawing = prepareSvg(
    svg(
      `<g id="a"><path d="M0 0H100V50" fill="none" stroke="#000" stroke-width="2"/></g>
       <g id="b"><text x="0" y="10" font-size="5" transform="rotate(90 0 10)">T</text></g>`
    )
  );
  const frame = getSvgFrame(drawing, 1000);
  assert.equal(frame.width, 1000);
  assert.equal(frame.height, 500);
  assert.deepEqual(vectorPointToPixel({ x: 100, y: 50 }, frame), {
    x: 1000,
    y: 500,
  });
  const { buffer, layers } = buildVectorPack({
    drawing,
    frame,
    hiddenLayers: new Set(["b"]),
    metersPerUnit: 0.1,
  });
  const pack = decodeVectorPack(buffer);
  // source layers are described, no application layer row is built
  assert.equal(layers[1].initiallyHidden, true);
  assert.equal(layers[0].id, undefined);
  assert.equal(pack.objectCount, 1);
  const line = getPackObject(pack, 0);
  assert.equal(line.layerName, layers[0].name);
  // 2 units wide at 0.1 m per unit
  const style = pack.styles[pack.objectStyle[0]];
  assert.equal(style.strokeWidthUnit, "CM");
  approx(style.strokeWidth, 20);
  assert.deepEqual([line.points[2].x, line.points[2].y], [1000, 500]);
  // texts ride in the header; screen rotation is kept for a Y-down source
  assert.equal(pack.texts.length, 1);
  approx(pack.texts[0].rotation, 90);
  assert.equal(pack.layers[pack.texts[0].layer], layers[1].name);
});

test("the raster source drops hidden layers and pins the frame", () => {
  const text = svg(
    `<g id="a"><path d="M0 0H1" stroke="#000"/></g><g id="b" display="none"><path d="M0 0H2" stroke="#000"/></g>`
  );
  const frame = getSvgFrame(prepareSvg(text), 1000);
  const out = buildSvgForRaster(text, frame, new Set(["a"]));
  assert.ok(!out.includes('id="a"'));
  assert.ok(out.includes('id="b"') && !out.includes("display"));
  assert.ok(
    out.includes('width="1000"') && out.includes('viewBox="0 0 100 50"')
  );
});

test("rejects non-SVG and empty drawings", () => {
  assert.throws(() => prepareSvg("<html></html>"), /SVG valide/);
  assert.throws(() => prepareSvg(svg("<defs/>")), /Aucune géométrie/);
});

test("the vector chip state follows the active version, for any source", () => {
  const baseMap = {
    svg: {
      listingId: "list",
      annotationsVersionId: "v",
      referenceVersionId: "r",
    },
    versions: [
      { id: "v", isActive: true },
      { id: "r", isActive: false },
    ],
  };
  assert.deepEqual(getVectorImportDisplay(baseMap), {
    vectorsShown: true,
    toggleVersionId: "r",
  });
  const annotation = { fromSVG: true, listingId: "list" };
  assert.equal(isVectorImportAnnotationVisible(annotation, baseMap), true);
  baseMap.versions[0].isActive = false;
  baseMap.versions[1].isActive = true;
  assert.equal(getVectorImportDisplay(baseMap).vectorsShown, false);
  assert.equal(isVectorImportAnnotationVisible(annotation, baseMap), false);
  assert.equal(getVectorImportDisplay({ versions: [] }), null);
});
