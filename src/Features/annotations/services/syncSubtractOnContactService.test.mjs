import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import Dexie from "dexie";
import { indexedDB, IDBKeyRange } from "fake-indexeddb";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);

// Browser globals some transitive modules touch at import time.
globalThis.self ??= globalThis;
globalThis.window ??= globalThis;
globalThis.document ??= {
  createElement: () => ({ getContext: () => null, style: {} }),
  createElementNS: () => ({ style: {} }),
};
globalThis.addEventListener ??= () => {};
globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };

// The service runs on a real Dexie (fake-indexeddb) handed to the bundle
// through a global; the MUI theme reached by the 3D builders is stubbed.
const db = new Dexie(`subtract-on-contact-${Math.random()}`, {
  indexedDB,
  IDBKeyRange,
});
db.version(1).stores({
  annotations: "id,projectId,annotationTemplateId,instanceOfBlockId,blockId",
  annotationTemplates: "id,projectId",
  baseMaps: "id,projectId",
  listings: "id,projectId",
  points: "id",
  blocks: "id,projectId",
  relAnnotationSubtractions:
    "id,projectId,sourceAnnotationId,targetAnnotationId",
});
globalThis.__syncSubtractOnContactTestDb = db;

const bundle = await build({
  stdin: {
    contents: `
      export { default as syncSubtractOnContactService } from "Features/annotations/services/syncSubtractOnContactService";
    `,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  logLevel: "silent",
  define: { "import.meta.env": '{"BASE_URL":"/"}' },
  loader: { ".jsx": "jsx", ".png": "dataurl", ".svg": "dataurl" },
  plugins: [
    {
      name: "aliases",
      setup(b) {
        b.onResolve({ filter: /^App\/db\/db$/ }, () => ({
          path: "db-stub",
          namespace: "stub",
        }));
        b.onResolve({ filter: /^@mui\/material\/styles$/ }, () => ({
          path: "mui-stub",
          namespace: "stub",
        }));
        b.onLoad({ filter: /^db-stub$/, namespace: "stub" }, () => ({
          contents:
            "const db = globalThis.__syncSubtractOnContactTestDb; export default db; export const withSystemWrite = (fn) => fn(); export const withHardDelete = (fn) => fn();",
          loader: "js",
        }));
        b.onLoad({ filter: /^mui-stub$/, namespace: "stub" }, () => ({
          contents:
            "export const lighten = (c) => c; export const darken = (c) => c; export const alpha = (c) => c; export const createTheme = (t) => t ?? {};",
          loader: "js",
        }));
        b.onResolve({ filter: /^(Features|App|Styles|Data)\// }, (args) => {
          const base = path.join(root, "src", args.path);
          return {
            path: /\.(js|jsx|mjs|json|png|svg)$/.test(base)
              ? base
              : base + ".js",
          };
        });
      },
    },
  ],
});
const { syncSubtractOnContactService } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// -- fixtures --
// A 20 m x 10 m plan. A 6 m high facade (a thin POLYLINE wall) along y = 500
// and « window » POLYLINE walls of a template carrying the option.

const W = 2000;
const H = 1000;
const PROJECT = "project";

async function reset() {
  await Promise.all(db.tables.map((table) => table.clear()));
  await db.baseMaps.add({
    id: "plan",
    projectId: PROJECT,
    image: { imageSize: { width: W, height: H } },
    meterByPx: 0.01,
    orientation: "HORIZONTAL",
    position: { x: 0, y: 0, z: 0 },
  });
  await db.annotationTemplates.bulkAdd([
    { id: "window", projectId: PROJECT, subtractOnContact: true },
    { id: "facade", projectId: PROJECT },
  ]);
}

// A two-point POLYLINE wall between x1 and x2 (pixels) at ordinate y.
async function addWall({ id, x1, x2, y = 500, ...rest }) {
  await db.points.bulkAdd([
    { id: `${id}-a`, x: x1 / W, y: y / H },
    { id: `${id}-b`, x: x2 / W, y: y / H },
  ]);
  await db.annotations.add({
    id,
    type: "POLYLINE",
    projectId: PROJECT,
    baseMapId: "plan",
    strokeColor: "#70aac6",
    strokeOpacity: 1,
    strokeType: "SOLID",
    points: [{ id: `${id}-a` }, { id: `${id}-b` }],
    ...rest,
  });
}

const addFacade = ({ id = "facade", y = 500, height = 6 } = {}) =>
  addWall({
    id,
    x1: 200,
    x2: 1800,
    y,
    annotationTemplateId: "facade",
    strokeWidth: 2,
    strokeWidthUnit: "PX",
    height,
  });

const addWindow = ({ id, x1, x2 }) =>
  addWall({
    id,
    x1,
    x2,
    annotationTemplateId: "window",
    strokeWidth: 10,
    strokeWidthUnit: "CM",
    height: 1.3,
    offsetZ: 2,
  });

const moveWall = (id, y) =>
  db.points.bulkUpdate([
    { key: `${id}-a`, changes: { y: y / H } },
    { key: `${id}-b`, changes: { y: y / H } },
  ]);

const getPairs = async () =>
  (await db.relAnnotationSubtractions.toArray())
    .map((rel) => `${rel.sourceAnnotationId}>${rel.targetAnnotationId}`)
    .sort();

// -- tests --

test("a window created in a facade is subtracted from it", async () => {
  await reset();
  await addFacade();
  await addWindow({ id: "w1", x1: 600, x2: 800 });
  const result = await syncSubtractOnContactService({ annotationIds: ["w1"] });
  assert.equal(result.addedCount, 1);
  assert.deepEqual(await getPairs(), ["facade>w1"]);
  const [rel] = await db.relAnnotationSubtractions.toArray();
  assert.equal(rel.origin, "CONTACT");
});

test("a host edited into contact picks up the windows already there", async () => {
  await reset();
  // The facade lies 2 m away when the windows are created: no contact.
  await addFacade({ y: 700 });
  await addWindow({ id: "w1", x1: 600, x2: 800 });
  await addWindow({ id: "w2", x1: 1200, x2: 1400 });
  await syncSubtractOnContactService({ annotationIds: ["w1", "w2"] });
  assert.deepEqual(await getPairs(), []);

  // The facade is moved onto them: syncing the HOST alone links both.
  await moveWall("facade", 500);
  const result = await syncSubtractOnContactService({
    annotationIds: ["facade"],
  });
  assert.equal(result.addedCount, 2);
  assert.deepEqual(await getPairs(), ["facade>w1", "facade>w2"]);

  // Moved away again: the contact relations are dropped.
  await moveWall("facade", 700);
  const lost = await syncSubtractOnContactService({
    annotationIds: ["facade"],
  });
  assert.equal(lost.removedCount, 2);
  assert.deepEqual(await getPairs(), []);
});

test("a host raised up to a window is carved by it", async () => {
  await reset();
  // 1 m high: the window (2 m -> 3.3 m) floats above it.
  await addFacade({ height: 1 });
  await addWindow({ id: "w1", x1: 600, x2: 800 });
  await syncSubtractOnContactService({ annotationIds: ["w1"] });
  assert.deepEqual(await getPairs(), []);

  await db.annotations.update("facade", { height: 6 });
  await syncSubtractOnContactService({ annotationIds: ["facade"] });
  assert.deepEqual(await getPairs(), ["facade>w1"]);
});

test("a host edit leaves the relations of the other hosts alone", async () => {
  await reset();
  await addFacade();
  await addFacade({ id: "other", y: 700 });
  await addWindow({ id: "w1", x1: 600, x2: 800 });
  // A contact relation of another host, stale on purpose: only a sync that
  // tests THAT host may drop it.
  await db.relAnnotationSubtractions.add({
    id: "stale",
    projectId: PROJECT,
    sourceAnnotationId: "other",
    targetAnnotationId: "w1",
    origin: "CONTACT",
  });

  await syncSubtractOnContactService({ annotationIds: ["facade"] });
  assert.deepEqual(await getPairs(), ["facade>w1", "other>w1"]);

  // Syncing the cutter itself re-tests every host.
  await syncSubtractOnContactService({ annotationIds: ["w1"] });
  assert.deepEqual(await getPairs(), ["facade>w1"]);
});

test("a host of a project without any flagged annotation is a no-op", async () => {
  await reset();
  await addFacade();
  const result = await syncSubtractOnContactService({
    annotationIds: ["facade"],
  });
  assert.deepEqual(result, { addedCount: 0, removedCount: 0, cutterIds: [] });
});
