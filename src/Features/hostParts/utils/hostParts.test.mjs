// Run: node --test src/Features/hostParts/utils/hostParts.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

import buildHostPartsModel from "./buildHostPartsModel.js";
import computePolygonZones from "./computePolygonZones.js";
import getHostSegmentOutwardOrientation from "./getHostSegmentOutwardOrientation.js";
import getPolygonSegments from "./getPolygonSegments.js";
import pickHostPart from "./pickHostPart.js";
import planHostPartsSync from "./planHostPartsSync.js";
import { buildSegmentFields, buildZoneFields } from "./buildHostPartFields.js";

// 10 x 10 square, corners A B C D (counter-clockwise in a y-up frame).
const SQUARE = { A: [0, 0], B: [10, 0], C: [10, 10], D: [0, 10] };

function makeHost({ contour, cuts = [], inner = {}, lines = [], coords }) {
  const positions = new Map(
    Object.entries(coords).map(([id, [x, y]]) => [id, { x, y }])
  );
  const annotation = {
    points: contour.map((id) => ({ id })),
    cuts: cuts.map((cut) => ({ points: cut.map((id) => ({ id })) })),
    innerPoints: Object.keys(inner).map((id) => ({ id, type: "square" })),
    innerLines: lines.map(([a, b], i) => ({
      id: `L${i}`,
      points: [{ pointId: a }, { pointId: b }],
    })),
  };
  for (const [id, [x, y]] of Object.entries(inner)) positions.set(id, { x, y });
  return buildHostPartsModel(annotation, positions);
}

const ids = (zone) => [...zone.vertexIds].sort().join("");
const areas = (zones) =>
  zones.map((z) => Math.round(z.area)).sort((a, b) => a - b);

test("no inner line: one zone, the whole surface with its holes", () => {
  const model = makeHost({
    contour: ["A", "B", "C", "D"],
    cuts: [["h1", "h2", "h3", "h4"]],
    coords: { ...SQUARE, h1: [4, 4], h2: [6, 4], h3: [6, 6], h4: [4, 6] },
  });
  const zones = computePolygonZones(model);
  assert.equal(zones.length, 1);
  assert.equal(ids(zones[0]), "ABCD");
  assert.equal(zones[0].holes.length, 1);
  assert.equal(Math.round(zones[0].area), 96);
  assert.ok(zones[0].valid);
});

test("a line from contour to contour splits the surface in two zones", () => {
  const model = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const zones = computePolygonZones(model);
  assert.deepEqual(areas(zones), [50, 50]);
  assert.deepEqual(zones.map(ids).sort(), ["ADMN", "BCMN"]);
});

test("a dangling line does not split the surface", () => {
  const model = makeHost({
    contour: ["A", "M", "B", "C", "D"],
    coords: { ...SQUARE, M: [5, 0] },
    inner: { P: [5, 5] },
    lines: [["M", "P"]],
  });
  const zones = computePolygonZones(model);
  assert.equal(zones.length, 1);
  assert.equal(Math.round(zones[0].area), 100);
});

test("lines stopping on an opening: the opening closes the zones", () => {
  // hole in the middle, a line from the bottom edge to the hole and one from
  // the hole to the top edge (ends = inner points on the hole edges)
  const model = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    cuts: [["h1", "h2", "h3", "h4"]],
    coords: {
      ...SQUARE,
      M: [5, 0],
      N: [5, 10],
      h1: [4, 4],
      h2: [6, 4],
      h3: [6, 6],
      h4: [4, 6],
    },
    inner: { P: [5, 4], Q: [5, 6] },
    lines: [
      ["M", "P"],
      ["Q", "N"],
    ],
  });
  const zones = computePolygonZones(model);
  assert.deepEqual(areas(zones), [48, 48]);
  assert.ok(zones.every((z) => z.valid && z.holes.length === 0));
  const left = zones.find((z) => z.vertexIds.includes("A"));
  assert.ok(left.vertexIds.includes("h1") && left.vertexIds.includes("P"));

  // the edges of the opening are cut at the line ends
  const segments = getPolygonSegments(model);
  const cutKeys = segments.filter((s) => s.source === "CUT").map((s) => s.key);
  assert.equal(cutKeys.length, 6);
  assert.ok(cutKeys.includes("P|h1") && cutKeys.includes("P|h2"));
});

test("an isolated opening inside a zone is a hole of that zone", () => {
  const model = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    cuts: [["h1", "h2", "h3", "h4"]],
    coords: {
      ...SQUARE,
      M: [5, 0],
      N: [5, 10],
      h1: [1, 4],
      h2: [3, 4],
      h3: [3, 6],
      h4: [1, 6],
    },
    lines: [["M", "N"]],
  });
  const zones = computePolygonZones(model);
  assert.deepEqual(areas(zones), [46, 50]);
  const left = zones.find((z) => z.vertexIds.includes("A"));
  assert.equal(left.holes.length, 1);
  assert.equal(ids(left), "ADMN");
});

test("pick: zone under the point, nearest segment within tolerance", () => {
  const model = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const zones = computePolygonZones(model);
  const segments = getPolygonSegments(model);
  const zone = pickHostPart({ kind: "ZONE", point: { x: 8, y: 5 }, zones });
  assert.equal(ids(zone.zone), "BCMN");
  const seg = pickHostPart({
    kind: "SEGMENT",
    point: { x: 5.2, y: 5 },
    segments,
    tolerance: 0.5,
  });
  assert.equal(seg.segment.source, "INNER_LINE");
  assert.equal(
    pickHostPart({
      kind: "SEGMENT",
      point: { x: 7, y: 5 },
      segments,
      tolerance: 0.5,
    }),
    null
  );
});

// --- sync

const child = (id, fields, templateId = "T") => ({
  id,
  annotationTemplateId: templateId,
  ...fields,
});

test("sync: nothing to do right after painting, snapshot refreshed on a move", () => {
  const model = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const zone = computePolygonZones(model).find((z) =>
    z.vertexIds.includes("A")
  );
  const children = [child("c1", buildZoneFields(zone))];
  const plan = planHostPartsSync({ model, children });
  assert.deepEqual(plan, {
    updates: [],
    creates: [],
    deleteIds: [],
    detachIds: [],
  });

  const moved = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, A: [-2, 0], M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const plan2 = planHostPartsSync({ model: moved, children });
  assert.equal(plan2.updates.length, 1);
  assert.deepEqual(Object.keys(plan2.updates[0].changes), ["hostPart"]);
});

test("sync: a new line across a painted zone splits the child", () => {
  const before = makeHost({
    contour: ["A", "B", "C", "D"],
    coords: SQUARE,
  });
  const children = [
    child("c1", buildZoneFields(computePolygonZones(before)[0])),
  ];
  const after = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const plan = planHostPartsSync({ model: after, children });
  assert.equal(plan.updates.length, 1);
  assert.equal(plan.creates.length, 1);
  assert.equal(plan.creates[0].fromId, "c1");
  assert.equal(plan.deleteIds.length, 0);
  const keys = [
    plan.updates[0].changes.hostPart.vertexIds,
    plan.creates[0].fields.hostPart.vertexIds,
  ].map((v) => [...v].sort().join(""));
  assert.deepEqual(keys.sort(), ["ADMN", "BCMN"]);
});

test("sync: removing the line merges two children of the same template", () => {
  const before = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const zones = computePolygonZones(before);
  const children = [
    child("c1", buildZoneFields(zones[0])),
    child("c2", buildZoneFields(zones[1])),
    child("c3", buildZoneFields(zones[1]), "OTHER"),
  ];
  const after = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
  });
  const plan = planHostPartsSync({ model: after, children });
  assert.deepEqual(plan.deleteIds, ["c2"]);
  assert.deepEqual(plan.updates.map((u) => u.id).sort(), ["c1", "c3"]);
});

test("sync: a hole added in a painted zone lands in its cuts", () => {
  const before = makeHost({ contour: ["A", "B", "C", "D"], coords: SQUARE });
  const children = [
    child("c1", buildZoneFields(computePolygonZones(before)[0])),
  ];
  const after = makeHost({
    contour: ["A", "B", "C", "D"],
    cuts: [["h1", "h2", "h3", "h4"]],
    coords: { ...SQUARE, h1: [4, 4], h2: [6, 4], h3: [6, 6], h4: [4, 6] },
  });
  const plan = planHostPartsSync({ model: after, children });
  assert.equal(plan.updates.length, 1);
  assert.equal(plan.updates[0].changes.cuts.length, 1);
  assert.equal(plan.updates[0].changes.points, undefined);
});

test("sync: a vertex inserted on a painted segment splits the child", () => {
  const before = makeHost({ contour: ["A", "B", "C", "D"], coords: SQUARE });
  const segment = getPolygonSegments(before).find((s) => s.key === "A|B");
  const children = [child("s1", buildSegmentFields(segment))];
  assert.deepEqual(planHostPartsSync({ model: before, children }), {
    updates: [],
    creates: [],
    deleteIds: [],
    detachIds: [],
  });
  const after = makeHost({
    contour: ["A", "M", "B", "C", "D"],
    coords: { ...SQUARE, M: [5, 0] },
  });
  const plan = planHostPartsSync({ model: after, children });
  assert.deepEqual(
    plan.updates[0].changes.points.map((p) => p.id),
    ["A", "M"]
  );
  assert.deepEqual(
    plan.creates[0].fields.points.map((p) => p.id),
    ["M", "B"]
  );
});

test("sync: re-minted ids (notch) are found again by the snapshot", () => {
  const before = makeHost({ contour: ["A", "B", "C", "D"], coords: SQUARE });
  const children = [
    child("c1", buildZoneFields(computePolygonZones(before)[0])),
    child(
      "s1",
      buildSegmentFields(
        getPolygonSegments(before).find((s) => s.key === "C|D")
      )
    ),
  ];
  const after = makeHost({
    contour: ["a", "b", "c", "d"],
    coords: { a: [0, 0], b: [10, 0], c: [10, 10], d: [0, 10] },
  });
  const plan = planHostPartsSync({ model: after, children });
  assert.equal(plan.deleteIds.length, 0);
  assert.equal(plan.updates.length, 2);
  const seg = plan.updates.find((u) => u.id === "s1").changes;
  assert.deepEqual(
    seg.points.map((p) => p.id),
    ["c", "d"]
  );
});

test("sync: a part that no longer exists, or a host that is gone", () => {
  const before = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
    lines: [["M", "N"]],
  });
  const line = getPolygonSegments(before).find(
    (s) => s.source === "INNER_LINE"
  );
  const children = [child("s1", buildSegmentFields(line))];
  const after = makeHost({
    contour: ["A", "M", "B", "C", "N", "D"],
    coords: { ...SQUARE, M: [5, 0], N: [5, 10] },
  });
  assert.deepEqual(planHostPartsSync({ model: after, children }).deleteIds, [
    "s1",
  ]);
  assert.deepEqual(planHostPartsSync({ model: null, children }).deleteIds, [
    "s1",
  ]);
});

test("sync: a copy of a child (own points) is detached, not deleted", () => {
  const model = makeHost({ contour: ["A", "B", "C", "D"], coords: SQUARE });
  const fields = buildZoneFields(computePolygonZones(model)[0]);
  const copy = child("copy", {
    ...fields,
    points: ["w", "x", "y", "z"].map((id) => ({ id })),
  });
  const plan = planHostPartsSync({
    model,
    children: [child("c1", fields), copy],
  });
  assert.deepEqual(plan.detachIds, ["copy"]);
  assert.deepEqual(plan.deleteIds, []);
  assert.deepEqual(planHostPartsSync({ model: null, children: [copy] }), {
    updates: [],
    creates: [],
    deleteIds: [],
    detachIds: ["copy"],
  });
});

test("brush host candidates: topmost by default, template list when set", async () => {
  const { default: isBrushHostCandidate } =
    await import("./isBrushHostCandidate.js");
  const part = (annotationTemplateId) => ({
    annotationTemplateId,
    autoCreatedFrom: "host",
    autoGenKind: "PART_BRUSH",
    hostPart: { kind: "ZONE" },
  });
  const host = { annotationTemplateId: "slab" };

  // no list: any polygon, a part included — but a part of the armed template
  const free = { id: "matA" };
  assert.equal(isBrushHostCandidate(host, free), true);
  assert.equal(isBrushHostCandidate(part("matB"), free), true);
  assert.equal(isBrushHostCandidate(part("matA"), free), false);

  // list: only the annotations of the listed templates
  const limited = { id: "matA", brushHostTemplateIds: ["slab"] };
  assert.equal(isBrushHostCandidate(host, limited), true);
  assert.equal(isBrushHostCandidate(part("matB"), limited), false);
  assert.equal(
    isBrushHostCandidate({ annotationTemplateId: "x" }, limited),
    false
  );
});

test("outward orientation of a painted segment: away from the material", () => {
  const model = makeHost({
    contour: ["A", "B", "C", "D"],
    cuts: [["h1", "h2", "h3", "h4"]],
    inner: { M: [5, 0], N: [5, 4] },
    lines: [["M", "N"]],
    coords: { ...SQUARE, h1: [4, 4], h2: [6, 4], h3: [6, 6], h4: [4, 6] },
  });
  const seg = (a, b) => ({ a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } });
  // contour edge A → B: material on its left (+normal = +y), band on the right
  assert.equal(
    getHostSegmentOutwardOrientation(seg([0, 0], [10, 0]), model),
    -1
  );
  assert.equal(
    getHostSegmentOutwardOrientation(seg([10, 0], [0, 0]), model),
    1
  );
  // opening edge h1 → h2: the hole is on its left, the band goes into it
  assert.equal(getHostSegmentOutwardOrientation(seg([4, 4], [6, 4]), model), 1);
  // inner line: material on both sides
  assert.equal(
    getHostSegmentOutwardOrientation(seg([5, 0], [5, 4]), model),
    null
  );
});
