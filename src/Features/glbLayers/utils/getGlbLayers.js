import { Vector3 } from "three";

import {
  GLB_COLOR_EXTRA_KEY,
  GLB_ELEMENT_MAX_TRIANGLES,
  GLB_LAYER_EXTRA_KEY,
} from "./glbLayersConstants.js";

// Reads the "layers" of a parsed glTF scene (docs/threed/GLB_LAYERS.md).
//
// glTF has no layer concept, so two conventions are read:
// 1. `extras.layer` (a string) on a node: the node and everything below it
//    belong to that layer — the nearest one wins;
// 2. otherwise the HIERARCHY: each top-level group of the scene is a layer
//    (its name is the layer name) and holds every mesh below it. A lone
//    wrapper root ("Scene", "world"…) holding the groups is skipped.
// A mesh node covered by neither lands in the default layer (name: null).
//
// An ELEMENT is one glTF node carrying a mesh: all its primitives together
// (one per material) — the future annotation.
//
// Pure three.js (no DOM, no loader): `scene` is gltf.scene, or any Object3D
// tree. options.isPrimitive(object): true for a Mesh that is one primitive of
// a multi-primitive glTF mesh — GLTFLoader turns such a node into a Group of
// Meshes, which must stay ONE element (see readGlbLayersService).
//
// Returns {
//   layers: [{ name, color, elements: [{ name, color, triangleCount,
//              isTooDense, positions }] }],
//   bbox: { min: {x, y, z}, max: {x, y, z} } | null,
//   isStructured,   // the file declares layers (extras, or 2+ groups)
// }
// positions: flat xyz triangle soup in the SCENE frame (glTF: meters, y up),
// null for an element left out (isTooDense). Layers keep the order of their
// first element in the scene; the default layer comes last.

const HEX_COLOR_REGEX = /^#?([0-9a-f]{6})$/i;

function getNodeName(object) {
  // GLTFLoader keeps the raw glTF name in userData.name (object.name is
  // sanitized: spaces and dots are lost).
  const name = object?.userData?.name ?? object?.name;
  return typeof name === "string" ? name.trim() : "";
}

function getExtraLayer(object) {
  const value = object?.userData?.[GLB_LAYER_EXTRA_KEY];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getExtraColor(object) {
  const value = object?.userData?.[GLB_COLOR_EXTRA_KEY];
  const match =
    typeof value === "string" ? value.trim().match(HEX_COLOR_REGEX) : null;
  return match ? `#${match[1].toLowerCase()}` : null;
}

function getMaterialColor(mesh) {
  const material = Array.isArray(mesh.material)
    ? mesh.material[0]
    : mesh.material;
  return material?.color?.isColor ? `#${material.color.getHexString()}` : null;
}

function getTriangleCount(mesh) {
  const position = mesh.geometry?.getAttribute?.("position");
  if (!position) return 0;
  const index = mesh.geometry.getIndex();
  return Math.floor((index ? index.count : position.count) / 3);
}

// The most frequent value of a list (first one on a tie), null when empty.
function getMostFrequent(values) {
  const count = new Map();
  let best = null;
  for (const value of values) {
    if (!value) continue;
    const next = (count.get(value) || 0) + 1;
    count.set(value, next);
    if (best === null || next > count.get(best)) best = value;
  }
  return best;
}

export default function getGlbLayers(scene, { isPrimitive } = {}) {
  if (!scene) return { layers: [], bbox: null, isStructured: false };
  scene.updateMatrixWorld(true);

  const isPrimitiveMesh = (object) =>
    Boolean(object?.isMesh && isPrimitive?.(object));

  // Meshes of the element an object IS (empty: not an element).
  const getElementMeshes = (object) => {
    if (object.isMesh) return isPrimitiveMesh(object) ? [] : [object];
    return object.children.filter(isPrimitiveMesh);
  };

  const holdsElement = (object) => {
    let found = false;
    object.traverse((child) => {
      if (!found && getElementMeshes(child).length > 0) found = true;
    });
    return found;
  };
  const isGroupOfElements = (object) =>
    getElementMeshes(object).length === 0 && holdsElement(object);

  // Skip the lone wrapper roots, but never a lone layer: a single group is
  // only a wrapper when it holds groups itself.
  let root = scene;
  while (
    root.children.length === 1 &&
    isGroupOfElements(root.children[0]) &&
    root.children[0].children.some(isGroupOfElements) &&
    !getExtraLayer(root.children[0])
  ) {
    root = root.children[0];
  }

  const layersByKey = new Map();
  const getLayer = (key, name, node) => {
    let layer = layersByKey.get(key);
    if (!layer) {
      layer = { name, extraColor: null, elements: [] };
      layersByKey.set(key, layer);
    }
    if (!layer.extraColor && node) layer.extraColor = getExtraColor(node);
    return layer;
  };

  let hasExtraLayer = false;
  const min = { x: Infinity, y: Infinity, z: Infinity };
  const max = { x: -Infinity, y: -Infinity, z: -Infinity };
  const v = new Vector3();

  const addElement = (object, meshes, context) => {
    const triangleCount = meshes.reduce(
      (sum, mesh) => sum + getTriangleCount(mesh),
      0
    );
    if (triangleCount === 0) return;
    const isTooDense = triangleCount > GLB_ELEMENT_MAX_TRIANGLES;

    const positions = isTooDense ? null : new Array(triangleCount * 9);
    let cursor = 0;
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute("position");
      const index = mesh.geometry.getIndex();
      const count = 3 * getTriangleCount(mesh);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(
          mesh.matrixWorld
        );
        if (v.x < min.x) min.x = v.x;
        if (v.y < min.y) min.y = v.y;
        if (v.z < min.z) min.z = v.z;
        if (v.x > max.x) max.x = v.x;
        if (v.y > max.y) max.y = v.y;
        if (v.z > max.z) max.z = v.z;
        if (positions) {
          positions[cursor++] = v.x;
          positions[cursor++] = v.y;
          positions[cursor++] = v.z;
        }
      }
    }

    let layer;
    if (context.extraLayer) {
      hasExtraLayer = true;
      layer = getLayer(
        `extra:${context.extraLayer}`,
        context.extraLayer,
        context.extraNode
      );
    } else if (context.group) {
      layer = getLayer(
        `group:${context.group.uuid}`,
        getNodeName(context.group) || null,
        context.group
      );
    } else {
      layer = getLayer("default", null, null);
      layer.isDefault = true;
    }
    layer.elements.push({
      name: getNodeName(object),
      color: getMostFrequent(meshes.map(getMaterialColor)),
      triangleCount,
      isTooDense,
      positions,
    });
  };

  // context: { group (top-level group of the path), extraLayer, extraNode }
  const walk = (object, context) => {
    const extraLayer = getExtraLayer(object);
    const next = extraLayer
      ? { ...context, extraLayer, extraNode: object }
      : context;
    const meshes = getElementMeshes(object);
    if (meshes.length > 0) addElement(object, meshes, next);
    for (const child of object.children) {
      if (isPrimitiveMesh(child)) continue;
      walk(child, next);
    }
  };
  for (const child of root.children) {
    const isElement = getElementMeshes(child).length > 0;
    walk(child, { group: isElement ? null : child });
  }

  const all = [...layersByKey.values()];
  const layers = [
    ...all.filter((layer) => !layer.isDefault),
    ...all.filter((layer) => layer.isDefault),
  ].map((layer) => ({
    name: layer.name,
    color:
      layer.extraColor ??
      getMostFrequent(layer.elements.map((element) => element.color)),
    elements: layer.elements,
  }));

  const namedCount = layers.filter((layer) => layer.name).length;
  return {
    layers,
    bbox: Number.isFinite(min.x) ? { min, max } : null,
    isStructured: hasExtraLayer || namedCount >= 2,
  };
}
