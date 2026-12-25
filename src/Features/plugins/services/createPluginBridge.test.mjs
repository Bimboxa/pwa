// node src/Features/plugins/services/createPluginBridge.test.mjs
import assert from "node:assert/strict";

import createPluginBridge from "./createPluginBridge.js";
import sanitizePluginManifest from "../utils/sanitizePluginManifest.js";
import {
  getFrameAngleFromPoints,
  getLocalFrameAxes,
  normalizeFrameAngle,
} from "../utils/annotationLocalFrame.js";
import annotationToPluginShape from "../utils/annotationToPluginShape.js";
import computePluginCalepinageLines from "../utils/computePluginCalepinageLines.js";
import sanitizePluginOutputs from "../utils/sanitizePluginOutputs.js";
import sanitizePluginPhasing from "../utils/sanitizePluginPhasing.js";
import sanitizePluginResults from "../utils/sanitizePluginResults.js";
import sanitizePluginTemplatesSpec, {
  coercePluginFieldValue,
} from "../utils/sanitizePluginTemplatesSpec.js";

const ORIGIN = "https://plugin.example";

function setup(grantedPermissions) {
  const sent = [];
  const bridge = createPluginBridge({
    origin: ORIGIN,
    grantedPermissions,
    getInit: () => ({ scope: { id: "s1" } }),
    handlers: {
      "context.get": () => ({ scope: { id: "s1" } }),
      "storage.get": ({ key }) => `value of ${key}`,
      "annotations.query": () => {
        throw new Error("boom");
      },
    },
    post: (m) => sent.push(m),
  });
  const call = (method, params, origin = ORIGIN) =>
    bridge.handleMessage({
      origin,
      data: { bimboxa: 1, kind: "request", id: method, method, params },
    });
  return { bridge, sent, call };
}

// handshake: requested permissions limited to the granted ones
{
  const { sent, call } = setup(["scope:read", "storage"]);
  assert.equal(
    await call("handshake", { permissions: ["storage", "annotations:write"] }),
    true
  );
  assert.deepEqual(sent[0].result.permissions, ["storage"]);
  assert.equal(sent[0].result.apiVersion, "1");
  assert.deepEqual(sent[0].result.scope, { id: "s1" });

  await call("storage.get", { key: "project" });
  assert.equal(sent[1].result, "value of project");

  // granted by the org but NOT requested by the plugin: refused
  await call("context.get");
  assert.equal(sent[2].error.code, "PERMISSION_DENIED");
}

// nothing but the handshake before the handshake
{
  const { sent, call } = setup(["storage"]);
  await call("storage.get", { key: "project" });
  assert.equal(sent[0].error.code, "PERMISSION_DENIED");
}

// foreign origin and foreign messages are ignored, without any answer
{
  const { sent, call, bridge } = setup(["storage"]);
  assert.equal(await call("handshake", {}, "https://evil.example"), false);
  assert.equal(
    await bridge.handleMessage({ origin: ORIGIN, data: { hello: 1 } }),
    false
  );
  assert.equal(sent.length, 0);
}

// unknown method, handler error
{
  const { sent, call } = setup(["annotations:read"]);
  await call("handshake", { permissions: ["annotations:read"] });
  await call("db.dump");
  assert.equal(sent[1].error.code, "METHOD_NOT_FOUND");
  await call("annotations.query");
  assert.equal(sent[2].error.code, "HOST_ERROR");
  await call("toString");
  assert.equal(sent[3].error.code, "METHOD_NOT_FOUND");
}

// templates.ensure sits behind its own permission
{
  const { sent, call } = setup(["annotations:read", "templates:write"]);
  await call("handshake", { permissions: ["annotations:read"] });
  await call("templates.ensure", { templates: [] });
  assert.equal(sent[1].error.code, "PERMISSION_DENIED");
}

// declared templates are reduced to plain, bounded data
{
  const spec = sanitizePluginTemplatesSpec({
    listing: { label: "  Mon plugin  " },
    templates: [
      {
        key: "zone",
        label: "Zone",
        type: "POLYGON",
        color: "red; background:url(x)",
        fields: [
          { key: "h", label: "Hauteur", type: "number", unit: "m", defaultValue: 0.3 },
          { key: "h", label: "duplicate" },
          { key: "c", type: "select", options: ["C25/30", 12, { a: 1 }] },
          { key: "x", type: "html", onClick: "alert(1)" },
          { label: "no key" },
        ],
      },
      { key: "zone", label: "Duplicate", type: "POLYGON" },
      { key: "obj", label: "Unsupported", type: "OBJECT_3D" },
    ],
  });
  assert.equal(spec.listingLabel, "Mon plugin");
  assert.equal(spec.templates.length, 1);
  const [zone] = spec.templates;
  assert.equal(zone.color, null);
  assert.deepEqual(
    zone.fields.map((f) => [f.key, f.type]),
    [
      ["h", "number"],
      ["c", "select"],
      ["x", "text"],
    ]
  );
  assert.deepEqual(zone.fields[1].options, ["C25/30", "12", "[object Object]"]);
  assert.equal("onClick" in zone.fields[2], false);

  const [h, c] = zone.fields;
  assert.equal(coercePluginFieldValue(h, "0,35"), 0.35);
  assert.equal(coercePluginFieldValue(h, "abc"), null);
  assert.equal(coercePluginFieldValue(h, ""), null);
  assert.equal(coercePluginFieldValue(c, "C25/30"), "C25/30");
  assert.equal(coercePluginFieldValue(c, "C90"), null);
}

// events reach the plugin only after the handshake, with the permission
{
  const { sent, call, bridge } = setup(["selection:read", "annotations:read"]);
  assert.equal(bridge.emit("selection.changed", { annotationIds: [] }), false);
  await call("handshake", { permissions: ["selection:read"] });
  assert.equal(bridge.emit("selection.changed", { annotationIds: ["a"] }), true);
  assert.equal(bridge.emit("annotations.changed"), false);
  assert.equal(bridge.emit("anything.else"), false);
  assert.deepEqual(sent[1], {
    bimboxa: 1,
    kind: "event",
    event: "selection.changed",
    payload: { annotationIds: ["a"] },
  });
}

// a manifest only describes surfaces of the plugin's own origin
{
  const manifest = sanitizePluginManifest(
    {
      version: "1.4.0",
      surfaces: {
        panel: { url: "../index.html#surface=panel", width: 5000 },
        main: { url: "https://evil.example/index.html" },
        background: { url: "javascript:alert(1)" },
        tools: [
          {
            key: "verifications",
            label: "Vérifications",
            url: "../index.html#surface=tool:verifications",
            viewers: ["MAP", 3],
          },
          { key: "verifications", url: "../other.html" },
          { key: "bad key", url: "../index.html" },
          { key: "away", url: "//evil.example/x.html" },
        ],
      },
    },
    { manifestUrl: `${ORIGIN}/app/bimboxa/bimboxa-plugin.json`, origin: ORIGIN }
  );
  assert.deepEqual(manifest.panel, {
    url: `${ORIGIN}/app/index.html#surface=panel`,
    width: 640,
  });
  assert.equal(manifest.main, null);
  assert.equal(manifest.background, null);
  assert.equal(manifest.tools.length, 1);
  assert.deepEqual(manifest.tools[0].viewers, ["MAP"]);
}

// results are reduced to plain, bounded data
{
  const results = sanitizePluginResults({
    results: [
      {
        id: "a",
        status: "ko",
        label: "Non vérifié",
        values: [
          { label: "ELU travée X", value: 0.82, status: "ko" },
          { label: "σ béton", value: "12,4", unit: "MPa" },
          { label: "no value" },
          { value: 1 },
        ],
      },
      { id: "a", status: "ok" },
      { id: "b", status: "exploded" },
      { status: "ok" },
    ],
  });
  assert.equal(results.length, 2);
  assert.equal(results[0].result.status, "ko");
  assert.equal(results[0].result.values.length, 2);
  assert.deepEqual(results[0].result.values[1], {
    label: "σ béton",
    value: "12,4",
    unit: "MPa",
    status: null,
  });
  assert.deepEqual(results[1], { id: "b", result: null });
}

// --- several listings, POINT templates, calepinage, procedures -------------
{
  const spec = sanitizePluginTemplatesSpec({
    listing: { label: "Mon plugin" },
    templates: [
      { key: "poteau", label: "Poteau", type: "POINT", calepinage: true },
      { key: "zone", label: "Zone", type: "POLYGON" },
    ],
    listings: [
      {
        key: "renforts",
        label: "Renforts",
        templates: [
          { key: "renfort", label: "Renfort", type: "POLYGON", calepinage: true },
          { key: "zone", label: "Duplicate of main", type: "POLYGON" },
        ],
      },
      { key: "main", label: "Cannot replace main", templates: [] },
      { key: "bad key!", label: "Dropped", templates: [] },
    ],
    procedures: [
      { key: "renforts", label: "Calcul", listing: "renforts", group: "renforts" },
      { key: "ghost", label: "Unknown listing", listing: "nowhere" },
      { key: "no-label" },
    ],
  });
  assert.equal(spec.templates.length, 2);
  assert.equal(spec.templates[0].type, "POINT");
  assert.equal(spec.templates[0].calepinage, false); // POLYGON only
  assert.deepEqual(
    spec.listings.map((l) => [l.key, l.templates.map((t) => t.key)]),
    [
      ["main", ["poteau", "zone"]],
      ["renforts", ["renfort"]],
    ]
  );
  assert.equal(spec.listings[1].templates[0].calepinage, true);
  assert.deepEqual(spec.procedures, [
    { key: "renforts", label: "Calcul", listing: "renforts", group: "renforts" },
  ]);
}

// --- outputs: third-party input is reduced to bounded data -----------------
{
  const { group, annotations } = sanitizePluginOutputs({
    group: "renforts",
    annotations: [
      {
        key: "z1",
        templateKey: "renfort",
        baseMapId: "plan-1",
        label: "Zone 1",
        points: [{ x: 0, y: 0 }, [4, 0], { x: 4, y: "6" }, { x: 0, y: 6 }],
        layoutLines: [
          { points: [[2, 0], [2, 6]], spacing: 0.5, color: "#1565c0", onClick: "x" },
          { points: [[2, 0]], spacing: 0.5 },
          { points: [[0, 3], [4, 3]], spacing: -1 },
        ],
      },
      { key: "z1", templateKey: "renfort", baseMapId: "plan-1", points: [[0, 0]] },
      { key: "z2", templateKey: "renfort", points: [[0, 0]] },
      { key: "z3", templateKey: "renfort", baseMapId: "plan-1", points: [] },
    ],
  });
  assert.equal(group, "renforts");
  assert.equal(annotations.length, 1);
  assert.equal(annotations[0].points.length, 3); // the non-numeric one is dropped
  assert.deepEqual(annotations[0].layoutLines, [
    {
      points: [{ x: 2, y: 0 }, { x: 2, y: 6 }],
      spacing: 0.5,
      label: null,
      color: "#1565c0",
    },
  ]);
  assert.equal(sanitizePluginOutputs({ group: "bad group" }).group, null);
}

// --- local frame: angle convention and plugin shape -------------------------
{
  assert.equal(normalizeFrameAngle(370), 10);
  assert.equal(normalizeFrameAngle(-180), 180);
  assert.equal(normalizeFrameAngle("x"), 0);
  // counter-clockwise as seen on the plan (y down): 90° points up
  const axes = getLocalFrameAxes(90);
  assert.ok(Math.abs(axes.x.x) < 1e-9 && Math.abs(axes.x.y + 1) < 1e-9);
  assert.equal(getFrameAngleFromPoints({ x: 0, y: 0 }, { x: 0, y: -5 }), 90);
  assert.equal(
    getFrameAngleFromPoints({ x: 0, y: 0 }, { x: 10, y: -3 }, { step: 15 }),
    15
  );

  const annotation = {
    id: "a",
    type: "POLYGON",
    points: [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
      { x: 0, y: 100 },
    ],
    localFrame: { visible: true, angle: 31.24 },
  };
  const baseMap = { meterByPx: 0.01, image: { imageSize: { width: 1000, height: 500 } } };
  const template = { pluginKey: "P", pluginTemplateKey: "zone", pluginLocalFrame: true };
  const shape = annotationToPluginShape(annotation, { baseMap, template, pluginKey: "P" });
  // default origin: centre of the bounding box, in meters
  assert.deepEqual(shape.frame, { angle: 31.2, origin: { x: 1, y: 0.5 } });
  const moved = annotationToPluginShape(
    { ...annotation, localFrame: { angle: 0, origin: { x: 0.5, y: 0.5 } } },
    { baseMap, template, pluginKey: "P" }
  );
  assert.deepEqual(moved.frame.origin, { x: 5, y: 2.5 });
  // not for another plugin, nor for a template without a frame
  assert.equal(
    annotationToPluginShape(annotation, { baseMap, template, pluginKey: "Q" }).frame,
    null
  );
  // a POINT annotation gives its single point
  const point = annotationToPluginShape(
    { id: "p", type: "POINT", point: { x: 100, y: 50 } },
    { baseMap, template: { pluginKey: "P", pluginTemplateKey: "poteau" }, pluginKey: "P" }
  );
  assert.deepEqual(point.points, [{ x: 1, y: 0.5 }]);
}

// --- procedure.run needs annotations:write ---------------------------------
{
  const sent = [];
  const bridge = createPluginBridge({
    origin: "https://plugin.test",
    grantedPermissions: ["annotations:write"],
    handlers: {},
    post: (message) => sent.push(message),
  });
  assert.equal(bridge.emit("procedure.run", { key: "renforts" }), false);
  await bridge.handleMessage({
    origin: "https://plugin.test",
    data: {
      bimboxa: 1,
      kind: "request",
      id: 1,
      method: "handshake",
      params: { permissions: ["annotations:write"] },
    },
  });
  assert.equal(bridge.emit("procedure.run", { key: "renforts" }), true);
  assert.deepEqual(sent.at(-1).payload, { key: "renforts" });
}

// --- value maps: listing declaration, maps, raster --------------------------
{
  const { default: sanitizeSpec } = await import(
    "../utils/sanitizePluginTemplatesSpec.js"
  );
  const { default: sanitizeValueMaps } = await import(
    "../../valueMaps/utils/sanitizeValueMaps.js"
  );
  const { rasterizeValueMap, getValueMapValueAt } = await import(
    "../../valueMaps/utils/rasterizeValueMap.js"
  );
  const { getValueMapRange } = await import(
    "../../valueMaps/utils/valueMapPalettes.js"
  );

  const spec = sanitizeSpec({
    templates: [{ key: "zone", label: "Zone", type: "POLYGON" }],
    listings: [
      {
        key: "ef",
        label: "Calcul EF",
        type: "VALUE_MAP",
        fields: [
          { key: "Mx", label: "Mx", unit: "kN.m/m" },
          { key: "w", label: "Flèche", palette: "SEQUENTIAL", decimals: 1 },
          { key: "bad key" },
        ],
        variants: [{ key: "elu", label: "ELU" }, { key: "els" }],
      },
      { key: "empty", type: "VALUE_MAP", fields: [] },
    ],
    procedures: [{ key: "ef", label: "Calcul EF", listing: "ef" }],
  });
  const listing = spec.listings.find((l) => l.key === "ef");
  assert.equal(listing.type, "VALUE_MAP");
  assert.deepEqual(listing.templates, []);
  assert.deepEqual(
    listing.valueMap.fields.map((f) => [f.key, f.palette, f.decimals]),
    [
      ["Mx", "DIVERGING", 2],
      ["w", "SEQUENTIAL", 1],
    ]
  );
  assert.deepEqual(
    listing.valueMap.variants.map((v) => v.label),
    ["ELU", "els"]
  );
  // a value-map listing without field is not a listing
  assert.equal(spec.listings.some((l) => l.key === "empty"), false);
  assert.equal(spec.procedures[0].listing, "ef");

  const square = {
    baseMapId: "b1",
    nodes: [0, 0, 4, 0, 4, 4, 0, 4],
    triangles: [
      [0, 1, 2],
      [0, 2, 3],
    ],
    values: {
      Mx: { elu: [0, 10, 20, 10], els: new Float64Array([0, 5, 10, 5]) },
      w: { elu: [0, 1, 2, 1] },
      unknown: { elu: [1, 1, 1, 1] },
    },
  };
  const { maps, skipped } = sanitizeValueMaps(
    [
      square,
      { ...square, baseMapId: "b2", triangles: [0, 1, 9] },
      { ...square, baseMapId: "b3", values: { Mx: { elu: [1, 2] } } },
    ],
    listing.valueMap
  );
  assert.equal(maps.length, 1);
  assert.equal(skipped, 2);
  assert.equal(maps[0].nodes.length, 8);
  assert.deepEqual(Array.from(maps[0].triangles), [0, 1, 2, 0, 2, 3]);
  assert.deepEqual(Object.keys(maps[0].values), ["Mx", "w"]);
  assert.deepEqual(Object.keys(maps[0].values.Mx), ["elu", "els"]);
  assert.deepEqual(Object.keys(maps[0].values.w), ["elu"]);

  const values = maps[0].values.Mx.elu;
  const range = getValueMapRange([values], "DIVERGING");
  assert.deepEqual([range.min, range.max], [0, 20]);
  assert.deepEqual(range.domain, [-20, 20]);
  assert.deepEqual(getValueMapRange([values], "SEQUENTIAL").domain, [0, 20]);
  assert.equal(getValueMapRange([], "DIVERGING"), null);

  // centre of the square: on the 0-2 diagonal, halfway
  const at = (x, y) => getValueMapValueAt({ ...maps[0], values }, x, y);
  assert.ok(Math.abs(at(2, 2) - 10) < 1e-6);
  assert.ok(Math.abs(at(4, 2) - 15) < 1e-6);
  assert.equal(at(5, 2), null);

  const raster = rasterizeValueMap({
    ...maps[0],
    values,
    domain: range.domain,
    palette: "DIVERGING",
  });
  assert.equal(raster.width, 1400);
  assert.equal(raster.height, 1400);
  assert.deepEqual(raster.bounds, { x: 0, y: 0, width: 4, height: 4 });
  // every pixel of the square is covered (no seam on the diagonal)
  let blank = 0;
  for (let i = 3; i < raster.pixels.length; i += 4)
    if (raster.pixels[i] !== 255) blank += 1;
  assert.equal(blank, 0);
  // positive values: on the red side of the diverging palette
  const corner = (raster.width * (raster.height - 2) + raster.width - 2) * 4;
  assert.ok(raster.pixels[corner] > raster.pixels[corner + 2]);
}

// --- procedure.run also reaches a plugin holding valueMaps:write only -------
{
  const sent = [];
  const bridge = createPluginBridge({
    origin: "https://plugin.example",
    grantedPermissions: ["valueMaps:write"],
    handlers: {},
    post: (message) => sent.push(message),
  });
  await bridge.handleMessage({
    origin: "https://plugin.example",
    data: {
      bimboxa: 1,
      kind: "request",
      id: 1,
      method: "handshake",
      params: { permissions: ["valueMaps:write"] },
    },
  });
  assert.equal(bridge.emit("procedure.run", { key: "ef" }), true);
  assert.equal(bridge.emit("selection.changed", {}), false);
}

console.log("createPluginBridge: ok");

// --- templates: group, brush, exclusive group, calepinage coupling
{
  const { listings } = sanitizePluginTemplatesSpec({
    listing: { label: "Main" },
    templates: [{ key: "zone", label: "Zone", type: "POLYGON" }],
    listings: [
      {
        key: "renforts",
        label: "Renfort",
        templates: [
          {
            key: "joncs",
            label: "Joncs",
            type: "POLYGON",
            group: "Carbone",
            defaultTool: "brush",
            brushHosts: ["zone", "zone", 3],
            exclusiveGroup: "renfort",
            fields: [
              { key: "eX", label: "Esp. X", type: "number", unit: "mm" },
              { key: "note", label: "Note", type: "text" },
            ],
            calepinage: {
              lines: [
                { axis: "x", spacingField: "eX", spacingUnit: "mm", label: "X {eX}" },
                { axis: "y", spacingField: "note" }, // not a number field
                { axis: "z", spacingField: "eX" }, // unknown axis
              ],
            },
          },
          { key: "pt", label: "Pt", type: "POINT", defaultTool: "brush", exclusiveGroup: "g" },
        ],
      },
    ],
  });
  const [joncs, pt] = listings[1].templates;
  assert.equal(joncs.group, "Carbone");
  assert.equal(joncs.defaultTool, "brush");
  assert.deepEqual(joncs.brushHosts, ["zone"]);
  assert.equal(joncs.exclusiveGroup, "renfort");
  assert.equal(joncs.calepinage, true);
  assert.deepEqual(joncs.calepinageRule, {
    lines: [
      { axis: "x", spacingField: "eX", spacingUnit: "mm", label: "X {eX}", color: null },
    ],
  });
  assert.equal(pt.defaultTool, null);
  assert.equal(pt.exclusiveGroup, null);
  assert.equal(listings[0].templates[0].calepinageRule, null);
}

// --- host link in the plugin shape
{
  const hosted = annotationToPluginShape({
    id: "a",
    type: "POLYGON",
    points: [],
    autoCreatedFrom: "h",
    autoGenKind: "PART_BRUSH",
    hostPart: { kind: "ZONE" },
  });
  assert.equal(hosted.hostId, "h");
  assert.equal(hosted.hostPartKind, "ZONE");
  // a detached copy keeps no link
  assert.equal(
    annotationToPluginShape({ id: "b", autoCreatedFrom: "h" }).hostId,
    null
  );
}

// --- calepinage lines derived from the coupling
{
  const rule = {
    lines: [
      { axis: "x", spacingField: "eX", spacingUnit: "mm", label: "X Ø{d}" },
      { axis: "y", spacingField: "eY", spacingUnit: "mm" },
    ],
  };
  // 400 x 200 px rectangle
  const points = [
    { x: 0, y: 0 },
    { x: 400, y: 0 },
    { x: 400, y: 200 },
    { x: 0, y: 200 },
  ];
  const lines = computePluginCalepinageLines({
    rule,
    fields: [{ key: "d", defaultValue: 8 }],
    props: { eX: 150 },
    angle: 0,
    points,
  });
  // no value for eY: only the X line
  assert.equal(lines.length, 1);
  assert.equal(lines[0].spacingCm, 15);
  assert.equal(lines[0].label, "X Ø8");
  // bars along X are carried by a vertical line spanning the height
  const [a, b] = lines[0].points;
  assert.ok(Math.abs(a.x - b.x) < 1e-6);
  assert.ok(Math.abs(Math.abs(a.y - b.y) - 200) < 1e-6);

  // frame turned by 90°: the X bars now run along the plan's Y
  const [turned] = computePluginCalepinageLines({
    rule,
    props: { eX: 150 },
    angle: 90,
    points,
  });
  assert.ok(Math.abs(turned.points[0].y - turned.points[1].y) < 1e-6);
  assert.ok(
    Math.abs(Math.abs(turned.points[0].x - turned.points[1].x) - 400) < 1e-6
  );
}

// --- height and span guide line in the plugin shape
{
  const shape = annotationToPluginShape(
    {
      id: "z",
      type: "POLYGON",
      points: [],
      height: "0.25",
      guideLines: [
        { points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }, // a slope: ignored
        { isSpan: true, points: [{ x: 0, y: 0 }, { x: 300, y: 400 }] },
      ],
    },
    { baseMap: { meterByPx: 0.01 } }
  );
  assert.equal(shape.height, 0.25);
  assert.equal(shape.spanLength, 5);
  const bare = annotationToPluginShape({ id: "b", points: [] });
  assert.equal(bare.height, null);
  assert.equal(bare.spanLength, null);
}

console.log("plugins: host link, template options and calepinage coupling OK");

// --- phasing.set: its own permission, bounded and normalized spec ----------
{
  const { sent, call } = setup(["annotations:write", "phasing:write"]);
  await call("handshake", { permissions: ["annotations:write"] });
  await call("phasing.set", { key: "montage" });
  assert.equal(sent[1].error.code, "PERMISSION_DENIED");

  const spec = sanitizePluginPhasing({
    key: "montage",
    label: "  Plan de montage ",
    phases: [
      { key: "p0", label: "Implantation" },
      { key: "p1", label: "Niveau 1" },
      { key: "p1", label: "duplicate" },
      { key: "bad key", label: "refused" },
      { key: "p2", label: "Niveau 2" },
    ],
    annotations: [
      { group: "montage", key: "a", from: "p1" },
      { group: "montage", key: "b", from: "p0", to: "p1" },
      { group: "montage", key: "c", phases: ["p2", "p0", "p2", "unknown"] },
      { group: "montage", key: "a", from: "p0" }, // duplicate output
      { group: "montage", key: "d", from: "unknown" }, // no phase: dropped
      { group: "montage", key: "e", phases: [] },
      { key: "f", from: "p0" }, // no group
    ],
  });
  assert.equal(spec.key, "montage");
  assert.equal(spec.label, "Plan de montage");
  assert.deepEqual(
    spec.phases.map((p) => p.key),
    ["p0", "p1", "p2"]
  );
  assert.deepEqual(spec.annotations, [
    { group: "montage", key: "a", indexes: [1, 2] },
    { group: "montage", key: "b", indexes: [0, 1] },
    { group: "montage", key: "c", indexes: [0, 2] },
  ]);
  assert.equal(sanitizePluginPhasing(null).key, null);
  assert.deepEqual(sanitizePluginPhasing({ phases: "x" }).phases, []);
}

console.log("phasing.set ok");
