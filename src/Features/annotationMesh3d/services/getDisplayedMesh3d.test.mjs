import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
} from "three";
import { Brush, Evaluator, SUBTRACTION } from "three-bvh-csg";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../.."
);

// Bundle the real service (path aliases, three included: a data: URL import
// resolves no bare specifier — the test's own three objects are read by duck
// typing, so two copies are fine).
const bundle = await build({
  stdin: {
    contents: `export { default } from "Features/annotationMesh3d/services/getDisplayedMesh3d";`,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  plugins: [
    {
      name: "aliases",
      setup(b) {
        b.onResolve({ filter: /^Features\// }, (args) => ({
          path: path.join(root, "src", args.path + ".js"),
        }));
      },
    },
  ],
});
const { default: getDisplayedMesh3d } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

// Slab 4 × 4 × 0.3 pierced by a 1 × 1 column: the CSG soup of a live carve.
function carvedSlabGeometry() {
  const slab = new Brush(new BoxGeometry(4, 4, 0.3).translate(0, 0, 0.15));
  const column = new Brush(new BoxGeometry(1, 1, 2).translate(0, 0, 0.5));
  slab.updateMatrixWorld();
  column.updateMatrixWorld();
  const evaluator = new Evaluator();
  evaluator.attributes = ["position", "normal"];
  evaluator.useGroups = false;
  return evaluator.evaluate(slab, column, SUBTRACTION).geometry;
}

// A regular annotation's displayed object: a Group holding the SOLID mesh,
// parented in its base map group, as the builders do.
function scene({ carved, source = {}, geometry = null, userData = null }) {
  const baseMapGroup = new Group();
  const solid = new Mesh(
    geometry ??
      (carved
        ? carvedSlabGeometry()
        : new BoxGeometry(4, 4, 0.3).translate(0, 0, 0.15)),
    new MeshBasicMaterial()
  );
  solid.userData = carved
    ? { role: "SOLID", hasSubtraction: true }
    : { role: "SOLID" };
  const object = new Group();
  if (userData) object.userData = userData;
  object.add(solid);
  baseMapGroup.add(object);
  baseMapGroup.updateMatrixWorld(true);
  const editor = {
    sceneManager: {
      annotationsManager: {
        annotationsObjectsMap: { a1: object },
        getAnnotationSource: () => ({
          id: "a1",
          type: "POLYGON",
          baseMapId: "bm",
          ...source,
        }),
      },
      imagesManager: { getGroup: () => baseMapGroup },
    },
  };
  return { editor, solid };
}

test("a host carved live by a subtraction has selectable faces", () => {
  const { editor } = scene({ carved: true });
  const displayed = getDisplayedMesh3d(editor, "a1");
  assert.ok(displayed);
  assert.equal(displayed.carved, true);
  // top + bottom (each with one hole) + 4 outer sides + 4 hole sides.
  assert.equal(displayed.mesh.faces.length, 10);
  assert.equal(
    displayed.mesh.faces.filter((f) => f.holes?.length === 1).length,
    2
  );
});

test("an uncarved host keeps the plain conversion", () => {
  const { editor } = scene({ carved: false });
  const displayed = getDisplayedMesh3d(editor, "a1");
  assert.ok(displayed);
  assert.equal(displayed.carved, false);
  assert.equal(displayed.mesh.faces.length, 6);
});

test("a host with a recessed inner zone has selectable faces", () => {
  const line = { points: [{ pointId: "a" }, { pointId: "b" }] };
  const { editor } = scene({
    carved: false,
    source: {
      innerLines: [line],
      innerLineFaces: [{ id: "f", delta: -0.3 }],
    },
  });
  const displayed = getDisplayedMesh3d(editor, "a1");
  assert.ok(displayed);
  assert.equal(displayed.hasRaisedInnerLines, true);
  assert.equal(displayed.mesh.faces.length, 6);
  assert.equal(
    getDisplayedMesh3d(scene({ carved: false }).editor, "a1")
      .hasRaisedInnerLines,
    false
  );
});

// Slab 4 × 4 × 1 whose 2 × 2 core is recessed by `depth`, as the stepped
// build displays it: ring caps, outer sides, risers, and the two caps of the
// core (the bottom one stays on z = 0).
function recessedSlab(depth) {
  const O = [0, 4];
  const I = [1, 3];
  const positions = [];
  const quad = (points, flip) => {
    const [a, b, c, d] = points;
    const tris = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
    positions.push(...tris.flat());
  };
  const flat = (corners, z, up) =>
    quad(
      corners.map(([x, y]) => [x, y, z]),
      !up
    );
  const ring = (z, up) => {
    for (let k = 0; k < 4; k++) {
      const x = [O[0], O[1], O[1], O[0]];
      const y = [O[0], O[0], O[1], O[1]];
      const xi = [I[0], I[1], I[1], I[0]];
      const yi = [I[0], I[0], I[1], I[1]];
      const n = (k + 1) % 4;
      flat(
        [
          [x[k], y[k]],
          [x[n], y[n]],
          [xi[n], yi[n]],
          [xi[k], yi[k]],
        ],
        z,
        up
      );
    }
  };
  const core = [
    [I[0], I[0]],
    [I[1], I[0]],
    [I[1], I[1]],
    [I[0], I[1]],
  ];
  const walls = (corners, z0, z1, inward) =>
    corners.forEach((a, k) => {
      const b = corners[(k + 1) % 4];
      quad(
        [
          [...a, z0],
          [...b, z0],
          [...b, z1],
          [...a, z1],
        ],
        inward
      );
    });
  ring(1, true);
  ring(0, false);
  flat(core, 1 - depth, true);
  flat(core, 0, false);
  walls(
    [
      [O[0], O[0]],
      [O[1], O[0]],
      [O[1], O[1]],
      [O[0], O[1]],
    ],
    0,
    1,
    false
  );
  walls(core, 1 - depth, 1, true);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  const ringZone = {
    points: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 0, y: 4 },
    ],
    holes: [core.map(([x, y]) => ({ x, y }))],
  };
  const coreZone = { points: core.map(([x, y]) => ({ x, y })), holes: [] };
  return {
    geometry,
    userData: { innerZonesLocal: [[ringZone], [coreZone]] },
    source: {
      innerLines: [{ points: [{ pointId: "a" }, { pointId: "b" }] }],
      innerLineFaces: [{ id: "f", delta: -depth }],
    },
  };
}

test("a zone recessed down to the bottom stays one selectable face", () => {
  // Half-way down: a closed stepped solid, the core has a top and a bottom.
  const half = getDisplayedMesh3d(
    scene({ carved: false, ...recessedSlab(0.5) }).editor,
    "a1"
  );
  assert.equal(half.mesh.faces.length, 12);
  assert.equal(half.mesh.sheetFaceCount, undefined);

  // All the way down: the two caps of the core lie on each other. The frame
  // (10 faces) is closed, and the core is kept as one sheet, appended last.
  const { mesh } = getDisplayedMesh3d(
    scene({ carved: false, ...recessedSlab(1) }).editor,
    "a1"
  );
  assert.equal(mesh.faces.length, 11);
  assert.equal(mesh.sheetFaceCount, 1);
  const sheet = mesh.faces[10];
  assert.equal(sheet.loop.length, 4);
  assert.equal(sheet.holes.length, 0);
  for (const vi of sheet.loop) {
    const v = mesh.vertices[vi];
    assert.ok(Math.abs(v.z) < 1e-6);
    assert.ok([1, 3].includes(Math.round(v.x)));
    assert.ok([1, 3].includes(Math.round(v.y)));
  }
  // The sheet shares the vertices at the foot of the risers.
  assert.equal(mesh.vertices.length, 16);
});

test("the cache follows a geometry swapped in place by the carve", () => {
  const { editor, solid } = scene({ carved: false });
  assert.equal(getDisplayedMesh3d(editor, "a1").mesh.faces.length, 6);
  // subtractAnnotationGeometries: new geometry + flag on the SAME mesh.
  solid.geometry = carvedSlabGeometry();
  solid.userData = { ...solid.userData, hasSubtraction: true };
  const displayed = getDisplayedMesh3d(editor, "a1");
  assert.equal(displayed.carved, true);
  assert.equal(displayed.mesh.faces.length, 10);
});

// A MESH annotation's displayed object: a Group `isAnnotationMesh3d` holding
// one Mesh per face (`mesh3dFaceIndex`) — or, once a live subtraction
// collapsed them (collapseMesh3dHost), ONE carved solid without face index.
function meshHostScene({ carved }) {
  const baseMapGroup = new Group();
  const object = new Group();
  object.userData = { isAnnotationMesh3d: true };
  if (carved) {
    const solid = new Mesh(carvedSlabGeometry(), new MeshBasicMaterial());
    solid.userData = { role: "SOLID", hasSubtraction: true };
    object.add(solid);
  } else {
    const face = new Mesh(
      new BoxGeometry(4, 4, 0.3).translate(0, 0, 0.15),
      new MeshBasicMaterial()
    );
    face.userData = { role: "SOLID", mesh3dFaceIndex: 0 };
    object.add(face);
  }
  baseMapGroup.add(object);
  baseMapGroup.updateMatrixWorld(true);
  return {
    sceneManager: {
      annotationsManager: {
        annotationsObjectsMap: { a1: object },
        getAnnotationSource: () => ({
          id: "a1",
          type: "POLYGON",
          isMesh3d: true,
          baseMapId: "bm",
        }),
      },
      imagesManager: { getGroup: () => baseMapGroup },
    },
  };
}

test("a mesh host carved live by a subtraction has selectable faces", () => {
  const displayed = getDisplayedMesh3d(meshHostScene({ carved: true }), "a1");
  assert.ok(displayed);
  assert.equal(displayed.carved, true);
  assert.equal(displayed.isMeshHost, true);
  assert.equal(displayed.mesh.faces.length, 10);
});

test("an uncarved mesh host is addressed on its stored mesh", () => {
  assert.equal(
    getDisplayedMesh3d(meshHostScene({ carved: false }), "a1"),
    null
  );
});
