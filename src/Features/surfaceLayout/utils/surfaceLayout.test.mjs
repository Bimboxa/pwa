import assert from "node:assert/strict";
import { test } from "node:test";

import { expandArcsInPath } from "../../geometry/utils/arcSampling.js";

import buildPlateMesh, {
  getPlateMeshArea,
  getPlateOutline,
} from "./buildPlateMesh.js";
import buildRevolutionChain from "./buildRevolutionChain.js";
import computePlanarLayout from "./computePlanarLayout.js";
import computeSurfaceLayout, {
  getPlateArea,
  getPlateEdges,
} from "./computeSurfaceLayout.js";
import createRevolutionChart from "./createRevolutionChart.js";
import getSurfaceLayoutLayer, {
  SURFACE_LAYOUT_MAX_LAYER,
  getSurfaceLayoutStack,
} from "./getSurfaceLayoutLayer.js";
import getSurfaceLayoutShade from "./getSurfaceLayoutShade.js";

const near = (actual, expected, eps = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `expected ${expected}, got ${actual}`
  );

// The tank of the feature request (base map « Coupe Axe 1 », px → m, axis at
// x = 1240 px, heights from the axis bottom).
const METER_BY_PX = 0.004233333333333333;
const AXIS_X = 1240;
const BASE_Y = 1578.6;
const toProfile = (points) =>
  points.map((p) => ({
    r: Math.abs(p.x - AXIS_X) * METER_BY_PX,
    y: (BASE_Y - p.y) * METER_BY_PX,
  }));

const BOWL = toProfile(
  expandArcsInPath(
    [
      { x: 1476.22, y: 1349.441, type: "square" },
      { x: 1770.112, y: 1178.012, type: "circle" },
      { x: 1948.661, y: 877, type: "square" },
    ],
    12
  )
);
const CONES = toProfile([
  { x: 1948.661, y: 877 },
  { x: 2066.772, y: 758.89 },
  { x: 2135.661, y: 606.745 },
  { x: 2183.458, y: 397.498 },
]);
const CYLINDER = toProfile([
  { x: 2183.458, y: 397.498 },
  { x: 2183.458, y: -311.164 },
]);

const PHI_STEP = (2 * Math.PI) / 64;
const chartOf = (profile, extra = {}) =>
  createRevolutionChart({ profile, phiStart: 0, phiStep: PHI_STEP, ...extra });

test("chart: pointAt / toChart round trip on the displayed facets", () => {
  const chart = chartOf(BOWL);
  for (const [s, phi] of [
    [0.3, 0.2],
    [1.7, 2.9],
    [chart.length - 0.01, -1.3],
    [0.8, PHI_STEP * 5],
  ]) {
    const back = chart.toChart(chart.pointAt(s, phi), phi);
    near(back.s, s, 1e-7);
    near(back.phi, phi, 1e-7);
    near(back.offset, 0, 1e-7);
  }
});

test("cylinder, surface conservée: 25 plaques + 1 découpe par rangée", () => {
  const chart = chartOf(CYLINDER);
  const radius = CYLINDER[0].r;
  near(chart.length, 3, 1e-3);
  const layout = computeSurfaceLayout({
    chart,
    lx: 1,
    ly: 1,
    anchor: { s: 0, phi: 0.4 },
  });
  const perRow = Math.ceil((2 * Math.PI * radius) / 1);
  assert.equal(layout.rows.length, 3);
  assert.equal(layout.count, 3 * perRow);
  assert.equal(layout.cutCount, 3);
  near(layout.stretchMax, 0, 1e-9);
  // Whole plates are exactly 1 m², and the rows cover the surface.
  let total = 0;
  for (const plate of layout.plates) {
    const area = getPlateArea(chart, plate);
    if (!plate.isCut) near(area, 1, 1e-9);
    total += area;
  }
  // (the profile is 3.000002 m long: the sliver row is dropped)
  near(total, 2 * Math.PI * radius * chart.length, 1e-3);
});

test("bowl, surface conservée: every whole plate keeps lx × ly", () => {
  const chart = chartOf(BOWL);
  const layout = computeSurfaceLayout({
    chart,
    lx: 1,
    ly: 1,
    anchor: { s: 0, phi: 0 },
  });
  let total = 0;
  for (const plate of layout.plates) {
    const area = getPlateArea(chart, plate);
    if (!plate.isCut) near(area, 1, 1e-9);
    total += area;
  }
  // No gap, no overlap: the plates add up to the surface (Pappus on the
  // sampled profile).
  near(total, 2 * Math.PI * chart.radiusIntegral(0, chart.length), 1e-6);
  assert.ok(layout.stretchMax > 0.1, "the bottom row is visibly stretched");
});

test("bowl, avec recouvrement: true width everywhere, row fully covered", () => {
  const chart = chartOf(BOWL);
  const layout = computeSurfaceLayout({
    chart,
    lx: 1,
    ly: 1,
    anchor: { s: 0, phi: 0 },
    overlap: true,
  });
  assert.ok(layout.overlapMax > 0.1);
  for (const row of layout.rows) {
    const plates = layout.plates
      .filter((plate) => plate.row === row.index)
      .sort((a, b) => a.col - b.col);
    for (const s of [row.s0, (row.s0 + row.s1) / 2, row.s1]) {
      const r = chart.radiusAt(s);
      for (let i = 0; i < plates.length; i++) {
        const [low, high] = getPlateEdges(chart, plates[i], s);
        if (!plates[i].isCut) near((high - low) * r, 1, 1e-9);
        // The next plate starts before (or where) this one ends.
        const next = plates[(i + 1) % plates.length];
        const nextLow =
          getPlateEdges(chart, next, s)[0] +
          (i === plates.length - 1 ? 2 * Math.PI : 0);
        assert.ok(nextLow <= high + 1e-9, "gap between two plates");
      }
    }
  }
});

test("anchor corner: the chosen corner of the anchor plate sits on the anchor", () => {
  const chart = chartOf(CONES);
  const anchor = { s: 0.9, phi: 1.1 };
  for (let corner = 0; corner < 4; corner++) {
    for (const overlap of [false, true]) {
      const layout = computeSurfaceLayout({
        chart,
        lx: 1,
        ly: 0.5,
        anchor,
        corner,
        overlap,
      });
      const plate = layout.plates.find((p) => p.isAnchor);
      const sHigh = corner >= 2;
      const phiHigh = corner === 1 || corner === 2;
      near(sHigh ? plate.s1 : plate.s0, anchor.s, 1e-9);
      const [low, high] = getPlateEdges(chart, plate, anchor.s);
      near(phiHigh ? high : low, anchor.phi, 1e-9);
    }
  }
});

test("plate mesh: planar faces on the facets, area of the plate", () => {
  const chart = chartOf(BOWL);
  for (const overlap of [false, true]) {
    const layout = computeSurfaceLayout({
      chart,
      lx: 1,
      ly: 1,
      anchor: { s: 0.2, phi: 0.37 },
      overlap,
    });
    for (const plate of layout.plates.slice(0, 12)) {
      const mesh = buildPlateMesh(chart, plate);
      assert.ok(mesh, "plate without geometry");
      for (const face of mesh.faces) {
        assert.ok(face.loop.length >= 3);
        // Planarity: every vertex in the plane of the first three.
        const [a, b, c] = face.loop.map((i) => mesh.vertices[i]);
        const n = cross(sub(b, a), sub(c, a));
        const len = Math.hypot(n.x, n.y, n.z);
        if (len < 1e-12) continue;
        for (const index of face.loop) {
          const d = sub(mesh.vertices[index], a);
          near((d.x * n.x + d.y * n.y + d.z * n.z) / len, 0, 1e-9);
        }
      }
      // Chord facets are slightly smaller than the true surface (< 0.1 %).
      const exact = getPlateArea(chart, plate);
      const ratio = getPlateMeshArea(mesh) / exact;
      assert.ok(ratio > 0.998 && ratio <= 1 + 1e-9, `area ratio ${ratio}`);
      assert.ok(getPlateOutline(chart, plate).length >= 4);
    }
  }
});

test("partial revolution: plates stay inside the swept range", () => {
  const chart = chartOf(CYLINDER, { phiMin: 0, phiMax: Math.PI / 2 });
  const layout = computeSurfaceLayout({
    chart,
    lx: 1,
    ly: 1,
    anchor: { s: 0, phi: 0.3 },
  });
  let total = 0;
  for (const plate of layout.plates) {
    const [low, high] = getPlateEdges(chart, plate, plate.s0);
    assert.ok(low >= -1e-12 && high <= Math.PI / 2 + 1e-12);
    total += getPlateArea(chart, plate);
  }
  // A sliver thinner than 1 mm at the end of the range is dropped.
  near(total, (Math.PI / 2) * CYLINDER[0].r * chart.length, 5e-3);
});

test("chain: bowl + cones + cylinder make one meridian", () => {
  const runs = [
    { annotationId: "cyl", profile: CYLINDER },
    { annotationId: "bowl", profile: [...BOWL].reverse() },
    { annotationId: "cones", profile: CONES },
  ];
  const chain = buildRevolutionChain(runs, 2);
  assert.deepEqual(chain.annotationIds, ["bowl", "cones", "cyl"]);
  assert.equal(
    chain.profile.length,
    BOWL.length + CONES.length + CYLINDER.length - 2
  );
  const chart = chartOf(chain.profile);
  near(
    chart.length,
    chartOf(BOWL).length + chartOf(CONES).length + chartOf(CYLINDER).length,
    1e-9
  );
  // Ends, 2 junctions and the 2 creases of the cones.
  assert.equal(chain.featureIndices.length, 6);
});

test("shades: two neighbours of a row never share one, rows use other shades", () => {
  for (const count of [1, 2, 7, 8, 25]) {
    for (const closed of [false, true]) {
      const shades = (row) =>
        Array.from({ length: count }, (_, index) =>
          getSurfaceLayoutShade({ row, index, count, closed })
        );
      const even = shades(0);
      const odd = shades(1);
      for (let i = 0; i < count - 1; i++) {
        assert.notEqual(even[i], even[i + 1]);
      }
      if (closed && count > 2) assert.notEqual(even[count - 1], even[0]);
      // The closing shade (4) aside, rows above / below use another pair.
      for (const shade of even) {
        if (shade !== 4) assert.ok(!odd.includes(shade));
      }
    }
  }
});

test("layers: two overlapping plates of a row never share one", () => {
  for (const ratio of [1, 1.2, 2, 2.5, 4, 40]) {
    const rMax = 3;
    const rMin = rMax / ratio;
    const stack = getSurfaceLayoutStack({ rMin, rMax });
    for (const count of [1, 2, 3, 7, 8, 25, 26]) {
      for (const closed of [false, true]) {
        const layers = Array.from({ length: count }, (_, index) =>
          getSurfaceLayoutLayer({ index, count, closed, rMin, rMax })
        );
        for (const layer of layers) {
          assert.ok(layer >= 0 && layer <= SURFACE_LAYOUT_MAX_LAYER);
        }
        if (ratio === 1) assert.ok(layers.every((layer) => layer === 0));
        for (let i = 0; i < count; i++) {
          for (let d = 1; d < stack; d++) {
            if (i + d < count) assert.notEqual(layers[i], layers[i + d]);
            else if (closed && d < count) {
              assert.notEqual(layers[i], layers[(i + d) % count]);
            }
          }
        }
      }
    }
  }
});

test("planar: L-shaped room with a hole, plates add up to the surface", () => {
  // 5 × 4 m room minus a 2 × 2 m notch (top right) and a 1 × 1 m hole.
  const contour = [
    [0, 0],
    [5, 0],
    [5, 2],
    [3, 2],
    [3, 4],
    [0, 4],
  ];
  const hole = [
    [1, 1],
    [1, 2],
    [2, 2],
    [2, 1],
  ];
  const surfaceArea = 5 * 4 - 2 * 2 - 1;
  for (let corner = 0; corner < 4; corner++) {
    const layout = computePlanarLayout({
      polygons: [[contour, hole]],
      lx: 1,
      ly: 2,
      anchor: [0.5, 0.25],
      corner,
    });
    const total = layout.plates.reduce((sum, plate) => sum + plate.area, 0);
    near(total, surfaceArea, 1e-6);
    const anchorPlate = layout.plates.find((plate) => plate.isAnchor);
    near(corner === 1 || corner === 2 ? anchorPlate.x1 : anchorPlate.x0, 0.5);
    near(corner >= 2 ? anchorPlate.y1 : anchorPlate.y0, 0.25);
    for (const plate of layout.plates) {
      assert.equal(plate.isCut, plate.area < 2 - 1e-6);
    }
  }
  // Anchored on the room corner: whole plates where nothing cuts them.
  const aligned = computePlanarLayout({
    polygons: [[contour, hole]],
    lx: 1,
    ly: 2,
    anchor: [0, 0],
  });
  assert.equal(aligned.count, 8);
  assert.equal(aligned.cutCount, 1);
  assert.equal(
    computePlanarLayout({
      polygons: [[contour, hole]],
      lx: 0.01,
      ly: 0.01,
      anchor: [0, 0],
      maxPlates: 100,
    }).tooMany,
    true
  );
});

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
