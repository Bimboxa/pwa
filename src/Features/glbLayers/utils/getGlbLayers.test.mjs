import assert from "node:assert/strict";
import { test } from "node:test";

import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene } from "three";

import getMesh3dQties from "../../annotationMesh3d/utils/getMesh3dQties.js";
import isMesh3dClosed from "../../annotationMesh3d/utils/isMesh3dClosed.js";

import buildGlbElementMesh3d, {
  getGlbDropToLocal,
  getGlbSceneToLocal,
} from "./buildGlbElementMesh3d.js";
import getGlbLayers from "./getGlbLayers.js";

function box(name, size, position, color = 0xff0000) {
  const mesh = new Mesh(
    new BoxGeometry(...size),
    new MeshStandardMaterial({ color })
  );
  mesh.name = name;
  mesh.position.set(...position);
  return mesh;
}

function group(name, children, userData = {}) {
  const node = new Group();
  node.name = name;
  Object.assign(node.userData, userData);
  children.forEach((child) => node.add(child));
  return node;
}

test("top-level groups are layers, their meshes are elements", () => {
  const scene = new Scene();
  scene.add(
    group("Murs", [
      box("Mur A", [4, 2.5, 0.2], [0, 1.25, 0], 0x00ff00),
      box("Mur B", [0.2, 2.5, 3], [2, 1.25, 1.5], 0x00ff00),
    ]),
    group("Dalles", [box("Dalle", [4, 0.2, 3], [0, -0.1, 1.5], 0x0000ff)])
  );

  const { layers, bbox, isStructured } = getGlbLayers(scene);
  assert.equal(isStructured, true);
  assert.deepEqual(
    layers.map((layer) => [layer.name, layer.color, layer.elements.length]),
    [
      ["Murs", "#00ff00", 2],
      ["Dalles", "#0000ff", 1],
    ]
  );
  assert.deepEqual(
    layers[0].elements.map((element) => element.name),
    ["Mur A", "Mur B"]
  );
  assert.equal(layers[0].elements[0].triangleCount, 12);
  assert.equal(layers[0].elements[0].positions.length, 12 * 9);
  assert.ok(Math.abs(bbox.min.y + 0.2) < 1e-6);
  assert.ok(Math.abs(bbox.max.y - 2.5) < 1e-6);
});

test("a lone wrapper root is skipped, a lone layer is kept", () => {
  const wrapped = new Scene();
  wrapped.add(
    group("world", [
      group("Murs", [box("Mur", [1, 1, 1], [0, 0, 0])]),
      group("Dalles", [box("Dalle", [1, 1, 1], [2, 0, 0])]),
    ])
  );
  assert.deepEqual(
    getGlbLayers(wrapped).layers.map((layer) => layer.name),
    ["Murs", "Dalles"]
  );

  const single = new Scene();
  single.add(group("Murs", [box("Mur", [1, 1, 1], [0, 0, 0])]));
  const result = getGlbLayers(single);
  assert.deepEqual(
    result.layers.map((layer) => layer.name),
    ["Murs"]
  );
  assert.equal(result.isStructured, false);
});

test("extras.layer wins over the hierarchy, loose meshes go to the default layer", () => {
  const scene = new Scene();
  const door = box("Porte", [1, 2, 0.1], [0, 1, 0]);
  door.userData.layer = "Menuiseries";
  const wall = box("Mur", [4, 2.5, 0.2], [0, 1.25, 0]);
  const loose = box("Divers", [1, 1, 1], [5, 0, 0]);
  scene.add(
    group("Murs", [wall, door]),
    group("Fenêtres", [box("F1", [1, 1, 0.1], [3, 1, 0])], {
      layer: "Menuiseries",
      color: "#12ABef",
    }),
    loose
  );

  const { layers, isStructured } = getGlbLayers(scene);
  assert.equal(isStructured, true);
  assert.deepEqual(
    layers.map((layer) => [
      layer.name,
      layer.elements.map((element) => element.name),
    ]),
    [
      ["Murs", ["Mur"]],
      ["Menuiseries", ["Porte", "F1"]],
      [null, ["Divers"]],
    ]
  );
  assert.equal(layers[1].color, "#12abef");
});

test("the primitives of a multi-material mesh are one element", () => {
  const scene = new Scene();
  const primitiveA = box("wall_1", [1, 1, 1], [0, 0, 0]);
  const primitiveB = box("wall_2", [1, 1, 1], [1, 0, 0]);
  const node = group("Mur bicolore", [primitiveA, primitiveB]);
  scene.add(group("Murs", [node]));

  const primitives = new Set([primitiveA, primitiveB]);
  const { layers } = getGlbLayers(scene, {
    isPrimitive: (object) => primitives.has(object),
  });
  assert.equal(layers.length, 1);
  assert.equal(layers[0].name, "Murs");
  assert.equal(layers[0].elements.length, 1);
  assert.equal(layers[0].elements[0].name, "Mur bicolore");
  assert.equal(layers[0].elements[0].triangleCount, 24);
});

test("an element becomes a closed local mesh, landed like an OBJECT_3D", () => {
  const scene = new Scene();
  // 4 x 2.5 x 0.2 m wall, base at y = 1, away from the origin
  scene.add(group("Murs", [box("Mur", [4, 2.5, 0.2], [10, 2.25, -6])]));
  const { layers, bbox } = getGlbLayers(scene);

  const mesh = buildGlbElementMesh3d({
    positions: layers[0].elements[0].positions,
    toLocal: getGlbDropToLocal(bbox, { x: 3, y: -2, z: 0.5 }),
  });

  assert.equal(mesh.faces.length, 6);
  assert.equal(mesh.vertices.length, 8);
  assert.ok(isMesh3dClosed(mesh));
  const qties = getMesh3dQties(mesh);
  assert.ok(Math.abs(qties.volume - 4 * 2.5 * 0.2) < 1e-6);

  const xs = mesh.vertices.map((p) => p.x);
  const ys = mesh.vertices.map((p) => p.y);
  const zs = mesh.vertices.map((p) => p.z);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
  // footprint centred on the point, base on point.z, glTF y -> local z
  near(Math.min(...xs), 3 - 2);
  near(Math.max(...xs), 3 + 2);
  near(Math.min(...ys), -2 - 0.1);
  near(Math.max(...ys), -2 + 0.1);
  near(Math.min(...zs), 0.5);
  near(Math.max(...zs), 0.5 + 2.5);
});

test("the data of the meshes names the template and sets its props", () => {
  const scene = new Scene();
  const glass = new Mesh(
    new BoxGeometry(1, 1, 0.05),
    new MeshStandardMaterial({
      color: 0x0000ff,
      transparent: true,
      opacity: 0.4,
    })
  );
  glass.name = "node_12";
  Object.assign(glass.userData, {
    template: "Vitrages",
    label: "Fenêtre F1",
    templateProps: { groupLabel: "Menuiseries", unknown: "dropped" },
  });
  const frame = box("Cadre", [1, 1, 0.1], [2, 0, 0], 0xffffff);
  Object.assign(frame.userData, { calque: "Cadres", color: "#333333" });
  scene.add(glass, frame);

  const { layers, isStructured } = getGlbLayers(scene);
  assert.equal(isStructured, true);
  assert.deepEqual(
    layers.map(({ name, color, opacity, templateProps, elements }) => ({
      name,
      color,
      opacity,
      templateProps,
      labels: elements.map((element) => element.name),
    })),
    [
      {
        name: "Vitrages",
        color: "#0000ff",
        opacity: 0.4,
        templateProps: { groupLabel: "Menuiseries" },
        labels: ["Fenêtre F1"],
      },
      {
        name: "Cadres",
        color: "#333333",
        opacity: 1,
        templateProps: null,
        labels: ["Cadre"],
      },
    ]
  );
});

test("a scene base map model lands in the frame of its zone", () => {
  // glTF point (x, y, z) = (5, 2, -3) -> scan (5, 3, 2)
  const toLocal = getGlbSceneToLocal({
    zone: { center: [4, 3], rotationDeg: 90 },
    bbox: { min: [0, 0, 0.5] },
  });
  const [x, y, z] = toLocal(5, 2, -3);
  // scan - center = (1, 0), turned by -90° -> (0, -1); z above the lowest point
  assert.ok(Math.abs(x) < 1e-9);
  assert.ok(Math.abs(y + 1) < 1e-9);
  assert.ok(Math.abs(z - 1.5) < 1e-9);
});
